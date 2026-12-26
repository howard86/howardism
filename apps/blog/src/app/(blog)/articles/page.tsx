import { InternalLink } from "@/components/internal-link";
import { PREVIEW_DESCRIPTION_MAX } from "@/components/internal-link-shared";
import { env } from "@/config/env";
import { truncate } from "@/utils/text";
import { formatDateShort } from "@/utils/time";
import { PlatePage } from "../_shell/plate-page";
import { buildPageMetadata } from "../shared-metadata";

import { ArticleFinder } from "./article-finder";
import { groupArticlesByDomain } from "./domain-groups";
import { FilterBar } from "./filter-bar";
import { KindPlate } from "./kind-plate";
import {
  countOpenQuestionsFor,
  getNavigableTagSet,
  getTagCounts,
  getTagIndex,
  getTranslatedSlugs,
  getVisibleArticles,
} from "./service";
import { TagIndex } from "./tag-index";
import { getSectionArticles, TAG_SECTIONS } from "./tag-sections";

const ARTICLES_URL = `${env.NEXT_PUBLIC_DOMAIN_NAME}/articles`;

/** Newest-first row budget per section. */
const VISIBLE_BY_SLUG: Record<string, number> = {
  entity: 10,
  essay: 8,
  index: 8,
};

const ZH_ARTICLES_URL = `${env.NEXT_PUBLIC_DOMAIN_NAME}/zh-TW/articles`;
const hasZh = getTranslatedSlugs().length > 0;

export const metadata = buildPageMetadata({
  path: "/articles",
  title: "Notes and essays",
  description:
    "Browse the Howardism wiki by kind, from concept notes and profiles to essays and indexes.",
  ...(hasZh && {
    alternateLocale: "zh_TW",
    languages: {
      en: ARTICLES_URL,
      "zh-TW": ZH_ARTICLES_URL,
      "x-default": ARTICLES_URL,
    },
  }),
});

export default async function ArticlesIndex() {
  const [counts, visible, sections, navigable, tagIndex] = await Promise.all([
    getTagCounts(),
    getVisibleArticles(),
    Promise.all(
      TAG_SECTIONS.map(async (section) => ({
        section,
        articles: await getSectionArticles(section),
      }))
    ),
    getNavigableTagSet(),
    getTagIndex(),
  ]);

  const total = Object.values(counts).reduce((sum, n) => sum + n, 0);
  const populated = sections.filter(({ articles }) => articles.length > 0);

  const domains = new Set(
    visible.ids
      .map((slug) => visible.entities[slug]?.meta.domain)
      .filter((domain) => domain !== undefined)
  );
  const searchable = visible.ids.flatMap((slug) => {
    const meta = visible.entities[slug]?.meta;
    if (!meta) {
      return [];
    }
    const { date, description, domain, readingTime, tag, tags, title } = meta;
    return [
      {
        slug,
        meta: {
          date,
          description: truncate(description, PREVIEW_DESCRIPTION_MAX),
          domain,
          readingTime,
          tag,
          tags,
          title,
        },
      },
    ];
  });
  const openCount = countOpenQuestionsFor(visible.ids);
  const newestDate = visible.entities[visible.ids[0]]?.meta.date;

  return (
    <PlatePage
      bleed
      header="collection"
      headerChildren={
        <div className="font-interface text-muted-foreground mt-3 flex flex-wrap items-baseline gap-x-5 gap-y-2 text-sm leading-normal">
          <p className="flex flex-wrap gap-x-4">
            <span>
              {total} articles across {domains.size} domains
            </span>
            {newestDate ? (
              <span className="hidden sm:inline">
                Updated{" "}
                <time dateTime={newestDate}>{formatDateShort(newestDate)}</time>
              </span>
            ) : null}
          </p>
          {openCount > 0 && (
            <InternalLink
              className="hover:text-brand underline underline-offset-4"
              href="/questions"
            >
              {openCount} open questions
            </InternalLink>
          )}
          {hasZh && (
            <InternalLink
              className="hover:text-brand underline underline-offset-4 sm:ml-auto"
              href="/zh-TW/articles"
              hrefLang="zh-TW"
              lang="zh-TW"
            >
              繁體中文
            </InternalLink>
          )}
        </div>
      }
      plate="articles"
      title="Articles"
      width="wide"
    >
      <ArticleFinder
        articles={searchable}
        domains={domains}
        navigable={navigable}
      >
        <FilterBar
          domains={domains}
          sectionSlugs={populated.map(({ section }) => ({
            slug: section.slug,
            title: section.metaTitle,
          }))}
        />

        {populated.map(({ section, articles }, i) => (
          <KindPlate
            articles={articles}
            blurb={section.intro}
            groups={
              section.slug === "concept"
                ? groupArticlesByDomain(articles)
                : undefined
            }
            key={section.slug}
            navigable={navigable}
            position={i + 1}
            slug={section.slug}
            title={section.metaTitle}
            visibleLimit={VISIBLE_BY_SLUG[section.slug] ?? 10}
          />
        ))}

        <TagIndex tags={tagIndex} />
      </ArticleFinder>
    </PlatePage>
  );
}
