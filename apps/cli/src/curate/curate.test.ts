import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setVisibility } from "./apply.ts";
import { applyTsv, buildProposals } from "./index.ts";
import type { Judgment } from "./judge.ts";
import {
  aiPercentiles,
  citationPercentiles,
  cohortOf,
  toTsv,
} from "./score.ts";

const INVALID_VISIBILITY = /invalid visibility/u;
const UNKNOWN_SLUG = /a-bad: unknown slug/u;
const DUPLICATE_SLUG = /listed more than once/u;
const INVALID_PROPOSED = /invalid proposed value "hidden"/u;
const PUBLIC_TO_LOCAL = /^p: public -> local/u;

interface Seed {
  citedBy?: number;
  /** `meta.date`; defaults to 2026-01-01. */
  date?: string;
  /** `meta.domain`; defaults to agent-systems. */
  domain?: string;
  /** Raw frontmatter lines (without fences) for the vault page. */
  frontmatter?: string[];
  /** `related[slug]` in the article graph. */
  related?: string[];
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
  const related: Record<string, string[]> = {};
  await mkdir(join(contentRoot, "content", "articles"), { recursive: true });
  for (const a of articles) {
    related[a.slug] = a.related ?? [];
    await writeFile(
      join(contentRoot, "content", "articles", `${a.slug}.mdx`),
      `---\ntitle: ${a.slug}\n---\n\n## Heading\n\nBody of ${a.slug}.\n`
    );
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
          date: a.date ?? "2026-01-01",
          description: "d",
          readingTime: 1,
          tag: a.tag,
          domain: a.domain ?? "agent-systems",
          imageAlt: "alt",
        },
      })),
    })
  );
  await writeFile(
    join(contentRoot, "data", "article-graph.json"),
    JSON.stringify({ generatedOn: "2026-01-01", backlinks, related })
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

const run = (
  options: { domainMin?: number; retire?: boolean; target?: number } = {}
) =>
  buildProposals({
    contentRoot,
    wikiPath,
    retire: options.retire ?? false,
    target: options.target ?? 250,
    domainMin: options.domainMin ?? 0,
    judgmentsPath: join(dir, "judgments.json"),
  });

const judgment = (
  overrides: Partial<Judgment> & { score?: number } = {}
): Judgment => {
  const { score = 3, ...rest } = overrides;
  return {
    sourceHash: "h",
    engine: "codex",
    model: "m",
    judgedAt: "2026-01-01T00:00:00.000Z",
    standalone: score,
    insight: score,
    durability: score,
    audience: score,
    duplicateOf: null,
    reason: `grade ${score}`,
    ...rest,
  };
};

const writeCache = (cache: Record<string, Judgment>) =>
  writeFile(join(dir, "judgments.json"), JSON.stringify(cache));

const proposedBy = (proposals: { proposed: string; slug: string }[]) =>
  Object.fromEntries(proposals.map((p) => [p.slug, p.proposed]));

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "curate-"));
  contentRoot = join(dir, "content");
  wikiPath = join(dir, "vault", "wiki");
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe("AI grade percentiles", () => {
  it("spreads clustered grades across 0..1 and skips ungraded articles", () => {
    const fact = (slug: string, ai?: number) => ({
      citations: 0,
      current: undefined,
      date: "2026-01-01",
      domain: "agent-systems",
      slug,
      tag: "Concept",
      title: slug,
      translated: false,
      ...(ai === undefined ? {} : { ai }),
    });
    const pct = aiPercentiles([
      fact("low", 0.75),
      fact("tie-a", 0.81),
      fact("tie-b", 0.81),
      fact("high", 0.88),
      fact("ungraded"),
    ]);
    expect(pct.get("low")).toBe(0);
    expect(pct.get("tie-a")).toBe(0.5);
    expect(pct.get("tie-b")).toBe(0.5);
    expect(pct.get("high")).toBe(1);
    expect(pct.has("ungraded")).toBe(false);
  });
});

describe("cohort percentiles", () => {
  it("buckets by calendar quarter", () => {
    expect(cohortOf("2026-01-01")).toBe("2026-Q1");
    expect(cohortOf("2026-03-31")).toBe("2026-Q1");
    expect(cohortOf("2026-04-01")).toBe("2026-Q2");
    expect(cohortOf("2026-12-09")).toBe("2026-Q4");
    expect(cohortOf("soon")).toBe("undated");
  });

  it("ranks citations among date peers, not the whole corpus", () => {
    const fact = (slug: string, date: string, citations: number) => ({
      slug,
      date,
      citations,
      title: slug,
      tag: "Concept",
      domain: "d",
      translated: false,
      current: undefined,
    });
    const pct = citationPercentiles([
      fact("old-low", "2025-02-01", 10),
      fact("old-mid", "2025-02-02", 20),
      fact("old-high", "2025-02-03", 90),
      fact("new-low", "2026-11-01", 0),
      fact("new-high", "2026-11-02", 3),
      fact("tie-a", "2026-05-01", 4),
      fact("tie-b", "2026-05-02", 4),
      fact("alone", "2024-08-01", 7),
    ]);
    expect(pct.get("old-low")).toBe(0);
    expect(pct.get("old-mid")).toBe(0.5);
    expect(pct.get("old-high")).toBe(1);
    // A new article with 3 citations beats its peers like a 90-citation old one.
    expect(pct.get("new-high")).toBe(1);
    expect(pct.get("new-low")).toBe(0);
    expect(pct.get("tie-a")).toBe(0.5);
    expect(pct.get("tie-b")).toBe(0.5);
    expect(pct.get("alone")).toBe(0.5);
  });
});

describe("ranking", () => {
  it("always publishes moc-* but ranks every other Index like the rest", async () => {
    await seed([
      { slug: "moc-x", tag: "Index", citedBy: 0 },
      { slug: "open-questions", tag: "Index", citedBy: 0 },
      { slug: "open-questions-backlog", tag: "Index", citedBy: 0 },
      { slug: "cited", tag: "Concept", citedBy: 9 },
      { slug: "mid", tag: "Concept", citedBy: 5 },
    ]);
    const { proposals } = await run({ target: 2 });
    expect(proposedBy(proposals)).toEqual({
      "moc-x": "public",
      cited: "public",
      mid: "public",
      "open-questions": "unlisted",
      "open-questions-backlog": "unlisted",
    });
  });

  it("never makes a vault-generated page public, even as a domain's only article", async () => {
    await seed([
      {
        slug: "dashboard",
        tag: "Index",
        citedBy: 50,
        domain: "syntheses",
        frontmatter: ["generated: true"],
      },
      { slug: "cited", tag: "Concept", citedBy: 9 },
    ]);
    const { proposals } = await run({ target: 5, domainMin: 3 });
    const dashboard = proposals.find((p) => p.slug === "dashboard");
    expect(dashboard?.proposed).toBe("unlisted");
    expect(dashboard?.reason).toBe("generated");
  });

  it("proposes the top --target by score, never local", async () => {
    await seed([
      { slug: "a", tag: "Essay", citedBy: 4 },
      { slug: "b", tag: "Concept", citedBy: 3 },
      { slug: "c", tag: "Entity", citedBy: 2 },
      { slug: "d", tag: "Concept", citedBy: 1 },
    ]);
    const { proposals } = await run({ target: 2 });
    expect(proposedBy(proposals)).toEqual({
      a: "public",
      b: "public",
      c: "unlisted",
      d: "unlisted",
    });
    expect(proposals.find((p) => p.slug === "c")?.reason).toBe(
      "below target (rank 3)"
    );
    expect(proposals.some((p) => p.proposed === "local")).toBe(false);
  });

  it("guarantees each domain its top --domain-min before the target fills", async () => {
    await seed([
      { slug: "big-1", tag: "Concept", citedBy: 9, domain: "agent-systems" },
      { slug: "big-2", tag: "Concept", citedBy: 8, domain: "agent-systems" },
      { slug: "big-3", tag: "Concept", citedBy: 7, domain: "agent-systems" },
      { slug: "small-1", tag: "Concept", citedBy: 2, domain: "formal-math" },
      { slug: "small-2", tag: "Concept", citedBy: 1, domain: "formal-math" },
      { slug: "small-3", tag: "Concept", citedBy: 0, domain: "formal-math" },
    ]);
    const { proposals } = await run({ target: 3, domainMin: 1 });
    expect(proposals.filter((p) => p.proposed === "public").length).toBe(3);
    expect(proposedBy(proposals)).toMatchObject({
      "big-1": "public",
      "big-2": "public",
      "small-1": "public",
      "small-2": "unlisted",
    });
    expect(proposals.find((p) => p.slug === "small-1")?.reason).toBe(
      "domain minimum (rank 4)"
    );
  });

  it("combines 0.6 AI percentile with 0.4 age-adjusted citations and reports both", async () => {
    await seed([
      { slug: "graded", tag: "Essay", citedBy: 0, date: "2026-11-01" },
      { slug: "peer", tag: "Essay", citedBy: 5, date: "2026-11-02" },
    ]);
    await writeCache({ graded: judgment({ score: 5 }) });
    const { proposals, ai } = await run({ target: 1 });
    const graded = proposals.find((p) => p.slug === "graded");
    // The only graded article sits at the middle of the grade ranking.
    expect(graded).toMatchObject({
      ai: 1,
      aiPct: 0.5,
      citationPct: 0,
      score: 0.3,
    });
    expect(proposals.find((p) => p.slug === "peer")).toMatchObject({
      ai: undefined,
      citationPct: 1,
      score: 1,
    });
    expect(ai).toMatchObject({ graded: 1, unjudged: 1 });
    expect(toTsv(proposals).split("\n")[0]).toBe(
      "slug\ttitle\ttag\tdomain\tdate\tcitations\tcitation_pct\tai\tai_pct\tscore\ttranslated\tcurrent\tsuggested\tproposed\treason\tai_reason"
    );
    expect(toTsv(proposals)).toContain(
      "graded\tgraded\tEssay\tagent-systems\t2026-11-01\t0\t0.00\t1.00\t0.50\t0.30\tno\t\tunlisted\tunlisted\tbelow target (rank 2)\tgrade 5"
    );
  });

  it("lets a high AI grade lift a barely-cited article over a cited one", async () => {
    await seed([
      { slug: "quiet-gem", tag: "Essay", citedBy: 0, date: "2026-11-01" },
      { slug: "popular", tag: "Essay", citedBy: 5, date: "2026-11-02" },
    ]);
    await writeCache({
      "quiet-gem": judgment({ score: 5 }),
      popular: judgment({ score: 1 }),
    });
    const { proposals } = await run({ target: 1 });
    expect(proposedBy(proposals)).toEqual({
      "quiet-gem": "public",
      popular: "unlisted",
    });
  });

  it("notes, but never demotes, an article the AI calls a duplicate of a higher-ranked one", async () => {
    await seed([
      { slug: "original", tag: "Concept", citedBy: 5, related: ["copy"] },
      {
        slug: "copy",
        tag: "Concept",
        citedBy: 4,
        related: ["original"],
      },
      { slug: "other", tag: "Concept", citedBy: 1 },
    ]);
    await writeCache({
      copy: judgment({ duplicateOf: "original" }),
      // Pointing at a lower-ranked article notes nothing.
      original: judgment({ duplicateOf: "copy" }),
    });
    const { proposals } = await run({ target: 250 });
    expect(proposedBy(proposals)).toEqual({
      original: "public",
      copy: "public",
      other: "public",
    });
    expect(proposals.find((p) => p.slug === "copy")?.reason).toBe(
      "rank 2; possible duplicate of original"
    );
    expect(proposals.find((p) => p.slug === "original")?.reason).toBe("rank 1");
  });

  it("ignores a stale judgment whose sourceHash no longer matches", async () => {
    await seed([{ slug: "edited", tag: "Concept", citedBy: 1 }]);
    await writeCache({ edited: judgment({ sourceHash: "old", score: 5 }) });
    const { proposals, ai } = await run();
    expect(proposals[0]?.ai).toBeUndefined();
    expect(ai).toMatchObject({ graded: 0, unjudged: 1 });
  });

  it("reports vault pages missing from articles-meta", async () => {
    await seed([{ slug: "known", tag: "Concept" }]);
    await writeFile(
      join(wikiPath, "concepts", "fresh.md"),
      '---\ntitle: "fresh"\n---\n\nBody\n'
    );
    const { notImported, proposals } = await run();
    expect(notImported).toEqual(["fresh"]);
    expect(proposals.map((p) => p.slug)).toEqual(["known"]);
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
    const { proposals } = await run({ target: 1 });
    const kept = proposals.find((p) => p.slug === "kept");
    expect(kept).toMatchObject({
      current: "public",
      proposed: "public",
      suggested: "unlisted",
      reason: "decided; demote?",
    });
    expect(proposals.find((p) => p.slug === "gone")).toMatchObject({
      proposed: "local",
      suggested: "public",
      reason: "decided; promote?",
    });
  });

  it("flags nothing when the vault and the ranking agree", async () => {
    await seed([
      {
        slug: "top",
        tag: "Concept",
        citedBy: 5,
        frontmatter: ["visibility: public"],
      },
      {
        slug: "low",
        tag: "Concept",
        citedBy: 0,
        frontmatter: ["visibility: unlisted"],
      },
    ]);
    const { proposals } = await run({ target: 1 });
    expect(proposals.map((p) => [p.slug, p.proposed, p.reason])).toEqual([
      ["top", "public", "decided"],
      ["low", "unlisted", "decided"],
    ]);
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
    const { proposals } = await run({ retire: true });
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
  type Row = [slug: string, proposed: string, current?: string];
  const tsv = (rows: Row[]) =>
    `slug\ttitle\ttag\tdomain\tcitations\ttranslated\tcurrent\tproposed\treason\n${rows
      .map(
        ([s, p, current = ""]) =>
          `${s}\tT\tConcept\tagent-systems\t0\tno\t${current}\t${p}\tx`
      )
      .join("\n")}\n`;

  const writeTsv = async (rows: Row[]) => {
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
        ["rep", "public", "unlisted"],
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
      ["p", "local", "public"],
      ["u", "local", "unlisted"],
    ]);
    const refused = await applyTsv({ tsvPath, wikiPath, force: false });
    expect(refused.changed).toBe(0);
    expect(refused.errors).toEqual([expect.stringMatching(PUBLIC_TO_LOCAL)]);
    expect(await read("p")).toContain("visibility: public");
    expect(await read("u")).toContain("visibility: unlisted");

    const forced = await applyTsv({ tsvPath, wikiPath, force: true });
    expect(forced).toEqual({ changed: 2, unchanged: 0, errors: [] });
    expect(await read("p")).toContain("visibility: local");
    expect(await applyTsv({ tsvPath, wikiPath, force: false })).toEqual({
      changed: 0,
      unchanged: 2,
      errors: [],
    });
  });

  it("rejects a stale proposal without changing any vault page", async () => {
    await seed([
      { slug: "fresh", tag: "Concept" },
      { slug: "changed", tag: "Concept", frontmatter: ["visibility: local"] },
    ]);
    const tsvPath = await writeTsv([
      ["fresh", "public"],
      ["changed", "public"],
    ]);
    const result = await applyTsv({ tsvPath, wikiPath, force: false });
    expect(result.errors).toEqual([
      "changed: visibility changed since this proposal was generated",
    ]);
    expect(await read("fresh")).not.toContain("visibility:");
    expect(await read("changed")).toContain("visibility: local");
  });
});
