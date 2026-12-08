import type { Metadata } from "next";

import { InternalLink } from "@/components/internal-link";
import { env } from "@/config/env";
import { formatDateShort } from "@/utils/time";

import { PlatePage } from "../../_shell/plate-page";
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

export default async function ZhArticlesIndex() {
  const links = await getTranslatedArticleLinks();
  return (
    <PlatePage
      headerChildren={
        <p className="font-body text-muted-foreground mt-6 max-w-[680px] text-[clamp(16px,2.2vw,18px)] leading-[1.55]">
          以下文章由 AI 從英文原文翻譯，內容會隨原文更新而重新翻譯。
          <InternalLink
            className="text-foreground hover:text-brand ml-1.5 underline underline-offset-4 transition-colors"
            href="/articles"
          >
            查看英文版 →
          </InternalLink>
        </p>
      }
      headerData={[
        ["Pieces", String(links.length)],
        ["Locale", "zh-TW"],
        ["Format", "Machine-translated"],
      ]}
      plate="articles"
      title="文章，"
      titleAccent="繁體中文。"
      width="read"
    >
      <ol className="m-0 mt-8 list-none p-0">
        {links.map((article, i) => (
          <li
            className="grid grid-cols-[auto_1fr] items-baseline gap-x-4 py-4"
            key={article.slug}
            style={{
              borderTop:
                i === 0 ? "2px solid var(--brand)" : "1px solid var(--border)",
            }}
          >
            <span
              className="font-display text-[24px] leading-[0.9] font-light tracking-[-0.03em] sm:text-[28px]"
              style={{ color: "var(--brand)" }}
            >
              {String(i + 1).padStart(2, "0")}
            </span>

            <div className="min-w-0">
              <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
                <InternalLink
                  className="font-display text-foreground hover:text-brand text-[19px] leading-[1.2] font-medium tracking-[-0.012em] no-underline transition-colors"
                  href={`/zh-TW/articles/${article.slug}`}
                >
                  {article.title}
                </InternalLink>
                <span className="text-foreground-subtle shrink-0 font-mono text-[10.5px] tracking-[0.12em] uppercase tabular-nums">
                  <time dateTime={article.date}>
                    {formatDateShort(article.date)}
                  </time>
                </span>
              </div>
              {article.description ? (
                <p className="font-body text-muted-foreground mt-1.5 text-sm leading-[1.6]">
                  {article.description}
                </p>
              ) : null}
            </div>
          </li>
        ))}
      </ol>
    </PlatePage>
  );
}
