import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { EditionManifest } from "@howardism/article-contract/manifests/edition";
import type { ReleaseEntry } from "@howardism/article-contract/manifests/release-history";
import { EMPTY_RELEASE_HISTORY } from "@howardism/article-contract/manifests/release-history";
import { contentPaths } from "../content/paths";
import { renderedEditionArticlePath, verifyEdition } from "./verify-edition";

const RELEASE_DIGEST = "a".repeat(64);
const FIRST_RELEASE = {
  date: "2026-10-02",
  new: ["first-article"],
  no: 11,
  revised: [],
};
const CURRENT_RELEASE = {
  date: "2026-12-01",
  new: ["next-article"],
  no: 12,
  revised: ["first-article"],
};
const FIRST_EN = "articles/first-article/index.html";
const NEXT_EN = "articles/next-article/index.html";
const FIRST_ZH = "zh-TW/articles/first-article/index.html";
const ROUTES = new Set([FIRST_EN, NEXT_EN, FIRST_ZH]);
const ARTICLE = "<div data-article-body><p>Rendered body</p></div>";
const MOC_SLUG = "moc-agent-systems";
const MOC_ARTICLE_PATH = `articles/${MOC_SLUG}/index.html`;
const MOC_DOMAIN_PATH = "articles/domain/agent-systems/index.html";
const MOC = `<div data-edition-article="${MOC_SLUG}"><p>Rendered MOC</p></div>`;
const MOC_REDIRECT =
  '<meta http-equiv="refresh" content="0; url=/articles/domain/agent-systems/">';
const DECOYS =
  '<script>const html = `<li data-release-number="13" data-article-body>`;</script>' +
  '<!-- <li data-release-number="13" data-article-body> -->';
const ARCHIVE =
  '<ol><li data-release-number="12"></li><li data-release-number="11"></li></ol>';
const MISSING_EDITION = /Cannot verify .*edition\.json.*ENOENT/u;
const META = {
  date: FIRST_RELEASE.date,
  title: "Article",
  description: "Body",
};

function englishArticle(slug: string) {
  return {
    meta: { ...META, imageAlt: "", readingTime: 1, tag: "Essay" },
    slug,
    sourceHash: slug,
  };
}

function renderedArticles(pages: ReadonlyMap<string, string>): Set<string> {
  const rendered = new Set<string>();
  for (const [path, html] of pages) {
    const articlePath = renderedEditionArticlePath(path, html);
    if (articlePath !== undefined) {
      rendered.add(articlePath);
    }
  }
  return rendered;
}

function history(
  releases: readonly Pick<ReleaseEntry, "date" | "new" | "no" | "revised">[]
) {
  return {
    ...EMPTY_RELEASE_HISTORY,
    releases: releases.map((release) => ({
      ...release,
      resolved: [],
      sourcesGained: {},
    })),
  };
}

function edition(): EditionManifest {
  return {
    current: {
      counts: { en: 2, images: 1, "zh-TW": 1 },
      no: 12,
      releaseSha256: RELEASE_DIGEST,
    },
    releases: [CURRENT_RELEASE, FIRST_RELEASE].map((release) => ({
      ...release,
      downloads: [],
    })),
    schemaVersion: 1,
  };
}

async function write(path: string, value: unknown): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  await Bun.write(
    path,
    typeof value === "string" ? value : JSON.stringify(value)
  );
}

describe("edition export checks", () => {
  let root: string;
  let out: string;
  let content: ReturnType<typeof contentPaths>;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "pages-verify-edition-"));
    out = join(root, "out");
    content = contentPaths(join(root, "src"));
    await Promise.all([
      write(join(out, "edition.json"), edition()),
      write(join(out, ".well-known/howardism-content.json"), {
        applicationCommit: "c".repeat(40),
        materializedTreeSha256: "d".repeat(64),
        profile: "full",
        releaseSha256: RELEASE_DIGEST,
        schemaVersion: 1,
      }),
      write(join(out, "archive/index.html"), ARCHIVE + DECOYS),
      write(content.manifest("articles-meta.json"), {
        articles: ["first-article", "next-article"].map(englishArticle),
        generatedOn: META.date,
      }),
      write(content.manifest("articles-meta.zh-TW.json"), {
        articles: [{ meta: META, slug: "first-article" }],
        generatedOn: META.date,
        locale: "zh-TW",
      }),
      write(
        content.manifest("release-history.json"),
        history([FIRST_RELEASE, CURRENT_RELEASE])
      ),
    ]);
  });

  afterEach(async () => {
    await rm(root, { force: true, recursive: true });
  });

  it("accepts both locale projections and all history entries in either order", async () => {
    const pages = new Map([
      [FIRST_EN, ARTICLE],
      [
        NEXT_EN,
        `${ARTICLE}<script>var meta = 'http-equiv="refresh"';</script>`,
      ],
      [FIRST_ZH, ARTICLE],
      [
        "articles/old/index.html",
        `<meta http-equiv='Refresh' content='0; url=/articles/first-article/'>${ARTICLE}`,
      ],
      ["zh-TW/articles/retired/index.html", '<meta http-equiv="refresh">'],
      [
        "zh-TW/articles/fallback/index.html",
        '<h1 data-blog-not-found="">404</h1>',
      ],
      ["articles/serialized/index.html", DECOYS],
      ["articles/domain/index.html", "<h1>Domains</h1>"],
      ["articles/domain/category/index.html", ARTICLE],
    ]);
    expect(await verifyEdition(out, content, renderedArticles(pages))).toEqual(
      []
    );
  });

  it("counts an inline MOC at its canonical domain route beside the article redirect", async () => {
    const manifest = edition();
    manifest.current.counts.en = 3;
    await Promise.all([
      write(join(out, "edition.json"), manifest),
      write(content.manifest("articles-meta.json"), {
        articles: ["first-article", "next-article", MOC_SLUG].map(
          englishArticle
        ),
        generatedOn: META.date,
      }),
    ]);
    const pages = new Map([
      [FIRST_EN, ARTICLE],
      [NEXT_EN, ARTICLE],
      [FIRST_ZH, ARTICLE],
      [MOC_ARTICLE_PATH, MOC_REDIRECT],
      [MOC_DOMAIN_PATH, MOC],
    ]);

    expect(await verifyEdition(out, content, renderedArticles(pages))).toEqual(
      []
    );

    pages.delete(MOC_DOMAIN_PATH);
    pages.set(MOC_ARTICLE_PATH, ARTICLE);
    expect(await verifyEdition(out, content, renderedArticles(pages))).toEqual([
      `en rendered articles: 1 missing: ${MOC_DOMAIN_PATH}`,
      `en rendered articles: 1 unexpected: ${MOC_ARTICLE_PATH}`,
    ]);
  });

  it("accepts redirect-only hidden MOCs and still counts their translations", async () => {
    const archived = englishArticle(MOC_SLUG);
    const unlisted = englishArticle("moc-agent-security");
    const localizedMoc = `zh-TW/${MOC_ARTICLE_PATH}`;
    const manifest = edition();
    manifest.current.counts["zh-TW"] = 2;
    await Promise.all([
      write(join(out, "edition.json"), manifest),
      write(content.manifest("articles-meta.json"), {
        articles: [
          englishArticle("first-article"),
          englishArticle("next-article"),
          { ...archived, meta: { ...archived.meta, archived: true } },
          { ...unlisted, meta: { ...unlisted.meta, visibility: "unlisted" } },
        ],
        generatedOn: META.date,
      }),
      write(content.manifest("articles-meta.zh-TW.json"), {
        articles: ["first-article", MOC_SLUG].map((slug) => ({
          slug,
          meta: META,
        })),
        generatedOn: META.date,
        locale: "zh-TW",
      }),
    ]);
    const pages = new Map([
      [FIRST_EN, ARTICLE],
      [NEXT_EN, ARTICLE],
      [FIRST_ZH, ARTICLE],
      [localizedMoc, ARTICLE],
      [MOC_ARTICLE_PATH, MOC_REDIRECT],
      [MOC_DOMAIN_PATH, "<h1>Agent Systems</h1>"],
      ["articles/moc-agent-security/index.html", '<meta http-equiv="refresh">'],
      ["articles/domain/agent-security/index.html", "<h1>Agent Security</h1>"],
    ]);

    expect(await verifyEdition(out, content, renderedArticles(pages))).toEqual(
      []
    );
  });

  it("excludes retired article routes in both locales and still checks ordinary articles", async () => {
    const retired = "wiki-changelog";
    const englishPath = `articles/${retired}/index.html`;
    const localizedPath = `zh-TW/${englishPath}`;
    const stub = '<meta http-equiv="refresh" content="0; url=/articles/">';
    await Promise.all([
      write(content.manifest("articles-meta.json"), {
        articles: ["first-article", "next-article", retired].map(
          englishArticle
        ),
        generatedOn: META.date,
      }),
      write(content.manifest("articles-meta.zh-TW.json"), {
        articles: ["first-article", retired].map((slug) => ({
          slug,
          meta: META,
        })),
        generatedOn: META.date,
        locale: "zh-TW",
      }),
      write(
        content.manifest("release-history.json"),
        history([
          { ...FIRST_RELEASE, new: [...FIRST_RELEASE.new, retired] },
          CURRENT_RELEASE,
        ])
      ),
    ]);
    const pages = new Map([
      [FIRST_EN, ARTICLE],
      [NEXT_EN, ARTICLE],
      [FIRST_ZH, ARTICLE],
      [englishPath, stub],
      [localizedPath, stub],
    ]);

    expect(await verifyEdition(out, content, renderedArticles(pages))).toEqual(
      []
    );

    pages.set(FIRST_ZH, stub);
    expect(await verifyEdition(out, content, renderedArticles(pages))).toEqual([
      "edition.json zh-TW article count is 1; rendered 0",
      `zh-TW rendered articles: 1 missing: ${FIRST_ZH}`,
    ]);
  });

  it.each([
    ["a missing marker", MOC_DOMAIN_PATH, ARTICLE],
    [
      "a marker for another MOC",
      MOC_DOMAIN_PATH,
      '<div data-edition-article="moc-agent-security"></div>',
    ],
    [
      "a different domain page",
      "articles/domain/agent-security/index.html",
      MOC,
    ],
    [
      "a noncanonical domain",
      "articles/domain/other/index.html",
      '<div data-edition-article="moc-other"></div>',
    ],
    ["a zh-TW domain page", `zh-TW/${MOC_DOMAIN_PATH}`, MOC],
    ["an unrelated page", "archive/index.html", MOC],
    [
      "a marker in script text",
      MOC_DOMAIN_PATH,
      `<script>const html = '${MOC}';</script>`,
    ],
    ["a marked redirect", MOC_DOMAIN_PATH, `${MOC_REDIRECT}${MOC}`],
  ])("does not count an inline MOC with %s", (_label, path, html) => {
    expect(renderedEditionArticlePath(path, html)).toBeUndefined();
  });

  it("requires edition.json", async () => {
    await rm(join(out, "edition.json"));
    await expect(verifyEdition(out, content, ROUTES)).rejects.toThrow(
      MISSING_EDITION
    );
  });

  it("verifies history-free exports without an edition and rejects stale releases", async () => {
    const historyPath = content.manifest("release-history.json");
    const archivePath = join(out, "archive/index.html");
    await write(historyPath, EMPTY_RELEASE_HISTORY);
    expect(await verifyEdition(out, content, ROUTES)).toEqual([
      "edition.json exists without release history",
      "/archive/index.html data-release-number: 2 unexpected: 11, 12",
    ]);

    await rm(join(out, "edition.json"));
    await write(archivePath, "<p>No releases are available yet.</p>");
    expect(await verifyEdition(out, content, ROUTES)).toEqual([]);
    expect(
      await verifyEdition(out, content, new Set([FIRST_EN, NEXT_EN]))
    ).toEqual([`zh-TW rendered articles: 1 missing: ${FIRST_ZH}`]);
  });

  it("rejects different article identities even when both locale counts match", async () => {
    const wrong = new Set([
      NEXT_EN,
      "articles/stale/index.html",
      "zh-TW/articles/stale/index.html",
    ]);
    const failures = await verifyEdition(out, content, wrong);

    expect(failures).toEqual([
      `en rendered articles: 1 missing: ${FIRST_EN}`,
      "en rendered articles: 1 unexpected: articles/stale/index.html",
      `zh-TW rendered articles: 1 missing: ${FIRST_ZH}`,
      "zh-TW rendered articles: 1 unexpected: zh-TW/articles/stale/index.html",
    ]);
  });

  it("rejects a stale digest, incorrect counts and a missing article body", async () => {
    const stale = edition();
    stale.current.counts.en = 3;
    stale.current.releaseSha256 = "b".repeat(64);
    await write(join(out, "edition.json"), stale);
    const rendered = renderedArticles(
      new Map([
        [FIRST_EN, ARTICLE],
        [NEXT_EN, ARTICLE],
        [FIRST_ZH, DECOYS],
      ])
    );

    expect(await verifyEdition(out, content, rendered)).toEqual([
      "edition.json releaseSha256 differs from /.well-known/howardism-content.json",
      "edition.json en article count is 3; rendered 2",
      "edition.json zh-TW article count is 1; rendered 0",
      `zh-TW rendered articles: 1 missing: ${FIRST_ZH}`,
    ]);
  });

  it("checks the current release and includes every historical release in edition and archive", async () => {
    const stale = edition();
    stale.current.no = 11;
    stale.releases = [{ ...CURRENT_RELEASE, revised: [], downloads: [] }];
    await Promise.all([
      write(join(out, "edition.json"), stale),
      write(
        join(out, "archive/index.html"),
        '<li data-release-number="12"></li><li data-release-number="13"></li><script>var release = `<li data-release-number="11">`;</script>'
      ),
    ]);

    expect(await verifyEdition(out, content, ROUTES)).toEqual([
      "edition.json current release is 11; release-history.json ends at 12",
      "edition.json releases: 1 missing: 11",
      "edition.json release 12 differs from release-history.json (date, new or revised)",
      "/archive/index.html data-release-number: 1 missing: 11",
      "/archive/index.html data-release-number: 1 unexpected: 13",
    ]);
  });

  it("compares release changes only for public nonarchived English articles", async () => {
    const archived = englishArticle("archived");
    const unlisted = englishArticle("unlisted");
    const excludedSlugs = [archived.slug, unlisted.slug, "retired"];
    const rendered = new Set([
      ...ROUTES,
      `articles/${archived.slug}/index.html`,
      `articles/${unlisted.slug}/index.html`,
    ]);
    const filtered = edition();
    filtered.current.counts.en = 4;
    await Promise.all([
      write(join(out, "edition.json"), filtered),
      write(content.manifest("articles-meta.json"), {
        articles: [
          englishArticle("first-article"),
          englishArticle("next-article"),
          { ...archived, meta: { ...archived.meta, archived: true } },
          { ...unlisted, meta: { ...unlisted.meta, visibility: "unlisted" } },
        ],
        generatedOn: META.date,
      }),
      write(
        content.manifest("release-history.json"),
        history([
          { ...FIRST_RELEASE, new: [...FIRST_RELEASE.new, ...excludedSlugs] },
          {
            ...CURRENT_RELEASE,
            revised: [...CURRENT_RELEASE.revised, ...excludedSlugs],
          },
        ])
      ),
    ]);

    expect(await verifyEdition(out, content, rendered)).toEqual([]);

    const validReleases = filtered.releases;
    await write(join(out, "edition.json"), {
      ...filtered,
      releases: validReleases.map((release) =>
        release.no === CURRENT_RELEASE.no
          ? { ...release, revised: [...release.revised, unlisted.slug] }
          : release
      ),
    });
    expect(await verifyEdition(out, content, rendered)).toEqual([
      "edition.json release 12 differs from release-history.json (date, new or revised)",
    ]);
  });

  it("rejects duplicate release numbers in edition and archive", async () => {
    const duplicate = edition();
    duplicate.releases.push({ ...CURRENT_RELEASE, downloads: [] });
    await Promise.all([
      write(join(out, "edition.json"), duplicate),
      write(
        join(out, "archive/index.html"),
        `${ARCHIVE}<span data-release-number="12"></span>`
      ),
    ]);

    expect(await verifyEdition(out, content, ROUTES)).toEqual([
      "edition.json contains duplicate release numbers",
      '/archive/index.html repeats data-release-number="12"',
    ]);
  });
});
