import type { WikiDomain } from "@howardism/article-contract";
import { WIKI_DOMAINS } from "@howardism/article-contract";
import type { Journal } from "@howardism/article-contract/manifests";
import type { ArticleGraph } from "@howardism/article-contract/manifests/graph";
import type { OpenQuestionConcept } from "@howardism/article-contract/manifests/open-questions";
import type { WikiSource } from "@howardism/article-contract/manifests/wiki-sources";
import { plainDescription } from "@/app/(blog)/[locale]/articles/plain-description";
import type {
  ArticleEntity,
  ArticleHeading,
  Locale,
  LocalizedArticleLink,
  Normalise,
} from "@/app/(blog)/articles/service";

export type LocalizedText = Record<Locale, string>;

export interface ArticleTitle {
  slug: string;
  title: string;
  translatedTitle?: string;
}

export interface JournalArticle extends ArticleTitle {
  description: string;
  translatedDescription?: string;
}

export interface JournalEssay extends JournalArticle {
  readingTime?: number;
}

export interface JournalConcept extends JournalArticle {
  incoming: ArticleTitle[];
  outgoing: ArticleTitle[];
}

export const CONCEPT_DOMAINS = [...WIKI_DOMAINS, "uncategorized"] as const;
export type ConceptDomain = WikiDomain | "uncategorized";

export interface ConceptGroup {
  concepts: JournalConcept[];
  domain: ConceptDomain;
  questionCount: number;
}

export interface JournalSource extends Omit<WikiSource, "citedBy"> {
  articles: ArticleTitle[];
}

interface Passage {
  id: string;
  title: string;
}

export interface JournalStep {
  article: ArticleTitle;
  note: LocalizedText;
  section: Passage;
  translatedSection?: Passage;
}

export interface JournalPath {
  id: string;
  steps: JournalStep[];
  title: LocalizedText;
}

export function articleHref(slug: string, locale: Locale, sectionId?: string) {
  const prefix = locale === "zh-TW" ? "/zh-TW" : "";
  const hash = sectionId ? `#${encodeURIComponent(sectionId)}` : "";
  return `${prefix}/articles/${slug}${hash}`;
}

export const conceptDomainHref = (domain: ConceptDomain) =>
  `/concepts/domain/${domain}`;

function articleTitle(
  slug: string,
  title: string,
  translation?: LocalizedArticleLink
): ArticleTitle {
  return { slug, title, translatedTitle: translation?.title };
}

export function buildJournalArticles(
  visible: Normalise<ArticleEntity>,
  translated: readonly LocalizedArticleLink[]
) {
  const translations = new Map(translated.map((entry) => [entry.slug, entry]));
  const articles = new Map<
    string,
    JournalEssay & { domain?: WikiDomain; tag: string }
  >();
  for (const slug of visible.ids) {
    const entry = visible.entities[slug];
    if (!entry) {
      continue;
    }
    const { meta } = entry;
    const translation = translations.get(slug);
    articles.set(slug, {
      ...articleTitle(slug, meta.title, translation),
      description: plainDescription(meta.description),
      translatedDescription: translation
        ? plainDescription(translation.description)
        : undefined,
      domain: meta.domain,
      readingTime: meta.readingTime,
      tag: meta.tag,
    });
  }
  return articles;
}

type JournalArticles = ReturnType<typeof buildJournalArticles>;

function titleOf({ slug, title, translatedTitle }: ArticleTitle): ArticleTitle {
  return { slug, title, translatedTitle };
}

export function buildEssays(
  articles: JournalArticles,
  featuredSlugs: Journal["featuredEssays"]
) {
  const essays = new Map(
    [...articles].filter(([, article]) => article.tag === "Essay")
  );
  const featured: JournalEssay[] = [];
  for (const slug of featuredSlugs) {
    const essay = essays.get(slug);
    if (essay) {
      featured.push(essay);
      essays.delete(slug);
    }
  }
  return { featured, remaining: [...essays.values()] };
}

export function buildConceptGroups(
  articles: JournalArticles,
  backlinks: ArticleGraph["backlinks"],
  questions: readonly OpenQuestionConcept[]
): ConceptGroup[] {
  const groups = new Map<ConceptDomain, ConceptGroup>(
    CONCEPT_DOMAINS.map((domain) => [
      domain,
      { domain, concepts: [], questionCount: 0 },
    ])
  );
  const concepts = new Map<string, JournalConcept>();
  const titles = new Map<string, ArticleTitle>();
  for (const [slug, article] of articles) {
    if (article.tag === "Concept") {
      const concept = { ...article, incoming: [], outgoing: [] };
      concepts.set(slug, concept);
      titles.set(slug, titleOf(concept));
      groups.get(article.domain ?? "uncategorized")?.concepts.push(concept);
    }
  }

  for (const [slug, concept] of concepts) {
    const target = titles.get(slug);
    const sources = new Set(backlinks[slug]?.map((edge) => edge.slug));
    for (const sourceSlug of sources) {
      const source = concepts.get(sourceSlug);
      const sourceTitle = titles.get(sourceSlug);
      if (source && sourceTitle && target && source !== concept) {
        concept.incoming.push(sourceTitle);
        source.outgoing.push(target);
      }
    }
  }

  for (const { slug, questions: entries } of questions) {
    const article = articles.get(slug);
    if (!concepts.has(slug)) {
      continue;
    }
    const group = groups.get(article?.domain ?? "uncategorized");
    if (group) {
      group.questionCount += entries.length;
    }
  }

  return [...groups.values()].filter(({ concepts: items }) => items.length);
}

export function buildSources(
  articles: JournalArticles,
  sources: readonly WikiSource[]
): JournalSource[] {
  return sources
    .flatMap(({ citedBy, ...source }) => {
      const citingArticles = [...new Set(citedBy)].flatMap((slug) => {
        const article = articles.get(slug);
        return article ? [titleOf(article)] : [];
      });
      return citingArticles.length
        ? [{ ...source, articles: citingArticles }]
        : [];
    })
    .sort((first, second) => second.articles.length - first.articles.length);
}

export interface PathHeadings {
  en: readonly ArticleHeading[];
  translated?: readonly ArticleHeading[];
  translationCurrent?: boolean;
}

function translatedHeadingAt(headings: PathHeadings, index: number) {
  const { en, translated, translationCurrent } = headings;
  const original = en[index];
  const exact = translated?.find(
    ({ id, depth }) => id === original.id && depth === original.depth
  );
  if (exact) {
    return exact;
  }
  if (
    translationCurrent &&
    translated?.length === en.length &&
    en.every(
      ({ depth, id }, position) =>
        depth === translated[position].depth &&
        (id === translated[position].id ||
          !translated.some((heading) => heading.id === id))
    )
  ) {
    return translated[index];
  }
}

export function buildPaths(
  articles: JournalArticles,
  paths: Journal["paths"],
  headingsBySlug: ReadonlyMap<string, PathHeadings>
): JournalPath[] {
  return paths.flatMap(({ id, title, steps }) => {
    const available = steps.flatMap(({ slug, sectionId, note }) => {
      const article = articles.get(slug);
      const headings = headingsBySlug.get(slug);
      const index = headings?.en.findIndex(
        (heading) => heading.id === sectionId
      );
      if (!(article && headings && index !== undefined && index >= 0)) {
        return [];
      }
      const section = headings.en[index];
      const translatedSection = article.translatedTitle
        ? translatedHeadingAt(headings, index)
        : undefined;
      return [
        {
          article: titleOf(article),
          note,
          section: { id: section.id, title: section.text },
          translatedSection: translatedSection && {
            id: translatedSection.id,
            title: translatedSection.text,
          },
        },
      ];
    });
    return available.length ? [{ id, title, steps: available }] : [];
  });
}
