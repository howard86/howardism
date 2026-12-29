import { cn } from "@howardism/ui/lib/utils";

import { DomainLabel } from "@/components/howardism/domain-label";
import { SubjectChipList } from "@/components/howardism/subject-chip-list";
import { InternalLink } from "@/components/internal-link";
import { PREVIEW_DESCRIPTION_MAX } from "@/components/internal-link-shared";
import { SaveButton } from "@/components/save-button";
import { truncate } from "@/utils/text";
import { formatDateShort } from "@/utils/time";

import type { ArticleEntity } from "./service";

const NO_NAVIGABLE: ReadonlySet<string> = new Set();

/** The listing and search results need only these public-facing fields. */
export interface IndexArticle {
  meta: Pick<
    ArticleEntity["meta"],
    "date" | "description" | "domain" | "readingTime" | "tag" | "tags" | "title"
  >;
  slug: string;
}

interface IndexRowProps {
  /** Numeral tint (domain or kind color). */
  accent: string;
  article: IndexArticle;
  density?: "comfortable" | "compact";
  /** First row in its list — gets the accent top rule instead of a hairline. */
  first?: boolean;
  /** Show a "New" badge after the title (first published in the latest release). */
  isNew?: boolean;
  /** Subject tags with their own page — decides which chips link. */
  navigable?: ReadonlySet<string>;
  /** 1-based position within its list — rendered as the numeral marker. */
  ordinal: number;
  /** Kind letter before the ordinal (C / E / S / I); omit for a bare numeral. */
  prefix?: string;
  /** Date of the latest body revision; the date cell prefers it to `meta.date`. */
  revisedDate?: string;
  /** Show subject chips under the title. */
  showChips?: boolean;
  /** Show the domain label column (hide on single-domain pages). */
  showDomain?: boolean;
  /** Show the trailing save button. */
  showSave?: boolean;
}

const META_CLASS =
  "index-meta font-interface text-xs font-medium tracking-normal normal-case";

/**
 * The single article-list row, used by every index on the blog. Five facts,
 * left to right: numeral marker · title (+ subject chips) · domain · date ·
 * reading · save. Columns toggle by prop so one component renders the home
 * plates, the kind plates, and the domain/tag listings. Below `sm` the date
 * drops under the title, which would otherwise wrap in a ~100px column.
 */
export function IndexRow({
  article,
  ordinal,
  accent,
  prefix,
  navigable = NO_NAVIGABLE,
  showDomain = true,
  showChips = true,
  showSave = true,
  density = "comfortable",
  first = false,
  isNew = false,
  revisedDate,
}: IndexRowProps) {
  const { meta, slug } = article;
  const compact = density === "compact";
  const tags = meta.tags ?? [];
  const shownDate = revisedDate ?? meta.date;

  return (
    <li
      className={cn(
        "grid grid-cols-[auto_minmax(0,1fr)_auto] items-baseline gap-x-3 sm:gap-x-4",
        compact ? "py-2.5" : "py-3.5"
      )}
      style={{
        borderTop: first ? `2px solid ${accent}` : "1px solid var(--border)",
      }}
    >
      <span
        className={cn(
          "font-display leading-none font-normal tracking-[-0.03em]",
          compact ? "text-xl" : "text-2xl"
        )}
        style={{
          color: `color-mix(in oklab, ${accent} 80%, var(--foreground))`,
        }}
      >
        {prefix}
        {String(ordinal).padStart(2, "0")}
      </span>

      <div className="min-w-0">
        <InternalLink
          className={cn(
            "index-title font-display wrap-anywhere",
            compact ? "text-base leading-snug" : "text-xl leading-snug"
          )}
          href={`/articles/${slug}`}
          previewMeta={{
            tag: meta.tag,
            title: meta.title,
            description: truncate(meta.description, PREVIEW_DESCRIPTION_MAX),
          }}
        >
          {meta.title}
        </InternalLink>
        {isNew ? (
          <span className="bg-brand-soft text-foreground font-interface ml-2 rounded-[2px] px-1.5 py-px align-middle text-xs font-semibold">
            New
          </span>
        ) : null}
        {showChips && tags.length > 0 && (
          <div className="mt-1.5">
            <SubjectChipList limit={3} navigable={navigable} tags={tags} />
          </div>
        )}
      </div>

      <div className="contents items-baseline gap-x-4 sm:flex">
        {showDomain && meta.domain ? (
          <span className={cn(META_CLASS, "hidden sm:inline")}>
            <DomainLabel domain={meta.domain} />
          </span>
        ) : null}
        <span
          className={cn(
            META_CLASS,
            "col-start-2 row-start-2 mt-1.5 tabular-nums max-sm:whitespace-normal sm:mt-0"
          )}
        >
          <time dateTime={shownDate}>{formatDateShort(shownDate)}</time> ·{" "}
          {meta.readingTime}′
        </span>
        {showSave ? (
          <span className="col-start-3 row-start-1 -translate-y-0.5">
            <SaveButton slug={slug} />
          </span>
        ) : null}
      </div>
    </li>
  );
}
