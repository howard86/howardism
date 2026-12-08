import type { Metadata } from "next";

import { InternalLink } from "@/components/internal-link";
import { env } from "@/config/env";
import { PlatePage } from "../../_shell/plate-page";
import { DOMAIN_META } from "../../articles/domain-meta";
import { kindMetaFor } from "../../articles/kind-meta";
import type { LocalizedArticleLink } from "../../articles/service";
import {
  getTranslatedArticleLinks,
  PREFIXED_LOCALES,
} from "../../articles/service";
import {
  baseOpenGraph,
  baseTwitter,
  feedAlternates,
} from "../../shared-metadata";

const EN_ARTICLES_URL = `${env.NEXT_PUBLIC_DOMAIN_NAME}/articles`;
const ZH_ARTICLES_URL = `${env.NEXT_PUBLIC_DOMAIN_NAME}/zh-TW/articles`;

// One prerendered index per prefixed locale; any other locale 404s.
export const dynamicParams = false;
export const revalidate = false;

export function generateStaticParams(): { locale: string }[] {
  return PREFIXED_LOCALES.map((locale) => ({ locale }));
}

export const metadata: Metadata = {
  title: "文章（繁體中文）",
  description: "由 AI 從英文原文翻譯的文章。",
  alternates: {
    canonical: ZH_ARTICLES_URL,
    types: feedAlternates,
    languages: {
      en: EN_ARTICLES_URL,
      "zh-TW": ZH_ARTICLES_URL,
      "x-default": EN_ARTICLES_URL,
    },
  },
  openGraph: {
    ...baseOpenGraph,
    url: ZH_ARTICLES_URL,
    locale: "zh_TW",
    alternateLocale: "en_GB",
  },
  twitter: baseTwitter,
};

const DATE_FORMAT = new Intl.DateTimeFormat("zh-TW", {
  day: "numeric",
  month: "numeric",
  year: "numeric",
  timeZone: "UTC",
});

const MONTH_FORMAT = new Intl.DateTimeFormat("zh-TW", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

const toUtc = (date: string) => new Date(`${date}T00:00:00Z`);

const KIND_LABEL: Record<string, string> = {
  concept: "概念",
  entity: "實體",
  essay: "隨筆",
  index: "索引",
};

const META_CLASS =
  "font-mono text-[10.5px] text-foreground-subtle tracking-[0.08em] tabular-nums";

/**
 * Translated descriptions keep the source's inline markdown as literal
 * characters — `code`, *emphasis*, and a fully italicised _sentence_. The
 * index renders plain text, so drop the markers. Underscores are stripped only
 * at the ends, where they wrap the sentence, so snake_case identifiers survive.
 */
const plainDescription = (text: string) =>
  text.replaceAll("`", "").replaceAll("*", "").trim().replace(/^_|_$/gu, "");

interface MonthGroup {
  key: string;
  label: string;
  links: LocalizedArticleLink[];
}

/** Newest-first links bucketed by publication month, keeping their order. */
function groupByMonth(links: LocalizedArticleLink[]): MonthGroup[] {
  const groups: MonthGroup[] = [];
  for (const link of links) {
    const key = link.date.slice(0, 7);
    const last = groups.at(-1);
    if (last?.key === key) {
      last.links.push(link);
    } else {
      groups.push({
        key,
        label: MONTH_FORMAT.format(toUtc(link.date)),
        links: [link],
      });
    }
  }
  return groups;
}

function ArticleRow({
  article,
  ordinal,
}: {
  article: LocalizedArticleLink;
  ordinal: number;
}) {
  const accent = article.domain
    ? DOMAIN_META[article.domain].color
    : kindMetaFor(article.tag).color;
  const kind = KIND_LABEL[(article.tag ?? "").toLowerCase()];

  return (
    <li className="border-border grid grid-cols-[2.25rem_1fr] items-baseline gap-x-3 border-t py-4 first:border-t-0 sm:grid-cols-[2.75rem_1fr]">
      <span
        className="font-display text-[22px] leading-[0.9] font-light tracking-[-0.03em] tabular-nums sm:text-[26px]"
        style={{ color: accent }}
      >
        {String(ordinal).padStart(2, "0")}
      </span>

      <div className="min-w-0">
        <InternalLink
          className="font-display text-foreground hover:text-brand text-[19px] leading-[1.3] font-medium tracking-[-0.012em] no-underline transition-colors"
          href={`/zh-TW/articles/${article.slug}`}
        >
          {article.title}
        </InternalLink>
        {article.description ? (
          <p className="font-body text-muted-foreground mt-1.5 line-clamp-2 text-sm leading-[1.65]">
            {plainDescription(article.description)}
          </p>
        ) : null}
        <p className={`${META_CLASS} mt-2 flex flex-wrap items-center gap-x-2`}>
          {kind ? (
            <span className="inline-flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="inline-block size-1.5 rounded-full"
                style={{ background: accent }}
              />
              {kind}
            </span>
          ) : null}
          {kind ? <span aria-hidden="true">·</span> : null}
          <time dateTime={article.date}>
            {DATE_FORMAT.format(toUtc(article.date))}
          </time>
          {article.readingTime ? (
            <>
              <span aria-hidden="true">·</span>
              <span>約 {article.readingTime} 分鐘</span>
            </>
          ) : null}
        </p>
      </div>
    </li>
  );
}

export default async function ZhArticlesIndex() {
  const links = await getTranslatedArticleLinks();
  const groups = groupByMonth(links);
  const newest = links[0]?.date;
  const headerData: [string, string][] = [
    ["篇數", String(links.length)],
    ["月份", String(groups.length)],
  ];
  if (newest) {
    headerData.push(["最新", DATE_FORMAT.format(toUtc(newest))]);
  }
  headerData.push(["翻譯", "AI 機器翻譯"]);

  return (
    <PlatePage
      headerChildren={
        <p className="font-body text-muted-foreground mt-6 max-w-[680px] text-[clamp(16px,2.2vw,18px)] leading-[1.55]">
          以下文章由 AI 從英文原文翻譯，內容會隨原文更新而重新翻譯。
          <InternalLink
            className="text-foreground hover:text-brand ml-1.5 whitespace-nowrap underline underline-offset-4 transition-colors"
            href="/articles"
          >
            查看英文版 →
          </InternalLink>
        </p>
      }
      headerData={headerData}
      plate="articles"
      title="文章，"
      titleAccent="繁體中文。"
      width="read"
    >
      {groups.map((group) => (
        <section
          aria-labelledby={`month-${group.key}`}
          className="mt-12 first:mt-8"
          key={group.key}
        >
          <h2
            className="border-brand flex items-baseline justify-between border-b-2 pb-2"
            id={`month-${group.key}`}
          >
            <span className="font-display text-foreground text-[22px] font-medium tracking-[-0.01em]">
              {group.label}
            </span>
            <span className={META_CLASS}>{group.links.length} 篇</span>
          </h2>
          <ol className="m-0 list-none p-0">
            {group.links.map((article, i) => (
              <ArticleRow
                article={article}
                key={article.slug}
                ordinal={i + 1}
              />
            ))}
          </ol>
        </section>
      ))}
    </PlatePage>
  );
}
