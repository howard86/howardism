import {
  getTranslatedArticleLinks,
  isHiddenArticleSlug,
} from "@/app/(blog)/articles/service";
import type {
  SearchEntry,
  SearchTranslation,
} from "@/components/search/search-data";
import searchIndex from "@/data/search-index.json";

export const dynamic = "force-static";

export async function GET() {
  const translations = new Map<string, SearchTranslation>(
    (await getTranslatedArticleLinks()).map(({ slug, title, description }) => [
      slug,
      { title, description },
    ])
  );
  const entries: SearchEntry[] = searchIndex.entries
    .filter(({ slug }) => !isHiddenArticleSlug(slug, true))
    .map((entry) => {
      const translation = translations.get(entry.slug);
      return translation ? { ...entry, translation } : entry;
    });
  return Response.json(entries);
}
