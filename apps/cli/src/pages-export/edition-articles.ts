import { articleVisibility, WIKI_DOMAINS } from "@howardism/article-contract";
import type { ArticlesMetaManifest } from "@howardism/article-contract/manifests/articles-meta";

export const MOC_SLUG_BY_DOMAIN_PAGE = new Map(
  WIKI_DOMAINS.filter((domain) => domain !== "syntheses").map((domain) => [
    `articles/domain/${domain}/index.html`,
    `moc-${domain}`,
  ])
);

const inlineMocs = new Set(MOC_SLUG_BY_DOMAIN_PAGE.values());

export function editionEnglishArticles(
  articles: ArticlesMetaManifest["articles"]
): ArticlesMetaManifest["articles"] {
  // Pages replaces the standalone MOC with a redirect and only renders
  // public, nonarchived MOCs on their domain pages.
  return articles.filter(
    ({ meta, slug }) =>
      !inlineMocs.has(slug) ||
      (!meta.archived && articleVisibility(meta) === "public")
  );
}
