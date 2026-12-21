import { expect, it, spyOn } from "bun:test";
import * as articles from "@/app/(blog)/articles/service";
import { GET } from "@/app/api/search/articles.json/route";
import { loadSearchIndex } from "@/components/search/search-data";
import searchIndex from "@/data/search-index.json";

it("serves public search entries with compact translations", async () => {
  const [translated, sameTitle, sameDescription, sameText, fallback, unlisted] =
    searchIndex.entries;
  const translation = { title: "代理迴圈模式", description: "基本操作。" };
  const localizedEntries = [
    { slug: translated.slug, ...translation },
    { slug: sameTitle.slug, ...translation, title: sameTitle.title },
    {
      slug: sameDescription.slug,
      title: "",
      description: sameDescription.description,
    },
    {
      slug: sameText.slug,
      title: sameText.title,
      description: sameText.description,
    },
    { slug: unlisted.slug, ...translation },
    { slug: "missing-from-search-index", ...translation },
  ];
  const publicSlugs = new Set(
    [translated, sameTitle, sameDescription, sameText, fallback].map(
      ({ slug }) => slug
    )
  );
  const translations = spyOn(
    articles,
    "getTranslatedArticleLinks"
  ).mockResolvedValue(
    localizedEntries.map((entry) => ({
      ...entry,
      date: "2026-01-01",
      readingTime: 5,
      tag: "Concept",
    }))
  );
  const visibility = spyOn(articles, "isHiddenArticleSlug").mockImplementation(
    (slug, publicOnly) => publicOnly === true && !publicSlugs.has(slug)
  );

  const manifestEntry = { ...translated, buildOnly: "manifest-only" };
  searchIndex.entries[0] = manifestEntry;
  try {
    const response = await GET();
    expect(response.ok).toBe(true);
    expect(await response.clone().json()).toEqual([
      { ...translated, translation },
      { ...sameTitle, translation: { description: translation.description } },
      { ...sameDescription, translation: { title: "" } },
      { ...sameText, translation: {} },
      fallback,
    ]);
  } finally {
    searchIndex.entries[0] = translated;
    visibility.mockRestore();
    translations.mockRestore();
  }
});

it("loads the feed once, shares the in-flight request and fills translation gaps", async () => {
  const base = {
    domain: "agent-systems",
    keywords: "",
    tag: "Concept",
  };
  const feed = [
    {
      ...base,
      slug: "a",
      title: "A",
      description: "da",
      translation: { description: "ta" },
    },
    {
      ...base,
      slug: "b",
      title: "B",
      description: "db",
      translation: { title: "" },
    },
    { ...base, slug: "c", title: "C", description: "dc", translation: {} },
    { ...base, slug: "d", title: "D", description: "dd" },
  ];
  const fetchFeed = spyOn(globalThis, "fetch");
  try {
    fetchFeed
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(Response.json(feed));
    await expect(loadSearchIndex()).rejects.toThrow(
      "Couldn't load search articles (HTTP 503)"
    );

    // A failed load is not cached: the next call retries and shares one request.
    const pending = loadSearchIndex();
    expect(loadSearchIndex()).toBe(pending);
    expect(await pending).toEqual([
      {
        ...base,
        slug: "a",
        title: "A",
        description: "da",
        translation: { title: "A", description: "ta" },
      },
      {
        ...base,
        slug: "b",
        title: "B",
        description: "db",
        translation: { title: "", description: "db" },
      },
      {
        ...base,
        slug: "c",
        title: "C",
        description: "dc",
        translation: { title: "C", description: "dc" },
      },
      { ...base, slug: "d", title: "D", description: "dd" },
    ]);
    expect(fetchFeed.mock.calls).toEqual([
      ["/api/search/articles.json"],
      ["/api/search/articles.json"],
    ]);
  } finally {
    fetchFeed.mockRestore();
  }
});
