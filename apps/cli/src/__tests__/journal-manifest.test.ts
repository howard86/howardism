import { afterEach, beforeEach, expect, it } from "bun:test";
import { mkdir, mkdtemp, rm, unlink, utimes } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Journal } from "@howardism/article-contract/manifests";
import { parseJournal } from "@howardism/article-contract/manifests";
import YAML from "yaml";
import { indexHeadings } from "../import-wiki/headings";

const cliRoot = new URL("../../", import.meta.url).pathname;
const copy = { en: "Start here", "zh-TW": "從這裡開始" };
const first = { slug: "alpha", sectionId: "déjà-vu-1", note: copy };
const second = { slug: "beta", sectionId: "beta-section", note: copy };
const path = { id: "getting-started", title: copy, steps: [first, second] };
const journal: Journal = {
  featuredEssays: ["beta", "alpha"],
  paths: [path],
};

let root: string;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "journal-import-"));
});

afterEach(async () => {
  await rm(root, { force: true, recursive: true });
});

async function createWiki() {
  const wiki = join(root, "wiki");
  const system = join(root, "_system");
  const output = join(root, "authoring");
  await mkdir(join(root, "raw"));
  await Promise.all([
    Bun.write(
      join(wiki, "derived/alpha.md"),
      "---\ntitle: Alpha\ndate: 2026-01-01\nsummary: Test essay\n---\n" +
        "# Alpha\n\n### Déjà Vu\n\n## *Déjà* [[beta|Vu]]\n\n## Décision\n\n" +
        "```\n## Fake Heading\n```\n"
    ),
    Bun.write(
      join(wiki, "concepts/beta.md"),
      "---\ntitle: Beta\ndate: 2026-01-01\nsummary: Test note\n---\n" +
        "Beta Section\n------------\n\n## Sources\n"
    ),
    Bun.write(join(root, "overrides.json"), '{"beta":"Essay"}'),
  ]);
  const catalog = join(system, "catalog.tsv");
  await Bun.write(
    catalog,
    "path\ttype\tdomain\ttitle\tsummary\n" +
      "derived/alpha.md\tderived\tagent-systems\tAlpha\tTest essay\n" +
      "concepts/beta.md\tconcept\tagent-systems\tBeta\tTest note\n"
  );
  const curation = join(system, "journal.yml");
  const manifest = join(output, "data/journal.json");
  const imported = Bun.file(join(output, "content/articles/alpha.mdx"));
  return { wiki, output, catalog, curation, manifest, imported };
}

function runImport(
  fixture: Awaited<ReturnType<typeof createWiki>>,
  args: string[] = [],
  env: Record<string, string> = {}
) {
  const result = Bun.spawnSync(
    [process.execPath, "--no-env-file", "src/import-wiki/index.ts", ...args],
    {
      cwd: cliRoot,
      env: {
        PATH: process.env.PATH,
        WIKI_PATH: fixture.wiki,
        CONTENT_ROOT: fixture.output,
        OVERRIDES_PATH: join(root, "overrides.json"),
        SKIP_IMAGES: "1",
        ...env,
      },
      stderr: "pipe",
      stdout: "pipe",
    }
  );
  return { exitCode: result.exitCode, stderr: result.stderr.toString() };
}

it("emits ordered bilingual curation against final English H2 IDs", async () => {
  const fixture = await createWiki();
  await Bun.write(fixture.curation, YAML.stringify(journal));
  expect(runImport(fixture)).toMatchObject({ exitCode: 0 });
  const emitted = await Bun.file(fixture.manifest).json();
  expect(parseJournal(emitted)).toEqual(journal);
  const source = await fixture.imported.text();
  expect(source).toContain("## *Déjà* [Vu](/articles/beta)");
  expect(indexHeadings(source).filter(({ rank }) => rank === 2)).toEqual(
    expect.arrayContaining([expect.objectContaining({ id: first.sectionId })])
  );
});

it("allows a Concept in a reading path", async () => {
  const fixture = await createWiki();
  const curation = { ...journal, featuredEssays: ["alpha"] };
  await Bun.write(fixture.curation, YAML.stringify(curation));
  expect(
    runImport(fixture, [], {
      OVERRIDES_PATH: join(root, "missing-overrides.json"),
    })
  ).toMatchObject({ exitCode: 0 });
  expect(await Bun.file(fixture.manifest).json()).toEqual(curation);
});

it.each([
  ["déjà-vu", "a matching H3"],
  ["fake-heading", "a fenced heading"],
  ["DÉCISION", "a noncanonical spelling"],
])("rejects %s as an H2 ID when it is %s", async (sectionId) => {
  const fixture = await createWiki();
  await Bun.write(
    fixture.curation,
    YAML.stringify({
      ...journal,
      paths: [{ ...path, steps: [{ ...first, sectionId }, second] }],
    })
  );
  const result = runImport(fixture);
  expect(result.exitCode).toBe(1);
  expect(result.stderr).toContain(
    `path "getting-started" steps[0]: unknown H2 section "alpha#${sectionId}"`
  );
  expect(await fixture.imported.exists()).toBe(false);
});

it("rejects unknown featured and path articles and checks emitted tags", async () => {
  const fixture = await createWiki();
  for (const [curation, message] of [
    [{ ...journal, featuredEssays: ["missing"] }, 'unknown article "missing"'],
    [
      {
        ...journal,
        featuredEssays: ["alpha"],
        paths: [{ ...path, steps: [{ ...first, slug: "missing" }, second] }],
      },
      'steps[0]: unknown article "missing"',
    ],
    [journal, '"beta" must have tag Essay, found Concept'],
  ] as const) {
    await Bun.write(fixture.curation, YAML.stringify(curation));
    const result = runImport(fixture, [], {
      OVERRIDES_PATH: join(root, "missing-overrides.json"),
    });
    expect(result.exitCode).toBe(1);
    expect(result.stderr).toContain(message);
  }
});

it.each([
  [
    "duplicate featured essays",
    { ...journal, featuredEssays: ["alpha", "alpha"] },
  ],
  ["duplicate path IDs", { ...journal, paths: [path, path] }],
  [
    "duplicate path articles",
    {
      ...journal,
      paths: [{ ...path, steps: [first, { ...first, sectionId: "décision" }] }],
    },
  ],
  ["one step", { ...journal, paths: [{ ...path, steps: [first] }] }],
  [
    "five steps",
    {
      ...journal,
      paths: [
        {
          ...path,
          steps: ["one", "two", "three", "four", "five"].map((slug) => ({
            ...first,
            slug,
          })),
        },
      ],
    },
  ],
  [
    "missing translations",
    { ...journal, paths: [{ ...path, title: { en: "Start here" } }] },
  ],
  [
    "blank notes",
    {
      ...journal,
      paths: [
        { ...path, steps: [{ ...first, note: { ...copy, en: " " } }, second] },
      ],
    },
  ],
  [
    "a wiki path instead of a slug",
    { ...journal, featuredEssays: ["derived/alpha.md"] },
  ],
  ["unknown fields", { ...journal, featured: [] }],
])("rejects malformed contract data with %s", (_label, value) => {
  expect(() => parseJournal(value)).toThrow();
});

it("writes an empty Journal when YAML is absent, including after curation was removed", async () => {
  const fixture = await createWiki();
  const empty = { featuredEssays: [], paths: [] };
  expect(runImport(fixture).exitCode).toBe(0);
  expect(await Bun.file(fixture.manifest).json()).toEqual(empty);
  await Bun.write(fixture.curation, YAML.stringify(journal));
  expect(runImport(fixture).exitCode).toBe(0);
  expect(await Bun.file(fixture.manifest).json()).toEqual(journal);
  await unlink(fixture.curation);
  expect(runImport(fixture).exitCode).toBe(0);
  expect(await Bun.file(fixture.manifest).json()).toEqual(empty);
});

it("ignores curation under --only and rejects malformed YAML on full import", async () => {
  const fixture = await createWiki();
  await Bun.write(fixture.manifest, "previous journal\n");
  await Bun.write(fixture.curation, "paths: [\n");
  expect(runImport(fixture, ["--only", "alpha"]).exitCode).toBe(0);
  expect(await Bun.file(fixture.manifest).text()).toBe("previous journal\n");
  const result = runImport(fixture);
  expect(result.exitCode).toBe(1);
  expect(result.stderr).toContain(fixture.curation);
  expect(await Bun.file(fixture.manifest).text()).toBe("previous journal\n");
});

it("validates in dry-run without replacing the journal", async () => {
  const fixture = await createWiki();
  await mkdir(join(fixture.output, "content/articles"), { recursive: true });
  await Bun.write(fixture.manifest, "previous journal\n");
  await Bun.write(fixture.curation, YAML.stringify(journal));
  expect(runImport(fixture, [], { DRY_RUN: "1" })).toMatchObject({
    exitCode: 0,
  });
  expect(await Bun.file(fixture.manifest).text()).toBe("previous journal\n");
  expect(await fixture.imported.exists()).toBe(false);
});

it("allows curation newer than the catalog and still rejects a stale catalog", async () => {
  const fixture = await createWiki();
  await Bun.write(fixture.curation, YAML.stringify(journal));
  const newer = new Date("2099-01-01T00:00:00Z");
  await utimes(fixture.curation, newer, newer);
  expect(runImport(fixture).exitCode).toBe(0);
  const before = await Bun.file(fixture.manifest).text();
  const stale = new Date("2000-01-01T00:00:00Z");
  await utimes(fixture.catalog, stale, stale);
  const result = runImport(fixture);
  expect(result.exitCode).toBe(1);
  expect(result.stderr).toContain(`${fixture.catalog} is stale`);
  expect(await Bun.file(fixture.manifest).text()).toBe(before);
});
