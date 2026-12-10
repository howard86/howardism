import { afterEach, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { WIKI_DOMAINS, WIKI_TAGS } from "@howardism/article-contract";
import {
  buildArticlesMeta,
  buildLocalizedArticlesMeta,
} from "../articles-meta";
import type { PreparationMetrics } from "../content/prepare";
import { prepareContent, preparedScope, selectScope } from "../content/prepare";
import {
  projectProductionScope,
  unlinkRemovedArticles,
} from "../content/production-scope";
import {
  inventory,
  objectKey,
  packageRelease,
  releaseKey,
  sha256,
} from "../content/release";
import type { ObjectStore } from "../content/store";
import { validateSnapshot } from "../content/validate";
import { createTestContent } from "./content-test-fixture";

const temps: string[] = [];
afterEach(async () => {
  await Promise.all(
    temps.splice(0).map((path) => rm(path, { recursive: true, force: true }))
  );
});
async function temp(): Promise<string> {
  const path = await mkdtemp(resolve(tmpdir(), "content-scope-test-"));
  temps.push(path);
  return path;
}

const [DOMAIN] = WIKI_DOMAINS;
const KEPT = `test-${DOMAIN}`;

async function digests(root: string): Promise<Map<string, string>> {
  const paths = await inventory(root);
  return new Map(
    await Promise.all(
      paths.map(
        async (path) =>
          [
            path,
            sha256(
              new Uint8Array(await Bun.file(resolve(root, path)).arrayBuffer())
            ),
          ] as const
      )
    )
  );
}

const json = async (root: string, name: string) =>
  await Bun.file(resolve(root, "data", name)).json();

/**
 * The shared test corpus (all public, no `visibility`) plus a local article
 * with its own art, a local article reusing a kept article's art, and an
 * unlisted article, each referenced from every manifest.
 */
async function createScopedContent(root: string): Promise<void> {
  await createTestContent(root);
  const article = (slug: string, hero: string, visibility: string): string =>
    `---\ndate: "2026-02-01"\ntitle: ${slug}\ndescription: Scoped ${slug}\ntag: ${WIKI_TAGS[0]}\ndomain: ${DOMAIN}\nreadingTime: 1\nimageAlt: Test illustration\nvisibility: ${visibility}\n${slug === "zz-local-own" ? "retiredLocales: [en, zh-TW]\n" : ""}---\nexport { default as heroImage } from "../assets/${hero}";\n\nBody.\n`;
  const extras = [
    ["zz-local-own", "zz-local-own.webp", "local", true],
    ["zz-local-shared", `${KEPT}.webp`, "local", false],
    ["zz-unlisted", "zz-unlisted.webp", "unlisted", true],
  ] as const;
  for (const [slug, hero, visibility, translated] of extras) {
    const body = article(slug, hero, visibility);
    await Bun.write(resolve(root, `content/articles/${slug}.mdx`), body);
    if (translated) {
      await Bun.write(
        resolve(root, `content/articles-zh-TW/${slug}.mdx`),
        body
      );
    }
  }
  for (const asset of [
    "zz-local-own.webp",
    "zz-local-own-800.webp",
    "zz-local-own-1200.webp",
    "zz-unlisted.webp",
  ]) {
    await Bun.write(
      resolve(root, "content/assets", asset),
      new Uint8Array([82, 73, 70, 70, asset.length])
    );
  }
  const write = async (name: string, value: unknown): Promise<void> => {
    await Bun.write(resolve(root, "data", name), `${JSON.stringify(value)}\n`);
  };
  const meta = await buildArticlesMeta(
    "2026-01-01",
    resolve(root, "content/articles")
  );
  await write("articles-meta.json", meta);
  await write(
    "articles-meta.zh-TW.json",
    await buildLocalizedArticlesMeta(
      "2026-01-01",
      "zh-TW",
      resolve(root, "content/articles-zh-TW")
    )
  );
  const translations = await json(root, "translations.json");
  // Translation records exist only for translated articles.
  for (const { slug, sourceHash, meta: frontmatter } of meta.articles) {
    if (slug === "zz-local-shared") {
      continue;
    }
    translations.articles[slug] ??= {
      costUsd: null,
      credits: null,
      durationMs: 0,
      engine: "test",
      model: null,
      sourceHash,
      sourceTitle: frontmatter.title,
      translatedAt: "2026-01-01",
    };
  }
  await write("translations.json", translations);
  await write("article-graph.json", {
    generatedOn: "2026-01-01",
    backlinks: {
      [KEPT]: [{ count: 1, slug: "zz-local-own" }, "zz-unlisted"],
      "zz-local-own": [{ count: 2, slug: KEPT }],
    },
    related: {
      [KEPT]: ["zz-local-own", "zz-unlisted"],
      "zz-local-own": [KEPT],
    },
  });
  await write("search-index.json", {
    generatedOn: "2026-01-01",
    entries: [KEPT, "zz-local-own", "zz-unlisted"].map((slug) => ({
      description: slug,
      keywords: "",
      slug,
      tag: WIKI_TAGS[0],
      title: slug,
    })),
  });
  await write("open-questions.json", {
    generatedOn: "2026-01-01",
    byConcept: [KEPT, "zz-local-own", "zz-unlisted"].map((slug) => ({
      domain: DOMAIN,
      questions: [
        "Why?",
        {
          kind: null,
          text: "See [Gone](/articles/zz-local-own/#why) and [Hidden](/articles/zz-unlisted/).",
        },
      ],
      resolved: ["Settled by [Gone](/articles/zz-local-shared)."],
      slug,
      title: slug,
    })),
  });
  await write("wiki-sources.json", {
    generatedOn: "2026-01-01",
    sources: [
      { citedBy: ["zz-local-own"], kind: "article", title: "Only local" },
      {
        citedBy: [KEPT, "zz-local-shared", "zz-unlisted"],
        kind: "article",
        title: "Shared",
      },
    ],
  });
  const state = (slugs: string[]) => ({
    bodies: Object.fromEntries(slugs.map((slug) => [slug, "a".repeat(12)])),
    resolved: {},
    sources: {},
  });
  await write("release-history.json", {
    base: state([KEPT]),
    head: state([KEPT, "zz-local-own"]),
    notes: {
      [KEPT]: { first: "2026-01-01", revisions: [] },
      "zz-local-own": { first: "2026-02-01", revisions: [] },
    },
    releases: [
      {
        date: "2026-02-01",
        new: ["zz-local-own", "zz-unlisted"],
        no: 1,
        resolved: [
          { slug: "zz-local-own", text: "Settled" },
          { slug: KEPT, text: "Kept, see [Gone](/articles/zz-local-own/)" },
        ],
        revised: [KEPT, "zz-local-shared"],
        sourcesGained: { "zz-local-own": ["Only local"], [KEPT]: ["Shared"] },
      },
    ],
    schemaVersion: 1,
  });
}

test("a release with no local or unlisted article is left byte-identical", async () => {
  const root = await temp();
  await createTestContent(root);
  const before = await digests(root);
  const projection = await projectProductionScope(root);
  expect(projection.removed).toEqual([]);
  expect(projection.digests.size).toBe(0);
  expect(projection.counts).toEqual({
    public: WIKI_DOMAINS.length,
    unlisted: 0,
    local: 0,
  });
  expect(await digests(root)).toEqual(before);
});

test("local articles leave production entirely; unlisted ones leave the browser-loaded listings", async () => {
  const root = await temp();
  await createScopedContent(root);
  const before = await digests(root);
  const projection = await projectProductionScope(root);
  expect(projection.counts).toEqual({
    public: WIKI_DOMAINS.length,
    unlisted: 1,
    local: 2,
  });
  expect(projection.retired).toEqual([
    { slug: "zz-local-own", domain: DOMAIN, locales: ["en", "zh-TW"] },
  ]);
  expect(projection.removed.sort()).toEqual([
    "content/articles-zh-TW/zz-local-own.mdx",
    "content/articles/zz-local-own.mdx",
    "content/articles/zz-local-shared.mdx",
    "content/assets/zz-local-own-1200.webp",
    "content/assets/zz-local-own-800.webp",
    "content/assets/zz-local-own.webp",
  ]);
  const after = await digests(root);
  // The digests prepare records are exact: every surviving change is reported.
  for (const [path, digest] of before) {
    if (projection.removed.includes(path)) {
      expect(after.has(path)).toBe(false);
    } else {
      expect(after.get(path)).toBe(projection.digests.get(path) ?? digest);
    }
  }
  expect([...after.keys()].filter((path) => !before.has(path))).toEqual([]);
  expect(after.has(`content/assets/${KEPT}.webp`)).toBe(true);
  expect(after.has("content/articles/zz-unlisted.mdx")).toBe(true);
  expect(after.has("content/articles-zh-TW/zz-unlisted.mdx")).toBe(true);
  expect(after.has("content/assets/zz-unlisted.webp")).toBe(true);

  const slugs = (manifest: { articles: { slug: string }[] }) =>
    manifest.articles.map((a) => a.slug);
  expect(slugs(await json(root, "articles-meta.json"))).toContain(
    "zz-unlisted"
  );
  for (const name of ["articles-meta.json", "articles-meta.zh-TW.json"]) {
    expect(slugs(await json(root, name))).not.toContain("zz-local-own");
  }
  expect(
    (await json(root, "search-index.json")).entries.map(
      (e: { slug: string }) => e.slug
    )
  ).toEqual([KEPT]);
  expect(await json(root, "article-graph.json")).toMatchObject({
    backlinks: { [KEPT]: ["zz-unlisted"] },
    related: { [KEPT]: ["zz-unlisted"] },
  });
  expect(
    Object.keys((await json(root, "article-graph.json")).backlinks)
  ).toEqual([KEPT]);
  expect(
    (await json(root, "open-questions.json")).byConcept.map(
      (c: { slug: string }) => c.slug
    )
  ).toEqual([KEPT]);
  // A link to a removed article keeps its text; one to an unlisted page stays.
  expect((await json(root, "open-questions.json")).byConcept[0]).toMatchObject({
    questions: [
      "Why?",
      {
        kind: null,
        text: "See Gone and [Hidden](/articles/zz-unlisted/).",
      },
    ],
    resolved: ["Settled by Gone."],
  });
  expect((await json(root, "wiki-sources.json")).sources).toEqual([
    { citedBy: [KEPT], kind: "article", title: "Shared" },
  ]);
  expect(
    Object.keys((await json(root, "translations.json")).articles)
  ).not.toContain("zz-local-own");
  const history = await json(root, "release-history.json");
  expect(Object.keys(history.notes)).toEqual([KEPT]);
  expect(Object.keys(history.head.bodies)).toEqual([KEPT]);
  expect(history.releases[0]).toEqual({
    date: "2026-02-01",
    new: ["zz-unlisted"],
    no: 1,
    resolved: [{ slug: KEPT, text: "Kept, see Gone" }],
    revised: [KEPT],
    sourcesGained: { [KEPT]: ["Shared"] },
  });
  await validateSnapshot(root, "full");
});

test("projection refuses to leave production without a public article", async () => {
  const root = await temp();
  await createTestContent(root);
  const meta = await json(root, "articles-meta.json");
  for (const [index, article] of meta.articles.entries()) {
    article.meta.visibility = index ? "local" : "unlisted";
  }
  await Bun.write(
    resolve(root, "data/articles-meta.json"),
    JSON.stringify(meta)
  );
  const before = await digests(root);
  await expect(projectProductionScope(root)).rejects.toThrow(
    "no public article"
  );
  expect(await digests(root)).toEqual(before);
});

test("scope follows DEPLOY_TARGET and applies only to full content", () => {
  expect(selectScope({ DEPLOY_TARGET: "pages" })).toBe("production");
  expect(selectScope({ DEPLOY_TARGET: "vercel" })).toBe("all");
  expect(selectScope({})).toBe("all");
  expect(preparedScope("full", "production")).toBe("production");
  expect(preparedScope("full")).toBe("all");
  expect(preparedScope("sample", "production")).toBe("all");
});

test("prepare allows empty projected domains and repairs an invalid retirement sidecar", async () => {
  const source = await temp();
  await createScopedContent(source);
  const [, emptyDomain] = WIKI_DOMAINS;
  const articles = resolve(source, "content/articles");
  const localOnly = Bun.file(resolve(articles, `test-${emptyDomain}.mdx`));
  await localOnly.write(
    (await localOnly.text()).replace(
      "\n---\nexport",
      "\nvisibility: local\n---\nexport"
    )
  );
  await Bun.write(
    resolve(source, "data/articles-meta.json"),
    JSON.stringify(await buildArticlesMeta("2026-01-01", articles))
  );
  const packaged = await packageRelease(source);
  const objects = new Map<string, Uint8Array>([
    [releaseKey(packaged.digest), packaged.bytes],
    ...[...packaged.objects].map(
      ([digest, bytes]) => [objectKey(digest), bytes] as const
    ),
  ]);
  const store: ObjectStore = {
    get(key) {
      const bytes = objects.get(key);
      if (!bytes) {
        throw new Error(`Missing: ${key}`);
      }
      return Promise.resolve(bytes);
    },
    head: () => Promise.resolve(null),
    putIfAbsent: () => Promise.reject(new Error("read-only")),
  };
  const blogRoot = await temp();
  await Bun.write(
    resolve(blogRoot, "content.lock.json"),
    JSON.stringify({ schemaVersion: 1, releaseSha256: packaged.digest })
  );
  const prepare = async (
    scope: "all" | "production"
  ): Promise<PreparationMetrics> => {
    let metrics: PreparationMetrics | undefined;
    await prepareContent({
      profile: "full",
      scope,
      blogRoot,
      store,
      report: (reported) => {
        metrics = reported;
      },
    });
    if (!metrics) {
      throw new Error("No preparation report");
    }
    return metrics;
  };
  const active = resolve(blogRoot, "src");
  const localPage = () =>
    Bun.file(resolve(active, "content/articles/zz-local-own.mdx")).exists();
  const state = async () =>
    await Bun.file(resolve(blogRoot, ".content-state.json")).json();
  const retiredList = async () => {
    const file = Bun.file(resolve(blogRoot, ".content-retired.json"));
    return (await file.exists()) ? await file.json() : null;
  };

  expect((await prepare("production")).requiredObjects).toBeGreaterThan(0);
  expect((await state()).scope).toBe("production");
  expect(await localPage()).toBe(false);
  const emptyDomainPage = Bun.file(
    resolve(active, `content/articles/test-${emptyDomain}.mdx`)
  );
  expect(await emptyDomainPage.exists()).toBe(false);
  const expectedRetired = {
    schemaVersion: 1,
    articles: [
      { slug: "zz-local-own", domain: DOMAIN, locales: ["en", "zh-TW"] },
    ],
  };
  expect(await retiredList()).toEqual(expectedRetired);
  expect(
    await Bun.file(resolve(active, "content/articles/zz-unlisted.mdx")).exists()
  ).toBe(true);
  // Same scope: the projected tree passes the integrity check and is reused.
  expect((await prepare("production")).requiredObjects).toBe(0);

  const retirementPath = resolve(blogRoot, ".content-retired.json");
  await rm(retirementPath);
  expect((await prepare("production")).requiredObjects).toBeGreaterThan(0);
  expect(await retiredList()).toEqual(expectedRetired);
  await Bun.write(retirementPath, '{"schemaVersion":1,"articles":[]}');
  expect((await prepare("production")).requiredObjects).toBeGreaterThan(0);
  expect(await retiredList()).toEqual(expectedRetired);

  expect((await prepare("all")).requiredObjects).toBeGreaterThan(0);
  expect((await state()).scope).toBe("all");
  expect(await localPage()).toBe(true);
  expect(await emptyDomainPage.exists()).toBe(true);
  // A full tree drops nothing, so no stale list survives for pages:redirects.
  expect(await retiredList()).toBeNull();
  expect((await prepare("all")).requiredObjects).toBe(0);

  expect((await prepare("production")).requiredObjects).toBeGreaterThan(0);
  expect(await localPage()).toBe(false);
});

test("unlinkRemovedArticles drops only links to removed article pages", () => {
  const removed = new Set(["gone"]);
  expect(
    unlinkRemovedArticles(
      "[A](/articles/gone) [B](/articles/gone/#x) [C](/articles/kept/) [D](/articles/domain/gone/) [E](https://x.test/articles/gone)",
      removed
    )
  ).toBe(
    "A B [C](/articles/kept/) [D](/articles/domain/gone/) [E](https://x.test/articles/gone)"
  );
});
