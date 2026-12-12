"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import type {
  ArticleTitle,
  JournalEssay,
  JournalPath,
  JournalStep,
  LocalizedText,
} from "@/lib/editorial/model";
import { articleHref } from "@/lib/editorial/model";
import { useJournal } from "../shell";
import { copy, journalLinks } from "./copy";
import "./hubs.css";

export function Hub({
  children,
  current,
  title,
}: {
  children: ReactNode;
  current: string;
  title: ReactNode;
}) {
  const { lang } = useJournal();
  return (
    <div className="editorial-hub">
      <header className="editorial-hub__header">
        <h1>{title}</h1>
      </header>
      {children}
      <nav
        aria-label={copy.explore[lang]}
        className="editorial-hub__jump editorial-hub__footer"
      >
        {journalLinks
          .filter(({ href }) => href !== current)
          .map(({ href, label }) => (
            <Link href={href} key={href}>
              {label[lang]}
            </Link>
          ))}
      </nav>
    </div>
  );
}

export function Gloss({ text }: { text: LocalizedText }) {
  const { gloss, lang } = useJournal();
  const alternate = lang === "en" ? "zh-TW" : "en";
  return gloss ? (
    <span className="editorial-hub__gloss" lang={alternate}>
      {text[alternate]}
    </span>
  ) : null;
}

export function WikiArticleLink({ article }: { article: ArticleTitle }) {
  const { lang } = useJournal();
  const locale = article.translatedTitle ? lang : "en";
  return (
    <Link
      href={articleHref(article.slug, locale)}
      lang={locale}
      prefetch={false}
    >
      {locale === "zh-TW" ? article.translatedTitle : article.title}
    </Link>
  );
}

export function ArticleGloss({ article }: { article: ArticleTitle }) {
  return article.translatedTitle ? (
    <Gloss text={{ en: article.title, "zh-TW": article.translatedTitle }} />
  ) : null;
}

function EssayList({
  items,
  title,
}: {
  items: readonly JournalEssay[];
  title?: string;
}) {
  const { lang } = useJournal();
  const Heading = title ? "h3" : "h2";
  return (
    <section>
      {title ? <h2>{title}</h2> : null}
      <ul className="editorial-hub__rows">
        {items.map((essay) => {
          const translated = lang === "zh-TW" && essay.translatedDescription;
          return (
            <li className="editorial-hub__split" key={essay.slug}>
              <div>
                <Heading>
                  <WikiArticleLink article={essay} />
                  <ArticleGloss article={essay} />
                </Heading>
                <p lang={translated ? lang : "en"}>
                  {translated || essay.description}
                </p>
              </div>
              {essay.readingTime ? (
                <p className="editorial-hub__meta">
                  {lang === "en"
                    ? `${essay.readingTime} min read`
                    : `閱讀約 ${essay.readingTime} 分鐘`}
                </p>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function Essays({
  featured,
  remaining,
}: {
  featured: JournalEssay[];
  remaining: JournalEssay[];
}) {
  const { lang } = useJournal();
  return (
    <Hub current="/essays" title={copy.essays[lang]}>
      {featured.length ? (
        <EssayList items={featured} title={copy.featured[lang]} />
      ) : null}
      {remaining.length ? (
        <EssayList
          items={remaining}
          title={featured.length ? copy.moreEssays[lang] : undefined}
        />
      ) : null}
      {featured.length || remaining.length ? null : (
        <p>{copy.emptyEssays[lang]}</p>
      )}
      <p>
        <Link href="/articles">{copy.notes[lang]}</Link>
      </p>
    </Hub>
  );
}

function PathText({ text }: { text: LocalizedText }) {
  const { lang } = useJournal();
  return (
    <span
      className="editorial-hub__localized"
      data-alternate={text[lang === "en" ? "zh-TW" : "en"]}
    >
      <span>{text[lang]}</span>
    </span>
  );
}

export function PathStep({ step }: { step: JournalStep }) {
  const { lang } = useJournal();
  const { article, section, translatedSection } = step;
  const translated = lang === "zh-TW" && translatedSection;
  const locale = translated ? lang : "en";
  const passage = translated || section;
  return (
    <>
      <Link
        className="editorial-hub__passage"
        href={articleHref(article.slug, locale, passage.id)}
        lang={locale}
        prefetch={false}
      >
        <PathText
          text={{
            en: section.title,
            "zh-TW": translatedSection?.title ?? section.title,
          }}
        />
        <PathText
          text={{
            en: article.title,
            "zh-TW":
              translatedSection && article.translatedTitle
                ? article.translatedTitle
                : article.title,
          }}
        />
      </Link>
      <p>
        <PathText text={step.note} />
      </p>
    </>
  );
}

export function Paths({ paths }: { paths: JournalPath[] }) {
  const { lang } = useJournal();
  return (
    <Hub current="/paths" title={<PathText text={copy.paths} />}>
      {paths.length ? (
        paths.map(({ id, title, steps }) => (
          <section id={id} key={id}>
            <h2>
              <PathText text={title} />
              <Gloss text={title} />
            </h2>
            <ol className="editorial-hub__steps">
              {steps.map((step) => (
                <li key={`${step.article.slug}#${step.section.id}`}>
                  <PathStep step={step} />
                </li>
              ))}
            </ol>
          </section>
        ))
      ) : (
        <p>{copy.emptyPaths[lang]}</p>
      )}
    </Hub>
  );
}
