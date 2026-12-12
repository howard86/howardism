import { expect, it, spyOn } from "bun:test";
import * as articles from "@/app/(blog)/articles/service";
import { GET } from "@/app/api/search/articles.json/route";
import searchIndex from "@/data/search-index.json";

it("projects translated search text for public indexed articles only", async () => {
  const [translated, fallback, unlisted] = searchIndex.entries;
  const translation = { title: "代理迴圈模式", description: "基本操作。" };
  const translations = spyOn(
    articles,
    "getTranslatedArticleLinks"
  ).mockResolvedValue(
    [translated.slug, unlisted.slug, "missing-from-search-index"].map(
      (slug) => ({
        slug,
        ...translation,
        date: "2026-01-01",
        readingTime: 5,
        tag: "Concept",
      })
    )
  );
  const visibility = spyOn(articles, "isHiddenArticleSlug").mockImplementation(
    (slug, publicOnly) =>
      publicOnly === true && slug !== translated.slug && slug !== fallback.slug
  );

  try {
    const response = await GET();
    expect(response.ok).toBe(true);
    expect(await response.json()).toEqual([
      { ...translated, translation },
      fallback,
    ]);
    expect(visibility).toHaveBeenCalledWith(unlisted.slug, true);
  } finally {
    visibility.mockRestore();
    translations.mockRestore();
  }
});
