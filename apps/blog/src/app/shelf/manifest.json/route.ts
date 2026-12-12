import { DOMAIN_META } from "@/app/(blog)/articles/domain-meta";
import { kindMetaFor } from "@/app/(blog)/articles/kind-meta";
import type { ArticleEntity, Normalise } from "@/app/(blog)/articles/service";
import { getArticles, isHiddenArticle } from "@/app/(blog)/articles/service";
import { essays } from "@/lib/editorial/essays";
import { essayReadingKey } from "@/lib/reading-store";
import type { ShelfManifestEntry } from "@/lib/shelf-rows";

export const dynamic = "force-static";

/**
 * Every article, archived included — not `getVisibleArticles()` — so a
 * previously-read-then-archived article still resolves to its archived
 * badge on the Shelf instead of a "no longer available" tombstone. An article
 * unlisted in production wears the same badge: it is just as hidden.
 */
export function buildManifestEntries(
  articles: Normalise<ArticleEntity>
): ShelfManifestEntry[] {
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
      archived: isHiddenArticle(meta),
      domain: meta.domain,
      kindPrefix: kindMetaFor(meta.tag).prefix,
      readingTime: meta.readingTime,
      tags: meta.tags ?? [],
    });
  }
  for (const essay of essays) {
    manifest.push({
      slug: essayReadingKey(essay.id),
      title: essay.title.en,
      localizedTitle: essay.title,
      label: "Essay",
      href: `/essays/${essay.id}`,
      archived: false,
      kindPrefix: kindMetaFor("Essay").prefix,
      readingTime: essay.readingTimeMinutes.en,
      tags: [],
    });
  }
  return manifest;
}

export async function GET() {
  const manifest = buildManifestEntries(await getArticles());

  return new Response(JSON.stringify(manifest), {
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
}
