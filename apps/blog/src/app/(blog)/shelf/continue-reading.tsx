"use client";

import type { CSSProperties } from "react";
import { useEffect, useMemo, useState } from "react";

import { InternalLink } from "@/components/internal-link";
import type { ReadingEntry } from "@/lib/reading-store";
import { getHistory } from "@/lib/reading-store";
import { useShelfManifest } from "@/lib/shelf-manifest";
import type { LinkedShelfRow } from "@/lib/shelf-rows";
import { buildShelfRows } from "@/lib/shelf-rows";
import { isInProgress } from "@/lib/shelf-view";

import { DOMAIN_META } from "../articles/domain-meta";

/** Most in-progress reads worth a card before the rail gets noisy. */
const MAX_CARDS = 5;

function ResumeCard({ row }: { row: LinkedShelfRow }) {
  const accent = row.domain ? DOMAIN_META[row.domain].color : "var(--brand)";
  const pct = Math.round(row.pct * 100);
  const minutesLeft = Math.max(1, Math.round(row.readingTime * (1 - row.pct)));

  return (
    <li className="min-w-0 snap-start">
      <InternalLink
        className="group border-border bg-card hover:bg-secondary flex h-full flex-col rounded-[10px] border border-t-2 p-[18px] pt-4 no-underline transition-colors"
        href={row.href}
        style={{ "--dc": accent, borderTopColor: accent } as CSSProperties}
      >
        <span
          className="font-mono text-[9.5px] tracking-[0.16em] uppercase"
          style={{ color: accent }}
        >
          {row.label}
        </span>
        <span className="font-display text-foreground mt-2.5 line-clamp-2 text-[19px] leading-[1.22] font-medium tracking-[-0.012em] transition-colors group-hover:text-[var(--dc)]">
          {row.title}
        </span>
        <span
          aria-hidden="true"
          className="bg-border mt-auto block h-[3px] overflow-hidden rounded-full pt-0"
        >
          <span
            className="block h-full rounded-full"
            style={{ background: accent, width: `${pct}%` }}
          />
        </span>
        <span className="text-foreground-subtle mt-2 flex justify-between font-mono text-[10px] tracking-[0.08em] uppercase">
          <span>
            resume at{" "}
            <b className="font-semibold" style={{ color: accent }}>
              {pct}%
            </b>
          </span>
          <span>{minutesLeft} min left</span>
        </span>
      </InternalLink>
    </li>
  );
}

/**
 * "Continue reading" — a horizontal snap-scroll rail of the newest in-progress
 * reads, resolved from the browser-local history on mount. Renders nothing
 * server-side, while loading, or when everything on the shelf is finished.
 * Opening a card resumes via the article's own resume chip. The article
 * manifest is fetched only once there's history to resolve against it.
 */
export function ContinueReading() {
  const [history, setHistory] = useState<ReadingEntry[] | null>(null);

  useEffect(() => {
    setHistory(getHistory());
  }, []);

  const manifest = useShelfManifest((history?.length ?? 0) > 0);

  const rows = useMemo(() => {
    if (!history || history.length === 0 || !manifest) {
      return null;
    }
    return buildShelfRows(history, manifest)
      .filter(
        (row): row is LinkedShelfRow =>
          row.kind === "resolved" && isInProgress(row.pct)
      )
      .slice(0, MAX_CARDS);
  }, [history, manifest]);

  if (!rows || rows.length === 0) {
    return null;
  }

  return (
    <section aria-label="Continue reading" className="mt-6">
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-4">
        <h2 className="text-foreground-subtle font-mono text-[11px] tracking-[0.18em] uppercase">
          Continue reading
        </h2>
        <span className="text-foreground-subtle font-mono text-[10.5px] tracking-[0.14em] uppercase">
          {rows.length} in progress
        </span>
      </div>
      <ul className="m-0 grid snap-x snap-mandatory list-none auto-cols-[minmax(258px,1fr)] grid-flow-col gap-4 overflow-x-auto p-0 pb-2">
        {rows.map((row) => (
          <ResumeCard key={row.slug} row={row} />
        ))}
      </ul>
    </section>
  );
}
