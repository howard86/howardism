import "server-only";

import type { Journal } from "@howardism/article-contract/manifests";
import Link from "next/link";
import type { ArticleHeading, Locale } from "./service";
import {
  hasTranslation,
  isHiddenArticleSlug,
  isTranslationStale,
} from "./service";

type ReadingPath = Journal["paths"][number];
type PathStep = ReadingPath["steps"][number];

type LoadArticle = (
  slug: string,
  locale: Locale
) => Promise<{ headings: readonly ArticleHeading[]; meta: { title: string } }>;

const copy = {
  en: { label: "Reading path notes", next: "Next step" },
  "zh-TW": { label: "閱讀路徑筆記", next: "下一步" },
};

const sectionFragment = (id: string) => `#${encodeURIComponent(id)}`;

function findSection(headings: readonly ArticleHeading[], id: string) {
  return headings.find((heading) => heading.depth === 2 && heading.id === id);
}

async function loadSection(
  step: PathStep,
  locale: Locale,
  loadArticle: LoadArticle
) {
  const article = await loadArticle(step.slug, locale);
  const heading = findSection(article.headings, step.sectionId);
  if (!heading) {
    return null;
  }
  const prefix = locale === "zh-TW" ? "/zh-TW" : "";
  return {
    heading: heading.text,
    href: `${prefix}/articles/${step.slug}${sectionFragment(heading.id)}`,
    locale,
    title: article.meta.title,
  };
}

async function nextSection(
  step: PathStep,
  locale: Locale,
  loadArticle: LoadArticle
) {
  if (
    locale === "zh-TW" &&
    hasTranslation(step.slug) &&
    !isTranslationStale(step.slug)
  ) {
    const translated = await loadSection(step, locale, loadArticle);
    if (translated) {
      return translated;
    }
  }
  return loadSection(step, "en", loadArticle);
}

interface SectionNotesProps {
  headings: readonly ArticleHeading[];
  loadArticle: LoadArticle;
  locale: Locale;
  paths: readonly ReadingPath[];
  slug: string;
}

export async function SectionNotes({
  headings,
  loadArticle,
  locale,
  paths,
  slug,
}: SectionNotesProps) {
  const matches = paths.flatMap((path) => {
    const index = path.steps.findIndex((entry) => entry.slug === slug);
    const step = path.steps[index];
    const heading = step && findSection(headings, step.sectionId);
    if (
      !(step && heading) ||
      path.steps.some((entry) => isHiddenArticleSlug(entry.slug, true))
    ) {
      return [];
    }
    return [{ path, step, heading, next: path.steps[index + 1] }];
  });
  if (matches.length === 0) {
    return null;
  }

  const previews = await Promise.all(
    matches.map(({ next }) =>
      next ? nextSection(next, locale, loadArticle) : null
    )
  );

  return (
    <aside
      aria-label={copy[locale].label}
      className="not-prose border-border my-8 border-t pt-5"
    >
      <p className="text-foreground-subtle mb-3 font-mono text-xs">
        {copy[locale].label}
      </p>
      <ul className="space-y-4">
        {matches.map(({ path, step, heading, next }, index) => {
          const preview = previews[index];
          return (
            <li
              className="border-border bg-card rounded-md border p-4"
              key={path.id}
            >
              <p className="font-display text-foreground font-semibold">
                {path.title[locale]}
              </p>
              <a
                className="text-brand text-sm underline underline-offset-4"
                href={sectionFragment(heading.id)}
              >
                {heading.text}
              </a>
              <p className="font-body text-muted-foreground mt-2">
                {step.note[locale]}
              </p>
              {preview && next ? (
                <div className="border-border mt-3 border-t pt-3">
                  <p className="text-foreground-subtle mb-1 font-mono text-xs">
                    {copy[locale].next}
                  </p>
                  <Link
                    className="text-brand text-sm underline underline-offset-4"
                    href={preview.href}
                    hrefLang={preview.locale}
                    lang={preview.locale}
                    prefetch={false}
                  >
                    {preview.title} · {preview.heading}
                  </Link>
                  <p className="font-body text-muted-foreground mt-1 text-sm">
                    {next.note[locale]}
                  </p>
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </aside>
  );
}
