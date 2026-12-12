import "server-only";

import { importArticleModule } from "@/app/(blog)/articles/render-article";
import { isTranslationStale, once } from "@/app/(blog)/articles/service";
import { getJournal, getJournalArticles } from "./loader";
import type { PathHeadings } from "./model";
import { buildPaths } from "./model";

export const getJournalPaths = once(async () => {
  const [articles, journal] = await Promise.all([
    getJournalArticles(),
    getJournal(),
  ]);
  const slugs = new Set(
    journal.paths.flatMap(({ steps }) => steps.map(({ slug }) => slug))
  );
  const headingsBySlug = new Map<string, PathHeadings>();
  await Promise.all(
    [...slugs].map(async (slug) => {
      const article = articles.get(slug);
      if (!article) {
        return;
      }
      const [original, translation] = await Promise.all([
        importArticleModule(slug, "en"),
        article.translatedTitle
          ? importArticleModule(slug, "zh-TW")
          : undefined,
      ]);
      headingsBySlug.set(slug, {
        en: original.headings,
        translated: translation?.headings,
        translationCurrent: translation && !isTranslationStale(slug),
      });
    })
  );
  return buildPaths(articles, journal.paths, headingsBySlug);
});
