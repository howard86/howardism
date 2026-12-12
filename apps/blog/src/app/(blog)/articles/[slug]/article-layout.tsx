import { articleVisibility } from "@howardism/article-contract";
import { Card } from "@howardism/ui/components/card";
import { cn } from "@howardism/ui/lib/utils";
import type { StaticImageData } from "next/image";
import { getImageProps } from "next/image";
import type { CSSProperties, ReactNode } from "react";
import { preload } from "react-dom";

import { DiscPageHeader } from "@/components/howardism/disc-page-header";
import { DomainLabel } from "@/components/howardism/domain-label";
import { SubjectChipList } from "@/components/howardism/subject-chip-list";
import { InternalLink } from "@/components/internal-link";
import { SaveOfflineButton } from "@/components/offline-actions";
import type { PassageSource } from "@/components/passage-sources";
import { ReaderGrid } from "@/components/reader-grid";
import { SaveButton } from "@/components/save-button";
import { env } from "@/config/env";
import { formatDate } from "@/utils/time";
import { PlateContent } from "../../_shell/plate-page";
import { plainDescription } from "../../[locale]/articles/plain-description";
import { PLATE_META } from "../../plate-meta";
import { DOMAIN_META } from "../domain-meta";
import { kindHasDropCap } from "../kind-meta";
import type {
  ArticleHeading,
  ArticleMeta,
  Locale,
  SiblingNav,
} from "../service";
import { ArticleRail } from "./article-rail";
import { BacklinksDisclosure } from "./backlinks-disclosure";
import { CitationTools } from "./citation-tools";
import { ResumeReading } from "./resume-reading";
import { TapScrollZones } from "./tap-scroll-zones";

interface ArticleLayoutProps {
  children?: ReactNode;
  headings?: ArticleHeading[];
  heroImage?: StaticImageData;
  /** Downscaled twins of `heroImage`, offered in its `srcset`. */
  heroVariants?: StaticImageData[];
  /** Whether the zh-TW translation is out of date relative to the EN source. */
  isStale?: boolean;
  /** Which language this rendering is; drives the machine-translation badge. */
  locale?: Locale;
  meta: ArticleMeta;
  /** Subject tags with their own page — used to decide which chips link. */
  navigable?: ReadonlySet<string>;
  references?: PassageSource[];
  siblings?: SiblingNav;
  slug: string;
  /** Href of the same article in the other language, when one exists. */
  translationHref?: string;
}

const NO_NAVIGABLE_TAGS: ReadonlySet<string> = new Set();
const ARTICLE_ROUTE: Record<Locale, string> = {
  en: "/articles",
  "zh-TW": "/zh-TW/articles",
};

const NAV_KICKER_CLASS =
  "font-mono text-[10.5px] text-[var(--article-accent)] uppercase tracking-[0.22em]";
const NAV_TITLE_CLASS =
  "font-display text-[15px] text-foreground leading-[1.25] transition-colors group-hover:text-[var(--article-accent)]";

/** One end of the previous/next pair; renders nothing without a target. */
function NavLink({
  align,
  href,
  kicker,
  title,
}: {
  align: "left" | "right";
  href: string | undefined;
  kicker: ReactNode;
  title: string | undefined;
}) {
  if (!href) {
    return null;
  }
  return (
    <InternalLink
      className={cn(
        "group inline-flex flex-col gap-1 no-underline",
        align === "right" && "items-end"
      )}
      href={href}
    >
      <span className={NAV_KICKER_CLASS}>{kicker}</span>
      {title ? <span className={NAV_TITLE_CLASS}>{title}</span> : null}
    </InternalLink>
  );
}

/** Previous/next article pair. Absent when the article has neither neighbour. */
function ArticleNav({ siblings }: { siblings?: SiblingNav }) {
  const { previousSlug, previousTitle, nextSlug, nextTitle } = siblings ?? {};
  if (!(previousSlug ?? nextSlug)) {
    return null;
  }
  return (
    <nav aria-label="Article navigation" className="flex justify-between gap-6">
      <div className="min-w-0">
        <NavLink
          align="left"
          href={previousSlug && `/articles/${previousSlug}`}
          kicker={
            <>
              <span aria-hidden="true">← </span>Previous
            </>
          }
          title={previousTitle}
        />
      </div>
      <div className="min-w-0 text-right">
        <NavLink
          align="right"
          href={nextSlug && `/articles/${nextSlug}`}
          kicker={
            <>
              Next<span aria-hidden="true"> →</span>
            </>
          }
          title={nextTitle}
        />
      </div>
    </nav>
  );
}

const NO_HERO_VARIANTS: StaticImageData[] = [];
// Measured rendered width: `100vw - ~48px` below the 760px breakpoint, then at
// most 644px. Overstating it makes 3x phones skip the 1200px variant.
const HERO_SIZES = "(min-width: 760px) 644px, calc(100vw - 48px)";

/**
 * The hero, served as-is (`unoptimized`): static exports have no image
 * optimizer, so the responsive sizes are the pre-encoded `variants` instead,
 * listed in a hand-built `srcset`. next/image drops any `srcSet` prop when
 * unoptimized, hence `getImageProps` plus a plain `<img>`.
 */
function HeroImage({
  alt,
  image,
  variants,
}: {
  alt: string;
  image: StaticImageData;
  variants: StaticImageData[];
}) {
  const { props } = getImageProps({
    alt,
    className: "mb-10 h-auto w-full rounded-md",
    // Lighthouse's LCP `priorityHinted` check reads fetchpriority on the
    // element itself, which `priority` alone does not set.
    fetchPriority: "high",
    placeholder: "blur",
    priority: true,
    src: image,
    unoptimized: true,
  });
  const srcSet =
    variants.length > 0
      ? [...variants, image].map((v) => `${v.src} ${v.width}w`).join(", ")
      : undefined;
  const sizes = srcSet ? HERO_SIZES : undefined;
  // getImageProps renders nothing, so the LCP preload `priority` would emit
  // is declared here — with the srcset, or the browser fetches both sizes.
  preload(props.src, {
    as: "image",
    fetchPriority: "high",
    imageSizes: sizes,
    imageSrcSet: srcSet,
  });
  return (
    // biome-ignore lint/performance/noImgElement: next/image cannot carry a custom srcset on an unoptimized image; getImageProps keeps its sizing and blur.
    <img
      {...props}
      alt={alt}
      height={props.height}
      sizes={sizes}
      srcSet={srcSet}
      width={props.width}
    />
  );
}

/** Translation badges and language switch shown at the end of the eyebrow. */
function EyebrowEnd({
  isStale,
  locale,
  translationHref,
}: {
  isStale: boolean;
  locale: Locale;
  translationHref?: string;
}) {
  return (
    <>
      {locale === "zh-TW" && (
        <span className="border-border text-foreground-subtle rounded-sm border px-1.5 py-0.5 font-mono text-[9.5px] tracking-[0.18em] uppercase">
          <span className="whitespace-nowrap">
            機器翻譯 · machine-translated
          </span>
        </span>
      )}
      {translationHref && locale === "en" && (
        <InternalLink
          className="text-foreground-subtle hover:text-brand font-mono text-[10.5px] tracking-[0.08em] transition-colors"
          href={translationHref}
          hrefLang="zh-TW"
          lang="zh-TW"
        >
          繁體中文 →
        </InternalLink>
      )}
      {translationHref && locale === "zh-TW" && (
        <InternalLink
          className="text-foreground-subtle hover:text-brand font-mono text-[10.5px] tracking-[0.08em] transition-colors"
          href={translationHref}
          hrefLang="en"
          lang="en"
        >
          English →
        </InternalLink>
      )}
      {locale === "zh-TW" && isStale && (
        <span className="rounded-sm border border-amber-400/50 px-1.5 py-0.5 font-mono text-[9.5px] tracking-[0.18em] text-amber-600 uppercase dark:text-amber-400">
          <span className="whitespace-nowrap">
            過時翻譯 · stale translation
          </span>
        </span>
      )}
      <span className="whitespace-nowrap">HOWARDISM</span>
    </>
  );
}

/** Only live, public articles are offered for offline saving. */
function canSaveOffline(meta: ArticleMeta): boolean {
  return !meta.archived && articleVisibility(meta) === "public";
}

export function ArticleLayout({
  children,
  headings = [],
  heroImage,
  heroVariants = NO_HERO_VARIANTS,
  isStale = false,
  locale = "en",
  meta,
  navigable = NO_NAVIGABLE_TAGS,
  references,
  siblings,
  slug,
  translationHref,
}: ArticleLayoutProps) {
  const citationUrl = new URL(
    `${ARTICLE_ROUTE[locale]}/${slug}`,
    env.NEXT_PUBLIC_DOMAIN_NAME
  ).href;
  const accent = meta.domain ? DOMAIN_META[meta.domain].color : "var(--brand)";
  const domainRow: [string, ReactNode] | null = meta.domain
    ? ["Domain", <DomainLabel domain={meta.domain} key="domain" />]
    : null;
  const tagsRow: [string, ReactNode] | null =
    meta.tags && meta.tags.length > 0
      ? [
          "Tags",
          <SubjectChipList key="tags" navigable={navigable} tags={meta.tags} />,
        ]
      : null;
  const metaRows: [string, ReactNode][] = [
    [
      "Published",
      <time dateTime={meta.date} key="published">
        {formatDate(meta.date)}
      </time>,
    ],
    ["Filed", meta.tag],
    ...(domainRow ? [domainRow] : []),
    ...(tagsRow ? [tagsRow] : []),
    ["Reading", `${meta.readingTime} min`],
    ["Source", "AI-synthesised"],
  ];

  const articleHeader = (
    <DiscPageHeader
      accent={accent}
      eyebrowEnd={
        <EyebrowEnd
          isStale={isStale}
          locale={locale}
          translationHref={translationHref}
        />
      }
      eyebrowStart={
        <>
          <span className="whitespace-nowrap">{PLATE_META.domains.label}</span>
          {meta.domain ? (
            <>
              <span aria-hidden="true" className="mx-1.5">
                ·
              </span>
              <span className="whitespace-nowrap">
                <DomainLabel domain={meta.domain} />
              </span>
            </>
          ) : null}
        </>
      }
      title={meta.title}
      variant="compact"
    >
      <div
        className="flex flex-wrap items-start gap-x-4 gap-y-2"
        data-reader-utility=""
      >
        <SaveButton showLabel slug={slug} />
        {canSaveOffline(meta) && <SaveOfflineButton slug={slug} />}
        <CitationTools
          date={meta.date}
          key={citationUrl}
          locale={locale}
          slug={slug}
          title={meta.title}
          url={citationUrl}
        />
      </div>
    </DiscPageHeader>
  );

  const description = plainDescription(meta.description);
  const lede = (
    <div className="font-body text-muted-foreground my-6 border-l-2 border-[var(--article-accent)] pl-4 leading-[var(--leading)] text-[length:var(--reading-size)]">
      {description.length > (locale === "zh-TW" ? 140 : 280) ? (
        <details className="group">
          <summary className="cursor-pointer list-none [&::-webkit-details-marker]:hidden">
            <span className="line-clamp-5 group-open:line-clamp-none print:line-clamp-none">
              {description}
            </span>
            <span className="text-foreground mt-2 block font-mono text-xs group-open:hidden print:hidden">
              {locale === "zh-TW" ? "展開摘要 ↓" : "Show full introduction ↓"}
            </span>
            <span className="text-foreground mt-2 hidden font-mono text-xs group-open:block print:hidden">
              {locale === "zh-TW" ? "收合摘要 ↑" : "Collapse introduction ↑"}
            </span>
          </summary>
        </details>
      ) : (
        <p>{description}</p>
      )}
    </div>
  );

  const hero = heroImage ? (
    <HeroImage alt={meta.imageAlt} image={heroImage} variants={heroVariants} />
  ) : null;

  const body = (
    <div
      className={cn(
        "prose max-w-none",
        kindHasDropCap(meta.tag) && "prose-drop-cap"
      )}
      data-article-body
    >
      {children}
    </div>
  );

  const endRule = (
    <div className="my-10 flex items-center gap-3">
      <div className="bg-border h-px flex-1" />
      <span className="font-mono text-xs text-[var(--article-accent)]">
        § end
      </span>
      <div className="bg-border h-px flex-1" />
    </div>
  );

  const aboutCard = (
    <Card className="px-6 py-5">
      <div className="text-foreground-subtle mb-2 font-mono text-[10.5px] font-medium tracking-[0.22em] uppercase">
        About this piece
      </div>
      <p className="font-body text-muted-foreground m-0 text-xs">
        Articles in this journal are synthesised by AI agents from a curated
        wiki and are refreshed automatically as new concepts arrive. Topics,
        framing, and editorial direction are curated by Howardism.
      </p>
    </Card>
  );

  const articleTail = (
    <div data-reader-utility="">
      <div className="reader-connections">
        <BacklinksDisclosure preview={false} slug={slug} />
      </div>

      <ArticleNav siblings={siblings} />
    </div>
  );

  const articleHead = (
    <>
      {articleHeader}
      {lede}

      <details className="mb-8">
        <summary className="border-border bg-card text-foreground-subtle hover:bg-accent cursor-pointer rounded-md border px-4 py-3 font-mono text-[11px] tracking-[0.1em] uppercase transition-colors">
          Article metadata
        </summary>
        <div className="mt-4 space-y-4">
          <Card className="px-6 py-5">
            <div className="text-foreground-subtle mb-2 font-mono text-[10.5px] font-medium tracking-[0.22em] uppercase">
              Publication details
            </div>
            <div className="space-y-2">
              {metaRows.map(([label, value]) => (
                <div className="flex items-baseline gap-2 text-xs" key={label}>
                  <span className="text-foreground-subtle font-medium">
                    {label}:
                  </span>
                  <span className="text-muted-foreground">{value}</span>
                </div>
              ))}
            </div>
          </Card>
          {aboutCard}
        </div>
      </details>

      {hero}
    </>
  );

  return (
    <PlateContent
      header="none"
      plate="domains"
      style={{ "--article-accent": accent } as CSSProperties}
      width="wide"
    >
      <TapScrollZones />
      <ResumeReading headings={headings} slug={slug} />
      <ReaderGrid className="article-print" translationHref={translationHref}>
        <div className="reader-main">
          {articleHead}

          <article>
            {body}
            {endRule}
            {articleTail}
          </article>
        </div>

        <ArticleRail
          chinese={locale === "zh-TW"}
          headings={headings}
          references={references}
          slug={slug}
        />
      </ReaderGrid>
    </PlateContent>
  );
}
