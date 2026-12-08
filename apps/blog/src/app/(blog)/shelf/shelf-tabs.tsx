"use client";

import type { WikiDomain } from "@howardism/article-contract";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@howardism/ui/components/tabs";
import { cn } from "@howardism/ui/lib/utils";
import { useRouter } from "next/navigation";
import type { CSSProperties, Dispatch, ReactNode, SetStateAction } from "react";
import { useCallback, useEffect, useMemo, useState } from "react";

import { InternalLink } from "@/components/internal-link";

import { SaveButton } from "@/components/save-button";
import { buildCompareHref, MAX_COMPARE } from "@/lib/compare-ids";
import type { ReadingEntry, SavedEntry } from "@/lib/reading-store";
import { getHistory, getSaved, removeFromHistory } from "@/lib/reading-store";
import { useShelfManifest } from "@/lib/shelf-manifest";
import type { ShelfManifestEntry, ShelfRow } from "@/lib/shelf-rows";
import { buildShelfRows } from "@/lib/shelf-rows";
import type { ShelfRead, ShelfSort } from "@/lib/shelf-view";
import {
  BUCKET_LABELS,
  bucketOf,
  SHELF_SORT_COMPARATORS,
} from "@/lib/shelf-view";

import { formatRelativeTime } from "@/utils/time";

import { DOMAIN_META } from "../articles/domain-meta";
import { READING_DATA_CLEARED_EVENT } from "./clear-reading-data";
import type { ListSelection } from "./shelf-article-row";
import {
  ArchivedBadge,
  ShelfArticleRow,
  toRowSelection,
} from "./shelf-article-row";

/** Minimum selection that makes a comparison meaningful. */
const MIN_COMPARE = 2;

const META_CLASS =
  "font-mono text-[10.5px] text-foreground-subtle uppercase tracking-[0.16em]";
const SEG_BUTTON_CLASS =
  "border-border border-r px-3 py-1.5 font-mono text-[10.5px] uppercase tracking-[0.1em] transition-colors last:border-r-0";
const CHIP_CLASS =
  "flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1.5 font-mono text-[10.5px] uppercase tracking-[0.1em] transition-colors";
const INVITE_LINK_CLASS =
  "mt-5 inline-block font-mono text-[11px] text-brand uppercase tracking-[0.16em] no-underline transition-colors hover:text-foreground";

type ShelfTab = "history" | "saved";

/** A saved article resolved against the manifest, plus any read progress. */
interface SavedRow {
  /**
   * 1-based accession number, ranked by save time, so the row marker stays put
   * under any sort or filter.
   */
  accession: number;
  meta: ShelfManifestEntry;
  /** Reading progress when the article also appears in the history. */
  pct?: number;
  savedAt: number;
}

interface ShelfData {
  history: ShelfRow[];
  saved: SavedRow[];
}

/** Sort facts for a history row; a tombstone sorts as a zero-length read. */
const readOf = (row: ShelfRow): ShelfRead => ({
  lastReadAt: row.lastReadAt,
  pct: row.pct,
  readingTime: row.kind === "deleted" ? 0 : row.readingTime,
});

/** Sort facts for a saved row; recency is the save time, not the read time. */
const savedReadOf = (row: SavedRow): ShelfRead => ({
  lastReadAt: row.savedAt,
  pct: row.pct ?? 0,
  readingTime: row.meta.readingTime,
});

const domainOf = (row: ShelfRow): WikiDomain | undefined =>
  row.kind === "deleted" ? undefined : row.domain;

/**
 * Sort `rows` by `sort`, computing each row's sort key once (decorate-sort-
 * undecorate) instead of twice per comparison — `Array#sort` calls its
 * comparator O(n log n) times.
 */
function sortByRead<T>(
  rows: T[],
  sort: ShelfSort,
  keyOf: (row: T) => ShelfRead
): T[] {
  const compare = SHELF_SORT_COMPARATORS[sort];
  return rows
    .map((row) => ({ row, key: keyOf(row) }))
    .sort((a, b) => compare(a.key, b.key))
    .map((decorated) => decorated.row);
}

const accentOf = (domain: WikiDomain | undefined): string =>
  domain ? DOMAIN_META[domain].color : "var(--brand)";

/** Join raw history + saved entries against the manifest into `ShelfData`. */
function buildShelfData(
  raw: { history: ReadingEntry[]; saved: SavedEntry[] },
  manifest: ReadonlyMap<string, ShelfManifestEntry>
): ShelfData {
  const history = buildShelfRows(raw.history, manifest);
  const pctBySlug = new Map(history.map((row) => [row.slug, row.pct] as const));
  const savedAccessions = new Map(
    [...raw.saved]
      .sort((a, b) => a.savedAt - b.savedAt)
      .map((entry, index) => [entry.slug, index + 1] as const)
  );
  const saved: SavedRow[] = [];
  for (const entry of raw.saved) {
    const meta = manifest.get(entry.slug);
    if (meta) {
      saved.push({
        meta,
        savedAt: entry.savedAt,
        pct: pctBySlug.get(entry.slug),
        accession: savedAccessions.get(entry.slug) ?? 0,
      });
    }
  }
  return { history, saved };
}

/**
 * Reading history + saved list, read from browser storage once on mount and
 * resolved against the manifest as soon as it's fetched (or immediately, as
 * empty, when there's no activity to resolve — see `useShelfManifest`).
 * Returned as a `useState` tuple so the caller can still apply optimistic
 * updates (remove / unsave) directly.
 */
function useShelfData(): [
  ShelfData | null,
  Dispatch<SetStateAction<ShelfData | null>>,
] {
  const [raw, setRaw] = useState<{
    history: ReadingEntry[];
    saved: SavedEntry[];
  } | null>(null);
  const [data, setData] = useState<ShelfData | null>(null);

  useEffect(() => {
    setRaw({ history: getHistory(), saved: getSaved() });
  }, []);

  useEffect(() => {
    const refresh = () => setRaw({ history: getHistory(), saved: getSaved() });
    window.addEventListener(READING_DATA_CLEARED_EVENT, refresh);
    return () =>
      window.removeEventListener(READING_DATA_CLEARED_EVENT, refresh);
  }, []);

  const hasActivity =
    raw !== null && (raw.history.length > 0 || raw.saved.length > 0);
  const manifest = useShelfManifest(hasActivity);

  useEffect(() => {
    if (!raw) {
      return;
    }
    if (!hasActivity) {
      setData({ history: [], saved: [] });
      return;
    }
    if (!manifest) {
      return;
    }
    setData(buildShelfData(raw, manifest));
  }, [raw, hasActivity, manifest]);

  return [data, setData];
}

function RemoveButton({
  label,
  onClick,
}: {
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      aria-label={label}
      className="text-foreground-subtle hover:bg-accent hover:text-foreground flex size-7 shrink-0 items-center justify-center rounded-full transition-colors"
      onClick={onClick}
      type="button"
    >
      <span aria-hidden="true">×</span>
    </button>
  );
}

/** `RemoveButton` bound to one slug, so the handler is stable per row. */
function RemoveRowButton({
  label,
  onRemove,
  slug,
}: {
  label: string;
  onRemove: (slug: string) => void;
  slug: string;
}) {
  const handleClick = useCallback(() => onRemove(slug), [onRemove, slug]);
  return <RemoveButton label={label} onClick={handleClick} />;
}

function TombstoneRow({
  slug,
  onRemove,
}: {
  slug: string;
  onRemove: (slug: string) => void;
}) {
  const handleDismiss = useCallback(() => onRemove(slug), [onRemove, slug]);
  return (
    <li className="border-border flex items-center gap-2 border-t border-dashed py-4">
      <div className="min-w-0 flex-1">
        <span className="font-display text-foreground-subtle block truncate text-[16px] leading-[1.3] italic">
          {slug}
        </span>
        <span className={`mt-1 block ${META_CLASS}`}>no longer available</span>
      </div>
      <RemoveButton label={`Dismiss ${slug}`} onClick={handleDismiss} />
    </li>
  );
}

function GroupHeader({ count, label }: { count: number; label: string }) {
  return (
    <li className="flex items-baseline gap-3.5 pt-6 pb-2 first:pt-1">
      <span className="text-foreground font-mono text-[11px] tracking-[0.2em] uppercase">
        {label}
      </span>
      <span className="text-foreground-subtle font-mono text-[10.5px]">
        {count}
      </span>
      <span aria-hidden="true" className="bg-border h-px flex-1" />
    </li>
  );
}

function EmptyState({ children }: { children: ReactNode }) {
  return (
    <p className="font-body text-muted-foreground mt-6 max-w-[56ch] text-[15px] leading-[1.6]">
      {children}
    </p>
  );
}

function CompareBar({
  count,
  onCompare,
  onClear,
}: {
  count: number;
  onCompare: () => void;
  onClear: () => void;
}) {
  return (
    <div className="border-border bg-card/95 px-gutter shadow-paper-lg fixed inset-x-0 bottom-0 z-40 border-t py-3 backdrop-blur-sm">
      <div className="max-w-wide mx-auto flex items-center justify-between gap-4">
        <span className="text-foreground-subtle font-mono text-[11px] tracking-[0.16em] uppercase">
          {count} selected
          {count < MIN_COMPARE && (
            <span className="ml-2 opacity-70">
              · pick {MIN_COMPARE - count} more
            </span>
          )}
        </span>
        <div className="flex items-center gap-2">
          <button
            className="text-foreground-subtle hover:text-foreground rounded-full px-3 py-1.5 font-mono text-[11px] tracking-[0.16em] uppercase transition-colors"
            onClick={onClear}
            type="button"
          >
            Clear
          </button>
          <button
            className="bg-brand rounded-full px-4 py-1.5 font-mono text-[11px] tracking-[0.16em] text-white uppercase transition-opacity hover:opacity-90 disabled:opacity-40"
            disabled={count < MIN_COMPARE}
            onClick={onCompare}
            type="button"
          >
            Compare ({count}) →
          </button>
        </div>
      </div>
    </div>
  );
}

const SORTS: [ShelfSort, string][] = [
  ["recent", "Recent"],
  ["progress", "Progress"],
  ["longest", "Longest"],
];

/** How many rows fall into each recency bucket, in one pass over `rows`. */
function countByBucket(rows: ShelfRow[], now: number): Map<number, number> {
  const counts = new Map<number, number>();
  for (const row of rows) {
    const bucket = bucketOf(row.lastReadAt, now);
    counts.set(bucket, (counts.get(bucket) ?? 0) + 1);
  }
  return counts;
}

/**
 * Interleave the history rows with recency group headers (when grouped) and
 * render tombstones for reads whose article no longer exists. The marker
 * ordinal is the row's accession number, so it survives re-sorting.
 */
function buildHistoryItems({
  rows,
  grouped,
  now,
  selection,
  onRemove,
}: {
  rows: ShelfRow[];
  grouped: boolean;
  now: number;
  selection?: ListSelection;
  onRemove: (slug: string) => void;
}): ReactNode[] {
  const items: ReactNode[] = [];
  const bucketCounts = grouped ? countByBucket(rows, now) : null;
  let lastBucket = -1;
  for (const row of rows) {
    if (grouped) {
      const bucket = bucketOf(row.lastReadAt, now);
      if (bucket !== lastBucket) {
        items.push(
          <GroupHeader
            count={bucketCounts?.get(bucket) ?? 0}
            key={`bucket-${bucket}`}
            label={BUCKET_LABELS[bucket]}
          />
        );
        lastBucket = bucket;
      }
    }
    if (row.kind === "deleted") {
      items.push(
        <TombstoneRow key={row.slug} onRemove={onRemove} slug={row.slug} />
      );
    } else {
      items.push(
        <ShelfArticleRow
          accent={accentOf(row.domain)}
          badge={row.kind === "archived" ? <ArchivedBadge /> : undefined}
          control={
            <RemoveRowButton
              label={`Remove ${row.title} from shelf`}
              onRemove={onRemove}
              slug={row.slug}
            />
          }
          href={row.href}
          key={row.slug}
          label={row.label}
          marker={row.kindPrefix + String(row.accession).padStart(2, "0")}
          progress={row.pct}
          readingTime={row.readingTime}
          selection={toRowSelection(selection, row.slug, row.title)}
          tags={row.tags}
          timeText={formatRelativeTime(row.lastReadAt)}
          title={row.title}
        />
      );
    }
  }
  return items;
}

/**
 * One segmented sort button. These and the domain chips below are components
 * rather than inline `() => setX(key)` props so each control keeps a stable
 * handler as the shelf re-renders.
 */
function SortButton({
  label,
  onSelect,
  selected,
  value,
}: {
  label: string;
  onSelect: (value: ShelfSort) => void;
  selected: boolean;
  value: ShelfSort;
}) {
  const handleClick = useCallback(() => onSelect(value), [onSelect, value]);
  return (
    <button
      aria-pressed={selected}
      className={cn(
        SEG_BUTTON_CLASS,
        selected
          ? "bg-accent text-foreground"
          : "text-foreground-subtle hover:bg-secondary hover:text-foreground"
      )}
      onClick={handleClick}
      type="button"
    >
      {label}
    </button>
  );
}

/** One domain filter chip. Clicking the active chip clears the filter. */
function DomainChip({
  count,
  domainKey,
  onSelect,
  selected,
}: {
  count: number | undefined;
  domainKey: WikiDomain;
  onSelect: (next: WikiDomain | null) => void;
  selected: boolean;
}) {
  const handleClick = useCallback(
    () => onSelect(selected ? null : domainKey),
    [domainKey, onSelect, selected]
  );
  return (
    <button
      aria-pressed={selected}
      className={cn(
        CHIP_CLASS,
        selected
          ? "bg-card text-foreground border-[var(--dc)]"
          : "border-border text-muted-foreground hover:text-foreground"
      )}
      onClick={handleClick}
      style={{ "--dc": DOMAIN_META[domainKey].color } as CSSProperties}
      type="button"
    >
      <span aria-hidden="true" className="size-2 rounded-full bg-[var(--dc)]" />
      {DOMAIN_META[domainKey].label}
      <span className="text-foreground-subtle">{count}</span>
    </button>
  );
}

/** A saved row's bookmark control, wired to drop the row when it unsaves. */
function SavedRowControl({
  onUnsave,
  slug,
}: {
  onUnsave: (slug: string, nowSaved: boolean) => void;
  slug: string;
}) {
  const handleToggle = useCallback(
    (nowSaved: boolean) => onUnsave(slug, nowSaved),
    [onUnsave, slug]
  );
  return <SaveButton initialSaved onToggle={handleToggle} slug={slug} />;
}

const TAB_TRIGGER_CLASS =
  "rounded-full px-3.5 font-mono text-[11px] uppercase tracking-[0.16em]";

/**
 * The Shelf's tabbed shell: automatic reading History and deliberate Saved
 * lists, both read from browser storage on mount and resolved against the same
 * build-time article manifest. Owns every view control — tab, sort order,
 * domain filter, and the compare mode whose cross-tab selection (a History
 * pick and a Saved pick combine, capped at three) launches the comparison.
 * With nothing read and nothing saved there is nothing to control, so the
 * whole shell collapses to an invitation into the article index.
 */
export function ShelfTabs() {
  const router = useRouter();
  const [data, setData] = useShelfData();
  const [tab, setTab] = useState<ShelfTab>("history");
  const [sort, setSort] = useState<ShelfSort>("recent");
  const [domain, setDomain] = useState<WikiDomain | null>(null);
  const [compareMode, setCompareMode] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);

  const selection: ListSelection = useMemo(
    () => ({
      selectedSlugs: new Set(selected),
      atLimit: selected.length >= MAX_COMPARE,
      onToggleSelect: (slug: string) =>
        setSelected((current) => {
          if (current.includes(slug)) {
            return current.filter((entry) => entry !== slug);
          }
          if (current.length >= MAX_COMPARE) {
            return current;
          }
          return [...current, slug];
        }),
    }),
    [selected]
  );
  const rowSelection = compareMode ? selection : undefined;

  const handleRemove = useCallback(
    (slug: string) => {
      removeFromHistory(slug);
      setData((current) =>
        current
          ? {
              ...current,
              history: current.history.filter((row) => row.slug !== slug),
            }
          : current
      );
      setSelected((current) => current.filter((entry) => entry !== slug));
    },
    [setData]
  );

  const historyRows = useMemo(
    () =>
      sortByRead(
        (data?.history ?? []).filter(
          (row) => domain === null || domainOf(row) === domain
        ),
        sort,
        readOf
      ),
    [data, domain, sort]
  );
  const savedRows = useMemo(
    () =>
      sortByRead(
        (data?.saved ?? []).filter(
          (row) => domain === null || row.meta.domain === domain
        ),
        sort,
        savedReadOf
      ),
    [data, domain, sort]
  );
  const grouped = tab === "history" && sort === "recent";
  const historyItems = useMemo(
    () =>
      buildHistoryItems({
        rows: historyRows,
        grouped,
        now: Date.now(),
        selection: rowSelection,
        onRemove: handleRemove,
      }),
    [historyRows, grouped, rowSelection, handleRemove]
  );

  const handleUnsave = useCallback(
    (slug: string, nowSaved: boolean) => {
      if (!nowSaved) {
        setData((current) =>
          current
            ? {
                ...current,
                saved: current.saved.filter((row) => row.meta.slug !== slug),
              }
            : current
        );
      }
    },
    [setData]
  );

  const startCompare = useCallback(() => {
    if (selected.length >= MIN_COMPARE) {
      router.push(buildCompareHref(selected));
    }
  }, [router, selected]);

  const toggleCompare = useCallback(() => {
    setCompareMode((current) => !current);
    setSelected([]);
  }, []);

  const clearSelection = useCallback(() => setSelected([]), []);
  const clearDomain = useCallback(() => setDomain(null), []);
  const handleTabChange = useCallback(
    (value: string) => setTab(value as ShelfTab),
    []
  );

  if (data === null) {
    return null;
  }

  // Nothing read and nothing saved: no view controls to offer, so the whole
  // shell collapses to an invitation.
  if (data.history.length === 0 && data.saved.length === 0) {
    return (
      <div className="border-border mt-9 border-t">
        <EmptyState>
          Your shelf fills itself as you read — get past the opening of any
          article and it lands here. Start anywhere in the index, and come back
          when you want to pick something up again.
        </EmptyState>
        <InternalLink className={INVITE_LINK_CLASS} href="/articles">
          Browse all articles →
        </InternalLink>
      </div>
    );
  }

  const activeDomains =
    tab === "history"
      ? data.history.map(domainOf)
      : data.saved.map((row) => row.meta.domain);
  const domainCounts = new Map<WikiDomain, number>();
  for (const key of activeDomains) {
    if (key) {
      domainCounts.set(key, (domainCounts.get(key) ?? 0) + 1);
    }
  }

  const filteredEmpty = domain ? (
    <EmptyState>
      Nothing on your shelf under{" "}
      <b className="text-foreground font-medium">{DOMAIN_META[domain].label}</b>{" "}
      yet. Clear the filter, or read an article in that domain.
    </EmptyState>
  ) : null;

  return (
    <>
      <Tabs onValueChange={handleTabChange} value={tab}>
        <div className="border-border bg-background/85 sticky top-12 z-30 -mx-3 mt-9 border-b px-3 backdrop-blur-md">
          <div className="flex flex-wrap items-center gap-3 pt-3 pb-2 md:gap-4">
            <TabsList variant="line">
              <TabsTrigger className={TAB_TRIGGER_CLASS} value="history">
                History
                <span className="text-foreground-subtle">
                  {data.history.length}
                </span>
              </TabsTrigger>
              <TabsTrigger className={TAB_TRIGGER_CLASS} value="saved">
                Saved
                <span className="text-foreground-subtle">
                  {data.saved.length}
                </span>
              </TabsTrigger>
            </TabsList>
            <span className="flex-1" />
            <button
              className={cn(
                "rounded-lg border px-3 py-1.5 font-mono text-[10.5px] tracking-[0.12em] uppercase transition-colors",
                compareMode
                  ? "border-brand bg-brand text-white"
                  : "border-border text-muted-foreground hover:border-brand hover:text-brand"
              )}
              onClick={toggleCompare}
              type="button"
            >
              {compareMode ? "Cancel" : "Select"}
            </button>
            <fieldset
              aria-label="Sort"
              className="border-border bg-card flex overflow-hidden rounded-lg border"
            >
              {SORTS.map(([key, label]) => (
                <SortButton
                  key={key}
                  label={label}
                  onSelect={setSort}
                  selected={sort === key}
                  value={key}
                />
              ))}
            </fieldset>
          </div>
          {/* min-w-0 beats the UA `fieldset { min-inline-size: min-content }`,
              without which the chips widen the box instead of scrolling in it. */}
          <fieldset
            aria-label="Filter by domain"
            className="flex min-w-0 gap-2 overflow-x-auto pb-3"
          >
            <button
              aria-pressed={domain === null}
              className={cn(
                CHIP_CLASS,
                domain === null
                  ? "border-foreground-subtle text-foreground"
                  : "border-border text-muted-foreground hover:text-foreground"
              )}
              onClick={clearDomain}
              type="button"
            >
              All
              <span className="text-foreground-subtle">
                {activeDomains.length}
              </span>
            </button>
            {(Object.keys(DOMAIN_META) as WikiDomain[])
              .filter((key) => (domainCounts.get(key) ?? 0) > 0)
              .map((key) => (
                <DomainChip
                  count={domainCounts.get(key)}
                  domainKey={key}
                  key={key}
                  onSelect={setDomain}
                  selected={domain === key}
                />
              ))}
          </fieldset>
        </div>

        <TabsContent value="history">
          {historyItems.length > 0 ? (
            <ul className="mt-3 flex list-none flex-col p-0">{historyItems}</ul>
          ) : (
            (filteredEmpty ?? (
              <EmptyState>
                Nothing on your shelf yet. Read past the opening of any article
                and it lands here automatically — saved only in this browser.
              </EmptyState>
            ))
          )}
        </TabsContent>
        <TabsContent value="saved">
          {savedRows.length > 0 ? (
            <ul className="mt-3 flex list-none flex-col p-0">
              {savedRows.map((row) => (
                <ShelfArticleRow
                  accent={accentOf(row.meta.domain)}
                  badge={row.meta.archived ? <ArchivedBadge /> : undefined}
                  control={
                    <SavedRowControl
                      onUnsave={handleUnsave}
                      slug={row.meta.slug}
                    />
                  }
                  href={row.meta.href}
                  key={row.meta.slug}
                  label={row.meta.label}
                  marker={
                    row.meta.kindPrefix + String(row.accession).padStart(2, "0")
                  }
                  progress={row.pct}
                  readingTime={row.meta.readingTime}
                  selection={toRowSelection(
                    rowSelection,
                    row.meta.slug,
                    row.meta.title
                  )}
                  tags={row.meta.tags}
                  timeText={`saved ${formatRelativeTime(row.savedAt)}`}
                  title={row.meta.title}
                />
              ))}
            </ul>
          ) : (
            (filteredEmpty ?? (
              <EmptyState>
                Nothing saved yet. Use the bookmark control on any article or
                listing to keep it here for later.
              </EmptyState>
            ))
          )}
        </TabsContent>
      </Tabs>
      {compareMode && selected.length > 0 && (
        <CompareBar
          count={selected.length}
          onClear={clearSelection}
          onCompare={startCompare}
        />
      )}
    </>
  );
}
