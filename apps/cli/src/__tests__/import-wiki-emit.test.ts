import { describe, expect, it } from "bun:test";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ARTICLE_VISIBILITIES } from "@howardism/article-contract";
import type { ArticleMeta } from "../import-wiki/emit.ts";
import { buildArticleSource, emitArticle } from "../import-wiki/emit.ts";

const META: ArticleMeta = {
  date: "2026-01-01",
  title: "Test Article",
  description: "A test.",
  tag: "Concept",
  domain: "syntheses",
  readingTime: 1,
};

describe("emitArticle directory handling (O5)", () => {
  it("writes successfully when the caller has already created articlesDir", async () => {
    const dir = await mkdtemp(join(tmpdir(), "emit-precreated-"));
    try {
      const filePath = await emitArticle({
        articlesDir: dir,
        slug: "test-article",
        imageFile: "test-article.webp",
        imageAlt: "alt text",
        meta: META,
        body: "Body text.",
      });
      const written = await readFile(filePath, "utf8");
      expect(written).toContain("Test Article");
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  // Proves emitArticle no longer creates its own directory: the caller
  // (index.ts's main()) is now solely responsible for that, done once up
  // front rather than once per emitted article.
  it("no longer self-creates a missing articlesDir", async () => {
    const dir = await mkdtemp(join(tmpdir(), "emit-missing-"));
    const missingSubdir = join(dir, "does-not-exist");
    try {
      await expect(
        emitArticle({
          articlesDir: missingSubdir,
          slug: "test-article",
          imageFile: "test-article.webp",
          imageAlt: "alt text",
          meta: META,
          body: "Body text.",
        })
      ).rejects.toThrow();
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

describe("buildArticleSource visibility", () => {
  const ARGS = {
    imageFile: "test-article.webp",
    imageAlt: "alt text",
    body: "Body text.",
  };

  it("emits visibility after imageAlt and before sources", () => {
    const source = buildArticleSource({
      ...ARGS,
      meta: {
        ...META,
        visibility: "unlisted",
        sources: [{ title: "A source" }],
      },
    });
    const keys = [...source.matchAll(/^(?<key>[A-Za-z]+):/gmu)].map(
      (m) => m.groups?.key
    );
    expect(keys).toEqual([
      "date",
      "title",
      "description",
      "tag",
      "domain",
      "readingTime",
      "imageAlt",
      "visibility",
      "sources",
    ]);
    expect(source).toContain("visibility: unlisted\n");
  });

  it.each(ARTICLE_VISIBILITIES)("emits %s verbatim", (visibility) => {
    const source = buildArticleSource({
      ...ARGS,
      meta: { ...META, visibility },
    });
    expect(source).toContain(`\nvisibility: ${visibility}\n`);
  });

  it("emits explicitly retired locale URLs", () => {
    const source = buildArticleSource({
      ...ARGS,
      meta: { ...META, visibility: "local", retiredLocales: ["en", "zh-TW"] },
    });
    expect(source).toContain("\nretiredLocales:\n  - en\n  - zh-TW\n");
  });
});
