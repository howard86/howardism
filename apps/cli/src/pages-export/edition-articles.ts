import {
  articleVisibility,
  DOMAIN_PAGE_BY_MOC,
} from "@howardism/article-contract";
import type { ArticlesMetaManifest } from "@howardism/article-contract/manifests/articles-meta";

export function editionEnglishArticles(
  articles: ArticlesMetaManifest["articles"]
): ArticlesMetaManifest["articles"] {
  // Pages replaces the standalone MOC with a redirect and only renders
  // public, nonarchived MOCs on their domain pages.
  return articles.filter(
    ({ meta, slug }) =>
      !DOMAIN_PAGE_BY_MOC.has(slug) ||
      (!meta.archived && articleVisibility(meta) === "public")
  );
}
