import { formatDateShort } from "@/utils/time";

import type { WikiSource } from "./articles/service";

/** A source processed in a recent release (see `recentSources`). */
export interface RecentDeskEntry {
  no: number;
  source: Pick<WikiSource, "author" | "kind" | "published" | "title" | "url">;
  touched: number;
}

interface DeskProps {
  /** Replaces the top-cited list with recently processed sources. */
  recent?: RecentDeskEntry[];
  /** Release count the `recent` list spans, for the blurb. */
  recentSpan?: number;
  sources: WikiSource[];
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/u;

/** How many sources the homepage shows. The rest are counted, not listed. */
const DESK_LIMIT = 24;
const INITIAL_SOURCES = 6;

function formatWhen(published: string | undefined): string | null {
  if (!published) {
    return null;
  }
  return ISO_DATE_RE.test(published) ? formatDateShort(published) : published;
}

/**
 * Split an author credit on commas at paren depth 0, so a parenthesised aside
 * ("Lenny's Podcast (Lenny Rachitsky, with guest Cat Wu)") stays one name.
 */
function splitAuthors(author: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < author.length; i += 1) {
    const char = author[i];
    if (char === "(") {
      depth += 1;
    } else if (char === ")") {
      depth = Math.max(0, depth - 1);
    } else if (char === "," && depth === 0) {
      parts.push(author.slice(start, i).trim());
      start = i + 1;
    }
  }
  parts.push(author.slice(start).trim());
  return parts.filter(Boolean);
}

/**
 * Papers here run to 20+ credited authors (544 chars at the extreme), which
 * blows a row out to a dozen lines. Keep both names for a pair, `et al.` beyond.
 */
export function formatAuthors(author: string): string {
  const names = splitAuthors(author);
  if (names.length <= 1) {
    return author;
  }
  return names.length === 2
    ? `${names[0]} & ${names[1]}`
    : `${names[0]} et al.`;
}

/**
 * "The Desk" — the raw sources behind the wiki, ordered by how often they're
 * cited. Backed by the importer's `wiki-sources.json`.
 */
export function Desk({ sources, recent, recentSpan = 3 }: DeskProps) {
  if (sources.length === 0 || recent?.length === 0) {
    return null;
  }

  const shown = sources.slice(0, DESK_LIMIT);
  const items = recent?.length
    ? recent.map(({ source, no, touched }) => ({
        source,
        line: ` · Issue ${no} · ${touched} ${touched === 1 ? "note" : "notes"}`,
      }))
    : shown.map((source) => ({
        source,
        line:
          source.citedBy.length > 0
            ? ` · ${source.citedBy.length} ${source.citedBy.length === 1 ? "reference" : "references"}`
            : "",
      }));

  const entries = items.map(({ source, line }) => (
    <li className="border-border min-w-0 border-t py-4" key={source.title}>
      <div className="text-foreground-subtle font-interface text-xs font-medium">
        {source.kind}
        {source.published ? ` · ${formatWhen(source.published)}` : ""}
        {line}
      </div>
      <div className="font-display text-foreground mt-1.5 text-lg leading-snug font-medium tracking-tight wrap-anywhere">
        {source.url ? (
          <a
            className="hover:text-brand no-underline transition-colors hover:underline hover:underline-offset-4"
            href={source.url}
            rel="noopener noreferrer"
            target="_blank"
          >
            {source.title}
          </a>
        ) : (
          source.title
        )}
      </div>
      {source.author ? (
        <div className="font-body text-muted-foreground mt-1 text-base leading-normal italic">
          {formatAuthors(source.author)}
        </div>
      ) : null}
    </li>
  ));

  return (
    <section className="px-gutter py-9">
      <h2 className="font-display text-foreground text-[clamp(1.625rem,3vw,2.375rem)] leading-tight font-medium tracking-[-0.035em]">
        Sources
      </h2>
      <p className="font-body text-muted-foreground mt-2 mb-6 max-w-[60ch] text-lg leading-normal">
        {recent?.length
          ? `Research from the last ${recentSpan} issues, newest first.`
          : "The papers, articles, and talks cited most often in these notes."}
      </p>
      <ul className="m-0 grid list-none gap-x-9 p-0 sm:grid-cols-2 lg:grid-cols-3">
        {entries.slice(0, INITIAL_SOURCES)}
      </ul>
      {entries.length > INITIAL_SOURCES && (
        <details className="group border-border border-t">
          <summary className="font-interface text-brand hover:text-foreground flex min-h-12 cursor-pointer list-none items-center gap-2 text-sm font-semibold [&::-webkit-details-marker]:hidden">
            <span className="group-open:hidden">
              Show {entries.length - INITIAL_SOURCES} more{" "}
              {entries.length - INITIAL_SOURCES === 1 ? "source" : "sources"}
            </span>
            <span className="hidden group-open:inline">Show fewer sources</span>
            <span aria-hidden="true" className="text-xl group-open:rotate-45">
              +
            </span>
          </summary>
          <ul className="m-0 grid list-none gap-x-9 p-0 sm:grid-cols-2 lg:grid-cols-3">
            {entries.slice(INITIAL_SOURCES)}
          </ul>
        </details>
      )}
    </section>
  );
}
