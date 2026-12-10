import { describe, expect, it } from "bun:test";

import { WIKI_DOMAINS } from "@howardism/article-contract";
import type { ArticleGraph } from "@howardism/article-contract/manifests/graph";
import type { OpenQuestionsManifest } from "@howardism/article-contract/manifests/open-questions";
import type { WikiSourcesManifest } from "@howardism/article-contract/manifests/wiki-sources";
import { surfaceHash } from "@howardism/article-contract/surface";
import type { ArticleRecord } from "../content-check.ts";
import {
  checkArticlesMeta,
  checkEmptyDomains,
  checkFallbackCeiling,
  checkFrontmatter,
  checkGraphSlugRefs,
  checkHeroImages,
  checkOpenQuestionSlugRefs,
  checkWikiSourceSlugRefs,
  extractHeroImage,
  findDomainsWithoutMoc,
  findMissingHeroVariants,
  findOrphanArticles,
  findOrphanHeroImages,
  findStrayPngs,
  parseArticle,
} from "../content-check.ts";

function article(overrides: Partial<ArticleRecord> = {}): ArticleRecord {
  return {
    slug: "a",
    title: "Title",
    description: "Description",
    imageAlt: "Alt",
    domain: "agent-systems",
    heroImage: "a.webp",
    sourceHash: "hash-a",
    ...overrides,
  };
}

function mdx(frontmatter: string, hero = "../assets/a.webp"): string {
  return [
    "---",
    frontmatter,
    "---",
    `export { default as heroImage } from "${hero}";`,
    "",
    "Body.",
    "",
  ].join("\n");
}

describe("extractHeroImage", () => {
  it("captures the hero filename from the import line", () => {
    expect(extractHeroImage(mdx("title: X"))).toBe("a.webp");
  });

  it("returns null when no import line is present", () => {
    expect(extractHeroImage("---\ntitle: X\n---\n\nBody.")).toBeNull();
  });
});

describe("parseArticle", () => {
  it("reads and trims required frontmatter plus the hero image", () => {
    const raw = mdx(
      [
        "title:  Trimmed  ",
        "description: A desc",
        "imageAlt: Alt text",
        "domain: model-capability-and-training",
      ].join("\n"),
      "../assets/slug.webp"
    );
    expect(parseArticle(raw, "slug")).toEqual({
      slug: "slug",
      title: "Trimmed",
      description: "A desc",
      imageAlt: "Alt text",
      domain: "model-capability-and-training",
      heroImage: "slug.webp",
      sourceHash: surfaceHash(raw),
    });
  });

  it("defaults missing fields to empty string and null domain", () => {
    const parsed = parseArticle(mdx("title: Only"), "only");
    expect(parsed.description).toBe("");
    expect(parsed.imageAlt).toBe("");
    expect(parsed.domain).toBeNull();
  });
});

describe("checkHeroImages", () => {
  it("passes when every hero image resolves to an asset", () => {
    const articles = [article({ slug: "a", heroImage: "a.webp" })];
    expect(checkHeroImages(articles, new Set(["a.webp"]))).toEqual([]);
  });

  it("flags a hero image with no matching asset", () => {
    const articles = [article({ slug: "gone", heroImage: "gone.webp" })];
    const failures = checkHeroImages(articles, new Set(["a.webp"]));
    expect(failures).toHaveLength(1);
    expect(failures[0]).toContain("gone.webp");
  });

  it("flags an article with no hero import line", () => {
    const articles = [article({ slug: "bare", heroImage: null })];
    const failures = checkHeroImages(articles, new Set());
    expect(failures[0]).toContain("no heroImage import");
  });
});

describe("checkGraphSlugRefs", () => {
  const slugs = new Set(["a", "b"]);

  it("passes when all keys and values are real articles", () => {
    const graph: ArticleGraph = {
      backlinks: { a: [{ slug: "b", count: 1 }], b: [{ slug: "a", count: 1 }] },
      related: { b: ["a"] },
      generatedOn: "2026-01-01",
    };
    expect(checkGraphSlugRefs(graph, slugs)).toEqual([]);
  });

  it("flags a dangling value slug and a dangling key slug", () => {
    const graph: ArticleGraph = {
      backlinks: {
        a: [{ slug: "ghost", count: 1 }],
        phantom: [{ slug: "a", count: 1 }],
      },
      related: {},
      generatedOn: "2026-01-01",
    };
    const failures = checkGraphSlugRefs(graph, slugs);
    expect(failures.join("\n")).toContain("ghost");
    expect(failures.join("\n")).toContain("phantom");
    expect(failures).toHaveLength(2);
  });
});

describe("checkOpenQuestionSlugRefs", () => {
  it("flags a concept slug with no article", () => {
    const manifest: OpenQuestionsManifest = {
      byConcept: [
        {
          slug: "a",
          title: "A",
          domain: "agent-systems",
          questions: [{ kind: "now", text: "q" }],
          resolved: [],
        },
        {
          slug: "missing",
          title: "M",
          domain: "agent-systems",
          questions: [],
          resolved: [],
        },
      ],
      generatedOn: "2026-01-01",
    };
    const failures = checkOpenQuestionSlugRefs(manifest, new Set(["a"]));
    expect(failures).toHaveLength(1);
    expect(failures[0]).toContain("missing");
  });
});

describe("checkWikiSourceSlugRefs", () => {
  it("flags a citedBy slug with no article", () => {
    const manifest: WikiSourcesManifest = {
      sources: [{ title: "Paper", kind: "Paper", citedBy: ["a", "ghost"] }],
      generatedOn: "2026-01-01",
    };
    const failures = checkWikiSourceSlugRefs(manifest, new Set(["a"]));
    expect(failures).toHaveLength(1);
    expect(failures[0]).toContain("ghost");
  });
});

describe("checkFrontmatter", () => {
  it("passes when title, description and imageAlt are all present", () => {
    expect(checkFrontmatter([article()])).toEqual([]);
  });

  it("lists every missing field in one message per article", () => {
    const failures = checkFrontmatter([
      article({ slug: "bad", title: "", description: "", imageAlt: "" }),
    ]);
    expect(failures).toHaveLength(1);
    expect(failures[0]).toContain("title");
    expect(failures[0]).toContain("description");
    expect(failures[0]).toContain("imageAlt");
  });
});

describe("checkFallbackCeiling", () => {
  it("fails when the syntheses fallback exceeds a third of all articles", () => {
    const articles = [
      article({ slug: "a", domain: "syntheses" }),
      article({ slug: "b", domain: "syntheses" }),
      article({ slug: "c", domain: "agent-systems" }),
    ];
    const failures = checkFallbackCeiling(articles);
    expect(failures.length).toBeGreaterThan(0);
    expect(failures[0]).toContain("syntheses holds 2/3");
  });

  it("passes when the syntheses fallback stays under a third", () => {
    const articles = [
      article({ slug: "a", domain: "syntheses" }),
      article({ slug: "b", domain: "agent-systems" }),
      article({ slug: "c", domain: "agent-systems" }),
      article({ slug: "d", domain: "agent-systems" }),
    ];
    expect(checkFallbackCeiling(articles)).toEqual([]);
  });
});

describe("checkEmptyDomains", () => {
  it("flags a curated domain with zero articles", () => {
    const articles = WIKI_DOMAINS.filter(
      (domain) => domain !== "syntheses" && domain !== "agent-security"
    ).map((domain, i) => article({ slug: `note-${i}`, domain }));
    expect(checkEmptyDomains(articles)).toContain("agent-security: 0 articles");
  });

  it("passes when every curated domain owns at least one article", () => {
    const articles = WIKI_DOMAINS.filter(
      (domain) => domain !== "syntheses"
    ).map((domain, i) => article({ slug: `note-${i}`, domain }));
    expect(checkEmptyDomains(articles)).toEqual([]);
  });
});

describe("findOrphanArticles", () => {
  it("flags articles with missing or empty backlinks", () => {
    const articles = [
      article({ slug: "linked" }),
      article({ slug: "empty" }),
      article({ slug: "absent" }),
    ];
    const backlinks = { linked: ["other"], empty: [] };
    expect(findOrphanArticles(articles, backlinks)).toEqual([
      "empty",
      "absent",
    ]);
  });

  it("exempts moc-* start-here pages", () => {
    const articles = [article({ slug: "moc-agent-systems" })];
    expect(findOrphanArticles(articles, {})).toEqual([]);
  });
});

describe("findDomainsWithoutMoc", () => {
  it("flags domains lacking a moc-<domain> article, sorted", () => {
    const articles = [
      article({ slug: "moc-agent-systems", domain: "agent-systems" }),
      article({ slug: "note-1", domain: "agent-systems" }),
      article({ slug: "note-3", domain: "product-org" }),
    ];
    expect(findDomainsWithoutMoc(articles)).toEqual(["product-org"]);
  });

  it("exempts the syntheses fallback, which can never have a MOC", () => {
    const articles = [article({ slug: "note-2", domain: "syntheses" })];
    expect(findDomainsWithoutMoc(articles)).toEqual([]);
  });

  it("ignores articles without a domain", () => {
    expect(findDomainsWithoutMoc([article({ domain: null })])).toEqual([]);
  });
});

describe("findOrphanHeroImages", () => {
  it("flags hero images with no matching article slug, sorted", () => {
    const assets = new Set(["a.webp", "orphan.webp", "z-orphan.webp"]);
    expect(findOrphanHeroImages(assets, new Set(["a"]))).toEqual([
      "orphan.webp",
      "z-orphan.webp",
    ]);
  });

  it("still resolves a pre-migration PNG hero against its article", () => {
    const assets = new Set(["a.webp", "a.png"]);
    expect(findOrphanHeroImages(assets, new Set(["a"]))).toEqual([]);
  });
});

describe("findOrphanHeroImages with srcset variants", () => {
  it("does not flag a variant whose base hero is present", () => {
    const assets = new Set(["a.webp", "a-800.webp", "a-1200.webp"]);
    expect(findOrphanHeroImages(assets, new Set(["a"]))).toEqual([]);
  });

  it("flags a variant left behind by a deleted hero", () => {
    const assets = new Set(["a.webp", "gone-800.webp"]);
    expect(findOrphanHeroImages(assets, new Set(["a"]))).toEqual([
      "gone-800.webp",
    ]);
  });
});

describe("findMissingHeroVariants", () => {
  it("lists each width a WebP hero lacks", () => {
    const articles = [article({ slug: "a", heroImage: "a.webp" })];
    expect(
      findMissingHeroVariants(articles, new Set(["a.webp", "a-800.webp"]))
    ).toEqual(["a: no a-1200.webp"]);
  });

  it("is silent once every variant exists", () => {
    const articles = [article({ slug: "a", heroImage: "a.webp" })];
    const assets = new Set(["a.webp", "a-800.webp", "a-1200.webp"]);
    expect(findMissingHeroVariants(articles, assets)).toEqual([]);
  });

  it("leaves missing heroes and PNG heroes to the other checks", () => {
    const articles = [
      article({ slug: "gone", heroImage: "gone.webp" }),
      article({ slug: "old", heroImage: "old.png" }),
      article({ slug: "bare", heroImage: null }),
    ];
    expect(findMissingHeroVariants(articles, new Set(["old.png"]))).toEqual([]);
  });
});

describe("findStrayPngs", () => {
  it("flags source PNGs the transcode step should have removed, sorted", () => {
    const assets = new Set(["b.webp", "z.png", "a.png"]);
    expect(findStrayPngs(assets)).toEqual(["a.png", "z.png"]);
  });

  it("is silent once every hero is WebP", () => {
    expect(findStrayPngs(new Set(["a.webp", "b.webp"]))).toEqual([]);
  });
});

describe("checkArticlesMeta", () => {
  const entry = (slug: string, sourceHash: string) => ({
    slug,
    sourceHash,
    meta: {
      date: "2026-01-01",
      description: "d",
      imageAlt: "alt",
      readingTime: 1,
      tag: "Concept",
      title: "T",
    },
  });
  const manifest = (
    ...entries: ReturnType<typeof entry>[]
  ): Record<string, unknown> => ({
    generatedOn: "2026-01-01",
    articles: entries,
  });

  it("passes when every article has a matching entry", () => {
    const articles = [article({ slug: "a", sourceHash: "h1" })];
    expect(checkArticlesMeta(articles, manifest(entry("a", "h1")))).toEqual([]);
  });

  it("reports an article with no entry", () => {
    const articles = [article({ slug: "a", sourceHash: "h1" })];
    expect(checkArticlesMeta(articles, manifest())).toEqual([
      "a: missing from articles-meta.json — run bun run build:articles-meta",
    ]);
  });

  it("reports an entry with no article", () => {
    expect(checkArticlesMeta([], manifest(entry("gone", "h1")))).toEqual([
      'articles-meta.json entry "gone" has no article',
    ]);
  });

  it("reports a sourceHash that no longer matches the file", () => {
    const articles = [article({ slug: "a", sourceHash: "fresh" })];
    expect(checkArticlesMeta(articles, manifest(entry("a", "stale")))).toEqual([
      "a: articles-meta.json is stale — run bun run build:articles-meta",
    ]);
  });

  it("rejects stale publication metadata even when the translation surface matches", () => {
    const old = mdx("title: T\nvisibility: public");
    const local = mdx("title: T\nvisibility: local\nretiredLocales: [en]");
    const hash = surfaceHash(old);
    expect(surfaceHash(local)).toBe(hash);
    const stale = entry("a", hash);
    const current = parseArticle(local, "a");
    expect(checkArticlesMeta([current], manifest(stale))).toHaveLength(1);
    const meta = { ...stale.meta, visibility: "local" };
    expect(
      checkArticlesMeta([current], manifest({ ...stale, meta }))
    ).toHaveLength(1);
    const retiredMeta = { ...meta, retiredLocales: ["en"] };
    expect(
      checkArticlesMeta([current], manifest({ ...stale, meta: retiredMeta }))
    ).toEqual([]);
  });

  it("reports duplicate slug entries", () => {
    const articles = [article({ slug: "a", sourceHash: "h1" })];
    const messages = checkArticlesMeta(
      articles,
      manifest(entry("a", "h1"), entry("a", "h1"))
    );
    expect(messages).toEqual(["articles-meta.json has duplicate slug entries"]);
  });

  it("reports a manifest that does not match the contract", () => {
    const messages = checkArticlesMeta([], { articles: [] });
    expect(messages).toHaveLength(1);
    expect(messages[0]).toStartWith("articles-meta.json does not match");
  });
});
