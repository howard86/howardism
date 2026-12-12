import type { ArticleLocale } from "@howardism/article-contract";
import { resolveDomain } from "@/app/(blog)/articles/domain-meta";
import { KIND_META } from "@/app/(blog)/articles/kind-meta";
import type { TagSectionSlug } from "@/app/(blog)/articles/tag-sections";
import { DomainLabel } from "@/components/howardism/domain-label";
import type { SearchEntry } from "./search-data";
import { buildSnippet, matchesQuery } from "./search-data";

const KNOWN_KINDS = new Set<string>(Object.keys(KIND_META));

/** How many tag chips a row shows before it starts crowding the title. */
const MAX_TAG_CHIPS = 3;

/**
 * The article's own tags, query-matching ones first so a row always shows *why*
 * it is here when the match was a tag rather than words in the summary.
 * `matchesQuery` shares `buildSnippet`'s match test — casing and per-token
 * fallback — without allocating a snippet, and returns true exactly when
 * something in the text matches.
 */
function rankedTags(tags: string[] | undefined, lowerQuery: string) {
  return (tags ?? [])
    .map((tag) => ({ tag, matched: matchesQuery(tag, lowerQuery) }))
    .sort((a, b) => Number(b.matched) - Number(a.matched))
    .slice(0, MAX_TAG_CHIPS);
}

/** A single article result: kind badge + title, summary, domain, tag chips. */
export function ResultRow({
  entry,
  lang = "en",
  lowerQuery,
  showDomain = true,
}: {
  entry: SearchEntry;
  lang?: ArticleLocale;
  /** The palette's current query, trimmed and lowercased once per render. */
  lowerQuery: string;
  /** Off when the list is grouped by domain — the heading already says it. */
  showDomain?: boolean;
}) {
  const domain =
    showDomain && entry.domain ? resolveDomain(entry.domain) : null;
  const kindSlug = entry.tag.toLowerCase();
  const kind = KNOWN_KINDS.has(kindSlug)
    ? KIND_META[kindSlug as TagSectionSlug]
    : null;
  // The index carries no article text, so the summary is what gets highlighted.
  const snippet = buildSnippet(entry.description, lowerQuery);
  const tags = rankedTags(entry.tags, lowerQuery);

  return (
    <div className="flex min-w-0 flex-col gap-1">
      <div className="flex items-center gap-2">
        {kind ? (
          <span
            aria-hidden="true"
            className="inline-flex size-[18px] shrink-0 items-center justify-center rounded font-mono text-[10px] font-medium"
            style={{
              color: kind.color,
              background: "color-mix(in oklab, currentColor 14%, transparent)",
            }}
          >
            {kind.prefix}
          </span>
        ) : null}
        <span
          className="font-display text-foreground truncate text-[15px] font-medium"
          lang={lang}
        >
          {entry.title}
        </span>
      </div>

      <p
        className="text-muted-foreground line-clamp-2 text-[13px] leading-snug"
        lang={lang}
      >
        {snippet ? (
          <>
            {snippet.before}
            <mark className="bg-brand/15 text-foreground rounded-[3px] px-0.5 font-medium">
              {snippet.match}
            </mark>
            {snippet.after}
          </>
        ) : (
          entry.description
        )}
      </p>

      <div className="mt-0.5 flex min-w-0 items-center gap-2 overflow-hidden">
        {domain ? (
          <span className="text-foreground-subtle inline-flex shrink-0 items-center font-mono text-[10px] tracking-[0.12em] uppercase">
            <DomainLabel domain={domain} />
          </span>
        ) : null}
        {tags.map(({ tag, matched }) => (
          <span
            className={`shrink-0 rounded-full px-1.5 py-px font-mono text-[10px] ${
              matched
                ? "bg-brand/15 text-foreground"
                : "bg-muted text-foreground-subtle"
            }`}
            key={tag}
          >
            {tag}
          </span>
        ))}
      </div>
    </div>
  );
}
