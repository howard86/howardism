import {
  getTranslatedArticleLinks,
  isHiddenArticleSlug,
} from "@/app/(blog)/articles/service";
import type {
  SearchFeedEntry,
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
  const entries: SearchFeedEntry[] = searchIndex.entries
    .filter(({ slug }) => !isHiddenArticleSlug(slug, true))
    .map(({ description, domain, keywords, slug, tag, tags, title }) => {
      const translation = translations.get(slug);
      return {
        description,
        domain,
        keywords,
        slug,
        tag,
        tags,
        title,
        translation: translation && {
          title: translation.title === title ? undefined : translation.title,
          description:
            translation.description === description
              ? undefined
              : translation.description,
        },
      };
    });
  return Response.json(entries);
}
