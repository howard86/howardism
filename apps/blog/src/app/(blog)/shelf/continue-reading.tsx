"use client";

import type { CSSProperties } from "react";
import { useMemo, useSyncExternalStore } from "react";

import { InternalLink } from "@/components/internal-link";
import {
  getHistory,
  getResumePosition,
  getServerReadingSnapshot,
  subscribeReadingStore,
} from "@/lib/reading-store";
import { useShelfManifest } from "@/lib/shelf-manifest";
import type { LinkedShelfRow } from "@/lib/shelf-rows";
import { buildShelfRows } from "@/lib/shelf-rows";
import { isResumable } from "@/lib/shelf-view";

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
          className="font-mono text-xs tracking-[0.08em] uppercase"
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
        <span className="text-foreground-subtle mt-2 flex justify-between font-mono text-xs tracking-[0.04em] uppercase">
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
 * reads, resolved from the browser-local history. Renders nothing
 * server-side, while loading, or when everything on the shelf is finished.
 * The homepage links straight to the last section when available. The article
 * manifest is fetched only once there's history to resolve against it.
 */
export function ContinueReading({ compact = false }: { compact?: boolean }) {
  const history = useSyncExternalStore(
    subscribeReadingStore,
    getHistory,
    getServerReadingSnapshot
  );
  const manifest = useShelfManifest((history?.length ?? 0) > 0);

  const rows = useMemo(() => {
    if (!history?.length || manifest.status !== "ready") {
      return null;
    }
    return buildShelfRows(history, manifest.entries)
      .filter(
        (row): row is LinkedShelfRow =>
          row.kind === "resolved" && isResumable(row.pct)
      )
      .slice(0, MAX_CARDS);
  }, [history, manifest]);

  if (!rows || rows.length === 0) {
    return null;
  }

  if (compact) {
    const [latest] = rows;
    const saved = getResumePosition(latest.slug);
    const href = latest.href + (saved?.hash ?? "");
    return (
      <div className="px-gutter">
        {/* A document navigation lets WebKit restore the fragment on reload. */}
        <a
          className="border-border text-foreground hover:text-brand flex min-h-14 flex-wrap items-baseline gap-x-4 gap-y-1 border-b py-4 no-underline transition-colors"
          href={href}
        >
          <span className="font-interface text-brand text-sm font-semibold">
            Continue reading
          </span>
          <span className="font-display min-w-0 basis-full truncate text-lg sm:flex-1">
            {latest.title}
          </span>
          <span className="text-muted-foreground font-mono text-xs">
            {Math.round(latest.pct * 100)}% read →
          </span>
        </a>
      </div>
    );
  }

  return (
    <section aria-label="Continue reading" className="mt-6">
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-4">
        <h2 className="text-foreground-subtle font-mono text-xs tracking-[0.08em] uppercase">
          Continue reading
        </h2>
        <span className="text-foreground-subtle font-mono text-xs tracking-[0.08em] uppercase">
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
