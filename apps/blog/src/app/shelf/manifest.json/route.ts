import { articleVisibility } from "@howardism/article-contract";
import type { ReleaseEntry } from "@howardism/article-contract/manifests/release-history";
import { DOMAIN_META } from "@/app/(blog)/articles/domain-meta";
import { kindMetaFor } from "@/app/(blog)/articles/kind-meta";
import type { ArticleEntity, Normalise } from "@/app/(blog)/articles/service";
import {
  getArticles,
  getReleaseHistory,
  isHiddenArticle,
} from "@/app/(blog)/articles/service";
import { pagesArticleRoute } from "@/config/article-redirects";
import { isPagesExport } from "@/config/deploy-target";
import type { ShelfManifestEntry } from "@/lib/shelf-rows";

export const dynamic = "force-static";

/**
 * Every article, archived included — not `getVisibleArticles()` — so a
 * previously-read-then-archived article still resolves to its archived
 * badge on the Shelf instead of a "no longer available" tombstone. An article
 * unlisted in production wears the same badge: it is just as hidden.
 */
export function buildManifestEntries(
  articles: Normalise<ArticleEntity>,
  pages = isPagesExport,
  releases: readonly Pick<ReleaseEntry, "new" | "no" | "revised">[] = []
): ShelfManifestEntry[] {
  const issuesBySlug = new Map<string, number[]>();
  for (const { new: added, no, revised } of releases) {
    for (const slug of new Set([...added, ...revised])) {
      const issues = issuesBySlug.get(slug);
      if (issues) {
        issues.push(no);
      } else {
        issuesBySlug.set(slug, [no]);
      }
    }
  }
  const manifest: ShelfManifestEntry[] = [];
  for (const id of articles.ids) {
    const entity = articles.entities[id];
    if (!entity) {
      continue;
    }
    const { meta } = entity;
    manifest.push({
      slug: id,
      title: meta.title,
      label: meta.domain ? DOMAIN_META[meta.domain].label : meta.tag,
      href: `/articles/${id}`,
      issues:
        !pages || articleVisibility(meta) === "public"
          ? issuesBySlug.get(id)
          : undefined,
      archived:
        isHiddenArticle(meta, pages) || (pages && !pagesArticleRoute(id, "en")),
      domain: meta.domain,
      kindPrefix: kindMetaFor(meta.tag).prefix,
      readingTime: meta.readingTime,
      tags: meta.tags ?? [],
    });
  }
  return manifest;
}

export async function GET() {
  const [articles, { releases }] = await Promise.all([
    getArticles(),
    getReleaseHistory(),
  ]);
  const manifest = buildManifestEntries(articles, isPagesExport, releases);

  return new Response(JSON.stringify(manifest), {
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
}
