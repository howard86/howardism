import { DOMAIN_PAGE_BY_MOC, WIKI_DOMAINS } from "@howardism/article-contract";

// Retired article URLs stay reachable through the article indexes.
export const retiredArticleRedirects = [
  { source: "/articles/wiki", destination: "/articles", permanent: true },
  {
    source: "/articles/wiki-changelog",
    destination: "/articles",
    permanent: true,
  },
  {
    source: "/zh-TW/articles/wiki-changelog",
    destination: "/zh-TW/articles",
    permanent: true,
  },
  // The vault's generated question indexes are browsed on `/questions`, which
  // has no zh-TW version.
  {
    source: "/articles/open-questions",
    destination: "/questions",
    permanent: true,
  },
  {
    source: "/articles/open-questions-backlog",
    destination: "/questions",
    permanent: true,
  },
  {
    source: "/zh-TW/articles/open-questions",
    destination: "/questions",
    permanent: true,
  },
];

const retiredArticlePaths = new Set(
  retiredArticleRedirects.map(({ source }) => source)
);
const redirectedMapSlugs = new Set(
  WIKI_DOMAINS.map((domain) => `moc-${domain}`)
);

export function pagesArticleRoute(
  slug: string,
  locale: "en" | "zh-TW"
): string | undefined {
  if (locale === "en" && redirectedMapSlugs.has(slug)) {
    return DOMAIN_PAGE_BY_MOC.get(slug);
  }
  const route = `${locale === "en" ? "" : "/zh-TW"}/articles/${slug}`;
  if (!retiredArticlePaths.has(route)) {
    return route;
  }
}
