import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setVisibility } from "./apply.ts";
import { applyTsv, buildProposals } from "./index.ts";

const INVALID_VISIBILITY = /invalid visibility/u;
const UNKNOWN_SLUG = /a-bad: unknown slug/u;
const DUPLICATE_SLUG = /listed more than once/u;
const INVALID_PROPOSED = /invalid proposed value "hidden"/u;
const PUBLIC_TO_LOCAL = /^p: public -> local/u;

interface Seed {
  citedBy?: number;
  /** Raw frontmatter lines (without fences) for the vault page. */
  frontmatter?: string[];
  slug: string;
  tag: string;
  translated?: boolean;
}

let dir: string;
let contentRoot: string;
let wikiPath: string;

async function seed(articles: Seed[]): Promise<void> {
  await mkdir(join(contentRoot, "data"), { recursive: true });
  await mkdir(join(wikiPath, "concepts"), { recursive: true });
  await mkdir(join(wikiPath, "derived"), { recursive: true });
  const backlinks: Record<string, { count: number; slug: string }[]> = {};
  const translations: Record<string, unknown> = {};
  for (const a of articles) {
    backlinks[a.slug] = Array.from({ length: a.citedBy ?? 0 }, (_, i) => ({
      slug: `citer-${i}`,
      count: 1,
    }));
    if (a.translated) {
      translations[a.slug] = {
        costUsd: null,
        credits: null,
        durationMs: 1,
        engine: "x",
        model: null,
        sourceHash: "h",
        sourceTitle: null,
        translatedAt: "2026-01-01",
      };
    }
    const fm = a.frontmatter ?? [];
    await writeFile(
      join(wikiPath, "concepts", `${a.slug}.md`),
      `---\ntitle: "${a.slug}"\n${fm.map((l) => `${l}\n`).join("")}---\n\nBody\n`
    );
  }
  await writeFile(
    join(contentRoot, "data", "articles-meta.json"),
    JSON.stringify({
      generatedOn: "2026-01-01",
      articles: articles.map((a) => ({
        slug: a.slug,
        sourceHash: "h",
        meta: {
          title: a.slug,
          date: "2026-01-01",
          description: "d",
          readingTime: 1,
          tag: a.tag,
          domain: "agent-systems",
          imageAlt: "alt",
        },
      })),
    })
  );
  await writeFile(
    join(contentRoot, "data", "article-graph.json"),
    JSON.stringify({ generatedOn: "2026-01-01", backlinks, related: {} })
  );
  await writeFile(
    join(contentRoot, "data", "translations.json"),
    JSON.stringify({
      generatedOn: "2026-01-01",
      locale: "zh-TW",
      articles: translations,
    })
  );
}

const run = (retire = false, min = 20, entityMin = 30) =>
  buildProposals({
    contentRoot,
    wikiPath,
    retire,
    minCitations: min,
    entityMinCitations: entityMin,
  });

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "curate-"));
  contentRoot = join(dir, "content");
  wikiPath = join(dir, "vault", "wiki");
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe("scoring", () => {
  it("applies thresholds per kind and always keeps Index public", async () => {
    await seed([
      { slug: "concept-hi", tag: "Concept", citedBy: 20 },
      { slug: "concept-lo", tag: "Concept", citedBy: 19 },
      { slug: "entity-hi", tag: "Entity", citedBy: 30 },
      { slug: "entity-lo", tag: "Entity", citedBy: 29 },
      { slug: "moc-x", tag: "Index", citedBy: 0 },
    ]);
    const { proposals } = await run();
    const by = Object.fromEntries(proposals.map((p) => [p.slug, p.proposed]));
    expect(by).toEqual({
      "concept-hi": "public",
      "concept-lo": "unlisted",
      "entity-hi": "public",
      "entity-lo": "unlisted",
      "moc-x": "public",
    });
  });

  it("honours custom thresholds and never proposes local", async () => {
    await seed([
      { slug: "a", tag: "Essay", citedBy: 3 },
      { slug: "b", tag: "Entity", citedBy: 3 },
      { slug: "c", tag: "Essay", citedBy: 0 },
    ]);
    const { proposals } = await run(false, 3, 4);
    const by = Object.fromEntries(proposals.map((p) => [p.slug, p.proposed]));
    expect(by).toEqual({ a: "public", b: "unlisted", c: "unlisted" });
  });

  it("sorts by proposed, citations desc, then translated first", async () => {
    await seed([
      { slug: "u", tag: "Concept", citedBy: 1 },
      { slug: "p-lo", tag: "Concept", citedBy: 20 },
      { slug: "p-hi", tag: "Concept", citedBy: 25 },
      { slug: "p-tr", tag: "Concept", citedBy: 20, translated: true },
    ]);
    const { proposals } = await run();
    expect(proposals.map((p) => p.slug)).toEqual(["p-hi", "p-tr", "p-lo", "u"]);
    expect(proposals.find((p) => p.slug === "p-tr")?.translated).toBe(true);
  });
});

describe("decided pages", () => {
  it("keeps a vault decision regardless of score", async () => {
    await seed([
      {
        slug: "kept",
        tag: "Concept",
        citedBy: 0,
        frontmatter: ["visibility: public"],
      },
      {
        slug: "gone",
        tag: "Concept",
        citedBy: 99,
        frontmatter: ["visibility: local"],
      },
    ]);
    const { proposals } = await run();
    const kept = proposals.find((p) => p.slug === "kept");
    expect(kept).toMatchObject({
      current: "public",
      proposed: "public",
      reason: "decided",
    });
    expect(proposals.find((p) => p.slug === "gone")).toMatchObject({
      proposed: "local",
      reason: "decided",
    });
  });

  it("fails loudly on an invalid vault value", async () => {
    await seed([
      { slug: "bad", tag: "Concept", frontmatter: ["visibility: hidden"] },
    ]);
    await expect(run()).rejects.toThrow(INVALID_VISIBILITY);
  });
});

describe("--retire", () => {
  it("moves decided unlisted to local and leaves the rest as they are", async () => {
    await seed([
      { slug: "u", tag: "Concept", frontmatter: ["visibility: unlisted"] },
      { slug: "p", tag: "Concept", frontmatter: ["visibility: public"] },
      { slug: "n", tag: "Concept", citedBy: 99 },
    ]);
    const { proposals } = await run(true);
    const by = Object.fromEntries(
      proposals.map((p) => [p.slug, [p.proposed, p.reason]])
    );
    expect(by).toEqual({
      u: ["local", "retire"],
      p: ["public", "decided"],
      n: ["", "undecided"],
    });
  });
});

describe("--apply", () => {
  const tsv = (rows: [string, string][]) =>
    `slug\ttitle\ttag\tdomain\tcitations\ttranslated\tcurrent\tproposed\treason\n${rows
      .map(([s, p]) => `${s}\tT\tConcept\tagent-systems\t0\tno\t\t${p}\tx`)
      .join("\n")}\n`;

  const writeTsv = async (rows: [string, string][]) => {
    const path = join(dir, "p.tsv");
    await writeFile(path, tsv(rows));
    return path;
  };
  const read = (slug: string) =>
    readFile(join(wikiPath, "concepts", `${slug}.md`), "utf8");

  it("inserts or replaces only the visibility line", async () => {
    await seed([
      { slug: "ins", tag: "Concept", frontmatter: ["tags: [a, b]"] },
      {
        slug: "rep",
        tag: "Concept",
        frontmatter: ["visibility: unlisted", "tags: [a]"],
      },
      { slug: "same", tag: "Concept", frontmatter: ["visibility: public"] },
    ]);
    const before = await read("same");
    const result = await applyTsv({
      tsvPath: await writeTsv([
        ["ins", "public"],
        ["rep", "public"],
        ["same", "public"],
      ]),
      wikiPath,
      force: false,
    });
    expect(result).toEqual({ changed: 2, unchanged: 1, errors: [] });
    expect(await read("ins")).toBe(
      '---\ntitle: "ins"\ntags: [a, b]\nvisibility: public\n---\n\nBody\n'
    );
    expect(await read("rep")).toBe(
      '---\ntitle: "rep"\nvisibility: public\ntags: [a]\n---\n\nBody\n'
    );
    expect(await read("same")).toBe(before);
  });

  it("preserves CRLF endings and a body that mentions ---", () => {
    const text = '---\r\ntitle: "x"\r\n---\r\n\r\nBody\r\n---\r\nrule\r\n';
    expect(setVisibility(text, "unlisted")).toBe(
      '---\r\ntitle: "x"\r\nvisibility: unlisted\r\n---\r\n\r\nBody\r\n---\r\nrule\r\n'
    );
  });

  it("rejects invalid values and unknown slugs without writing", async () => {
    await seed([{ slug: "a", tag: "Concept" }]);
    const before = await read("a");
    const result = await applyTsv({
      tsvPath: await writeTsv([
        ["a", "public"],
        ["a-bad", "public"],
        ["a", "hidden"],
      ]),
      wikiPath,
      force: false,
    });
    expect(result.changed).toBe(0);
    expect(result.errors.join("\n")).toMatch(UNKNOWN_SLUG);
    expect(result.errors.join("\n")).toMatch(DUPLICATE_SLUG);
    expect(await read("a")).toBe(before);

    const invalid = await applyTsv({
      tsvPath: await writeTsv([["a", "hidden"]]),
      wikiPath,
      force: false,
    });
    expect(invalid.errors[0]).toMatch(INVALID_PROPOSED);
    expect(await read("a")).toBe(before);
  });

  it("refuses public -> local unless forced", async () => {
    await seed([
      { slug: "p", tag: "Concept", frontmatter: ["visibility: public"] },
      { slug: "u", tag: "Concept", frontmatter: ["visibility: unlisted"] },
    ]);
    const tsvPath = await writeTsv([
      ["p", "local"],
      ["u", "local"],
    ]);
    const refused = await applyTsv({ tsvPath, wikiPath, force: false });
    expect(refused.changed).toBe(0);
    expect(refused.errors).toEqual([expect.stringMatching(PUBLIC_TO_LOCAL)]);
    expect(await read("p")).toContain("visibility: public");
    expect(await read("u")).toContain("visibility: unlisted");

    const forced = await applyTsv({ tsvPath, wikiPath, force: true });
    expect(forced).toEqual({ changed: 2, unchanged: 0, errors: [] });
    expect(await read("p")).toContain("visibility: local");
  });
});
