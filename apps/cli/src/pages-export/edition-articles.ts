import {
  articleVisibility,
  DOMAIN_PAGE_BY_MOC,
} from "@howardism/article-contract";
import type { ArticlesMetaManifest } from "@howardism/article-contract/manifests/articles-meta";
import { pagesArticleRoute } from "../../../blog/src/config/article-redirects";

export function editionArticlePaths(
  locale: "en" | "zh-TW",
  articles: readonly { slug: string }[]
): string[] {
  return articles.flatMap(({ slug }) => {
    const route = pagesArticleRoute(slug, locale);
    return route ? [`${route.slice(1)}/index.html`] : [];
  });
}

export function editionEnglishArticlePaths(
  articles: ArticlesMetaManifest["articles"]
): string[] {
  // Only public, nonarchived maps render inline on their domain pages.
  return editionArticlePaths(
    "en",
    articles.filter(
      ({ meta, slug }) =>
        !DOMAIN_PAGE_BY_MOC.has(slug) ||
        (!meta.archived && articleVisibility(meta) === "public")
    )
  );
}
