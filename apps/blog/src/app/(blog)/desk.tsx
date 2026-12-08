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
  if (sources.length === 0) {
    return null;
  }

  const kinds = sources.reduce<Record<string, number>>((acc, s) => {
    acc[s.kind] = (acc[s.kind] ?? 0) + 1;
    return acc;
  }, {});

  const shown = sources.slice(0, DESK_LIMIT);
  const items = recent
    ? recent.map(({ source, no, touched }) => ({
        source,
        line: ` · Issue ${no} · ${touched} ${touched === 1 ? "note" : "notes"}`,
      }))
    : shown.map((source) => ({
        source,
        line:
          source.citedBy.length > 0 ? ` · ${source.citedBy.length} refs` : "",
      }));

  return (
    <section className="border-border px-gutter border-b py-10">
      <div className="grid grid-cols-1 gap-x-11 gap-y-8 lg:grid-cols-[180px_1fr]">
        <div>
          <div className="text-brand font-mono text-[10.5px] font-medium tracking-[0.22em] uppercase">
            Plate · ∞
          </div>
          <h2 className="font-display text-foreground mt-2 text-[clamp(30px,4vw,40px)] leading-[1.04] font-normal tracking-[-0.022em]">
            The <em className="text-brand italic">desk.</em>
          </h2>
          <p className="font-body text-muted-foreground mt-1.5 max-w-[200px] text-[15px] leading-[1.5]">
            {recent
              ? `Sources processed in the last ${recentSpan} releases, newest first.`
              : "The sources behind the wiki, ranked by how often they're cited."}
          </p>
          <dl className="text-foreground-subtle mt-4 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 font-mono text-[10.5px] tracking-[0.14em] uppercase">
            {Object.entries(kinds).map(([kind, n]) => (
              <div className="contents" key={kind}>
                <dt>{kind}</dt>
                <dd className="text-muted-foreground m-0">{n}</dd>
              </div>
            ))}
            {!recent && sources.length > shown.length && (
              <div className="contents">
                <dt>Shown</dt>
                <dd className="text-muted-foreground m-0">
                  {shown.length} / {sources.length}
                </dd>
              </div>
            )}
          </dl>
        </div>

        <ul className="m-0 grid list-none grid-cols-1 gap-x-6 gap-y-0 p-0 sm:grid-cols-2 lg:grid-cols-3">
          {items.map(({ source, line }) => {
            const when = formatWhen(source.published);
            return (
              <li
                className="border-border border-b border-dashed py-3"
                key={source.title}
              >
                <div className="text-foreground-subtle font-mono text-[9.5px] tracking-[0.16em] uppercase">
                  {source.kind}
                  {when ? ` · ${when}` : ""}
                  {line}
                </div>
                <div className="font-display text-foreground mt-1 text-[15px] leading-[1.25] font-medium">
                  {source.url ? (
                    <a
                      className="hover:text-brand no-underline transition-colors"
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
                  <div className="font-body text-foreground-subtle mt-0.5 text-[12.5px] italic">
                    {formatAuthors(source.author)}
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
