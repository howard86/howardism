"use client";

import type { WikiDomain } from "@howardism/article-contract";
import {
  Tabs,
  TabsList,
  TabsPanel,
  TabsTab,
} from "@howardism/ui/components/tabs";
import { cn } from "@howardism/ui/lib/utils";
import { Button } from "@ui-sdk/react/button";
import {
  SegmentedControl,
  SegmentedControlItem,
} from "@ui-sdk/react/segmented-control";
import { Toggle, ToggleGroup } from "@ui-sdk/react/toggle";
import { useRouter } from "next/navigation";
import type { CSSProperties, ReactNode } from "react";
import {
  useCallback,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

import { Book3D, Bookshelf } from "@/components/book3d/book3d";

import { InternalLink } from "@/components/internal-link";

import { SaveButton } from "@/components/save-button";
import { buildCompareHref, MAX_COMPARE } from "@/lib/compare-ids";
import type {
  ReadingEntry,
  RemovedReading,
  SavedEntry,
} from "@/lib/reading-store";
import {
  getHistory,
  getReadingDataClearVersion,
  getSaved,
  getServerReadingSnapshot,
  removeFromHistory,
  restoreReading,
  subscribeReadingStore,
} from "@/lib/reading-store";
import { requestShelfManifest, useShelfManifest } from "@/lib/shelf-manifest";
import type {
  LinkedShelfRow,
  ShelfManifestEntry,
  ShelfRow,
} from "@/lib/shelf-rows";
import { buildShelfRows } from "@/lib/shelf-rows";
import type { ShelfRead, ShelfSort } from "@/lib/shelf-view";
import {
  BUCKET_LABELS,
  bucketOf,
  DONE_PCT,
  isInProgress,
  SHELF_SORT_COMPARATORS,
} from "@/lib/shelf-view";

import { formatRelativeTime } from "@/utils/time";

import { DOMAIN_META } from "../articles/domain-meta";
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
const CHIP_CLASS =
  "flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1.5 font-mono text-[10.5px] uppercase tracking-[0.1em] transition-colors";
const INVITE_LINK_CLASS =
  "mt-5 inline-block font-mono text-[11px] text-brand uppercase tracking-[0.16em] no-underline transition-colors hover:text-foreground";

/** The server snapshot for the clear version; the marker is unread server-side. */
const getServerClearVersion = () => "0:";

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
  reads: readonly ReadingEntry[],
  saves: readonly SavedEntry[],
  manifest: ReadonlyMap<string, ShelfManifestEntry>
): ShelfData {
  const history = buildShelfRows(reads, manifest);
  const pctBySlug = new Map(history.map((row) => [row.slug, row.pct] as const));
  const savedAccessions = new Map(
    [...saves]
      .sort((a, b) => a.savedAt - b.savedAt)
      .map((entry, index) => [entry.slug, index + 1] as const)
  );
  const saved: SavedRow[] = [];
  for (const entry of saves) {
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

function RemoveButton({
  label,
  onClick,
}: {
  label: string;
  onClick: () => void;
}) {
  return (
    <Button
      aria-label={label}
      className="text-foreground-subtle hover:bg-accent hover:text-foreground flex size-7 shrink-0 items-center justify-center rounded-full transition-colors pointer-coarse:size-11"
      data-agent-confirm={label}
      data-appearance="editorial"
      onClick={onClick}
    >
      <span aria-hidden="true">×</span>
    </Button>
  );
}

/** `RemoveButton` bound to one slug, so the handler is stable per row. */
function RemoveRowButton({
  label,
  onRemove,
  slug,
  title,
}: {
  label: string;
  onRemove: (slug: string, title: string) => void;
  slug: string;
  title: string;
}) {
  const handleClick = useCallback(
    () => onRemove(slug, title),
    [onRemove, slug, title]
  );
  return <RemoveButton label={label} onClick={handleClick} />;
}

function TombstoneRow({
  slug,
  onRemove,
}: {
  slug: string;
  onRemove: (slug: string, title: string) => void;
}) {
  const handleDismiss = useCallback(
    () => onRemove(slug, slug),
    [onRemove, slug]
  );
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

function EmptyState({
  children,
  role,
}: {
  children: ReactNode;
  role?: "alert" | "status";
}) {
  return (
    <p
      className="font-body text-muted-foreground mt-6 max-w-[56ch] text-[15px] leading-[1.6]"
      role={role}
    >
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
    <div
      className="border-border bg-card/95 px-gutter shadow-paper-lg fixed inset-x-0 bottom-0 z-40 border-t py-3 backdrop-blur-sm"
      data-compare-bar=""
    >
      <div className="max-w-wide mx-auto flex items-center justify-between gap-4">
        <span className="text-foreground-subtle font-mono text-[11px] tracking-[0.16em] uppercase">
          {count > 0 ? (
            <>
              {count} selected
              {count < MIN_COMPARE && (
                <span className="ml-2 opacity-70">
                  · pick {MIN_COMPARE - count} more
                </span>
              )}
            </>
          ) : (
            "Tick two or three articles to compare"
          )}
        </span>
        <div className="flex items-center gap-2">
          {count > 0 && (
            <Button
              className="text-foreground-subtle hover:text-foreground rounded-full px-3 py-1.5 font-mono text-[11px] tracking-[0.16em] uppercase transition-colors"
              data-appearance="editorial"
              onClick={onClear}
            >
              Clear
            </Button>
          )}
          <Button
            className="bg-brand text-background rounded-full px-4 py-1.5 font-mono text-[11px] tracking-[0.16em] uppercase transition-opacity hover:opacity-90 disabled:opacity-40"
            data-appearance="editorial"
            disabled={count < MIN_COMPARE}
            onClick={onCompare}
          >
            Compare ({count}) →
          </Button>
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

/** What the undo notice remembers: what was removed, what to call it, and the clear version it was offered under. */
interface PendingUndo {
  /** The clear version at removal time; a mismatch drops the notice. */
  clearVersion: string;
  /** What `removeFromHistory` took away. */
  removed: RemovedReading;
  /** The row's title, or its slug for a tombstone. */
  title: string;
}

/** The two ways the shelf can be looked at. */
const VIEWS: ["books" | "list", string][] = [
  ["list", "List"],
  ["books", "Books"],
];

/** The cover footer of a book: progress against the article's length. */
function bookMeta(pct: number | undefined, minutes: number): string {
  if (pct === undefined) {
    return `${minutes}′`;
  }
  if (pct >= DONE_PCT) {
    return `✓ read · ${minutes}′`;
  }
  return `${Math.round(pct * 100)}% · ${minutes}′`;
}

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
  onRemove: (slug: string, title: string) => void;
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
              title={row.title}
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

function DomainChip({
  count,
  domainKey,
}: {
  count: number | undefined;
  domainKey: WikiDomain;
}) {
  return (
    <Toggle
      className={cn(
        CHIP_CLASS,
        "border-border text-muted-foreground hover:text-foreground data-pressed:bg-card data-pressed:text-foreground data-pressed:border-[var(--dc)]"
      )}
      data-appearance="editorial"
      style={{ "--dc": DOMAIN_META[domainKey].color } as CSSProperties}
      value={domainKey}
    >
      <span aria-hidden="true" className="size-2 rounded-full bg-[var(--dc)]" />
      {DOMAIN_META[domainKey].label}
      <span className="text-foreground-subtle">{count}</span>
    </Toggle>
  );
}

const TAB_TRIGGER_CLASS =
  "rounded-full px-3.5 font-mono text-[11px] uppercase tracking-[0.16em]";

/** What Books view leaves out, and where to find it. */
function BooksHint({ unavailable = 0 }: { unavailable?: number }) {
  return (
    <p className="text-muted-foreground mt-4 text-sm">
      Books open the article. Switch to List to remove, unsave or compare.
      {unavailable > 0 &&
        ` ${unavailable} unavailable ${unavailable === 1 ? "article is" : "articles are"} listed there.`}
    </p>
  );
}

/** The History panel: a bookshelf in Books view, rows or an empty state otherwise. */
function HistoryPanel({
  books,
  filteredEmpty,
  items,
  unavailable,
}: {
  books: LinkedShelfRow[];
  filteredEmpty: ReactNode;
  items: ReactNode[];
  unavailable: number;
}) {
  if (books.length > 0) {
    return (
      <div className="mt-8">
        <Bookshelf label="Reading history">
          {books.map((row) => (
            <Book3D
              accent={accentOf(row.domain)}
              href={row.href}
              key={row.slug}
              label={row.label}
              meta={bookMeta(row.pct, row.readingTime)}
              ribbon={isInProgress(row.pct)}
              size={row.readingTime}
              title={row.title}
            />
          ))}
        </Bookshelf>
        <BooksHint unavailable={unavailable} />
      </div>
    );
  }
  if (items.length > 0) {
    return <ul className="mt-3 flex list-none flex-col p-0">{items}</ul>;
  }
  return (
    filteredEmpty ?? (
      <EmptyState>
        Nothing on your shelf yet. Read past the opening of any article and it
        lands here automatically — saved only in this browser.
      </EmptyState>
    )
  );
}

/** The Saved panel: a bookshelf in Books view, rows or an empty state otherwise. */
function SavedPanel({
  books,
  filteredEmpty,
  rows,
  selection,
}: {
  books: SavedRow[];
  filteredEmpty: ReactNode;
  rows: SavedRow[];
  selection?: ListSelection;
}) {
  if (books.length > 0) {
    return (
      <div className="mt-8">
        <Bookshelf label="Saved articles">
          {books.map((row) => (
            <Book3D
              accent={accentOf(row.meta.domain)}
              href={row.meta.href}
              key={row.meta.slug}
              label={row.meta.label}
              meta={bookMeta(row.pct, row.meta.readingTime)}
              ribbon={row.pct !== undefined && isInProgress(row.pct)}
              size={row.meta.readingTime}
              title={row.meta.title}
            />
          ))}
        </Bookshelf>
        <BooksHint />
      </div>
    );
  }
  if (rows.length > 0) {
    return (
      <ul className="mt-3 flex list-none flex-col p-0">
        {rows.map((row) => (
          <ShelfArticleRow
            accent={accentOf(row.meta.domain)}
            badge={row.meta.archived ? <ArchivedBadge /> : undefined}
            control={<SaveButton slug={row.meta.slug} />}
            href={row.meta.href}
            key={row.meta.slug}
            label={row.meta.label}
            marker={
              row.meta.kindPrefix + String(row.accession).padStart(2, "0")
            }
            progress={row.pct}
            readingTime={row.meta.readingTime}
            selection={toRowSelection(selection, row.meta.slug, row.meta.title)}
            tags={row.meta.tags}
            timeText={`saved ${formatRelativeTime(row.savedAt)}`}
            title={row.meta.title}
          />
        ))}
      </ul>
    );
  }
  return (
    filteredEmpty ?? (
      <EmptyState>
        Nothing saved yet. Use the bookmark control on any article or listing to
        keep it here for later.
      </EmptyState>
    )
  );
}

export function ShelfTabs() {
  const history = useSyncExternalStore(
    subscribeReadingStore,
    getHistory,
    getServerReadingSnapshot
  );
  const saved = useSyncExternalStore(
    subscribeReadingStore,
    getSaved,
    getServerReadingSnapshot
  );
  const clearVersion = useSyncExternalStore(
    subscribeReadingStore,
    getReadingDataClearVersion,
    getServerClearVersion
  );
  const hasActivity = Boolean(history?.length || saved?.length);
  const manifest = useShelfManifest(hasActivity);
  const data = useMemo(
    () =>
      history && saved && manifest.status === "ready"
        ? buildShelfData(history, saved, manifest.entries)
        : null,
    [history, saved, manifest]
  );
  const [undo, setUndo] = useState<PendingUndo | null>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const noticeId = useId();
  const focusUndoButton = useCallback((node: HTMLButtonElement | null) => {
    node?.focus();
  }, []);

  // A re-appeared slug withdraws the pending undo for good: once the reader
  // has the article again (even via another tab), a stale undo would restore
  // the older entry over the newer one. Adjust state during render, the
  // documented pattern for derived-state resets — no effect needed.
  if (
    undo &&
    history?.some((entry) => entry.slug === undo.removed.entry.slug)
  ) {
    setUndo(null);
  }

  const handleRemove = useCallback(
    (slug: string, title: string) => {
      const removed = removeFromHistory(slug);
      setUndo(
        removed
          ? {
              clearVersion,
              removed,
              title,
            }
          : null
      );
    },
    [clearVersion]
  );
  const handleUndo = useCallback(() => {
    if (undo && undo.clearVersion === getReadingDataClearVersion()) {
      restoreReading(undo.removed);
    }
    setUndo(null);
    wrapperRef.current?.focus({ preventScroll: true });
  }, [undo]);
  const handleDismissUndo = useCallback(() => {
    setUndo(null);
    wrapperRef.current?.focus({ preventScroll: true });
  }, []);

  const undoOffered = undo !== null && undo.clearVersion === clearVersion;
  const undoNotice = undoOffered ? (
    <div
      className="border-border bg-secondary sticky bottom-4 z-30 mt-6 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border px-4 py-3 group-has-[[data-compare-bar]]/shelf:bottom-20"
      key={`${undo.removed.entry.slug}:${undo.removed.entry.lastReadAt}`}
    >
      <p
        className="font-body text-foreground min-w-0 flex-1 text-[14px]"
        id={`${noticeId}-removed`}
        role="status"
      >
        Removed “{undo.title}” from your reading history.
      </p>
      <Button
        aria-describedby={`${noticeId}-removed`}
        className="text-brand hover:text-foreground rounded-full px-3 py-1.5 font-mono text-[11px] tracking-[0.16em] uppercase underline transition-colors pointer-coarse:min-h-11"
        data-appearance="editorial"
        onClick={handleUndo}
        ref={focusUndoButton}
      >
        Undo
      </Button>
      <Button
        aria-label="Dismiss"
        className="text-foreground-subtle hover:text-foreground rounded-full px-3 py-1.5 font-mono text-[11px] tracking-[0.16em] uppercase transition-colors pointer-coarse:size-11"
        data-appearance="editorial"
        onClick={handleDismissUndo}
      >
        ×
      </Button>
    </div>
  ) : null;

  if (history === null || saved === null) {
    return null;
  }
  if (!hasActivity || (data && !data.history.length && !data.saved.length)) {
    return (
      <section
        aria-label="Your shelf"
        className="group/shelf outline-none"
        ref={wrapperRef}
        tabIndex={-1}
      >
        <div className="border-border mt-9 border-t">
          <EmptyState>
            Your shelf fills itself as you read — get past the opening of any
            article and it lands here. Start anywhere in the index, and come
            back when you want to pick something up again.
          </EmptyState>
          <InternalLink className={INVITE_LINK_CLASS} href="/articles">
            Browse all articles →
          </InternalLink>
        </div>
        {undoNotice}
      </section>
    );
  }
  if (manifest.status === "error") {
    return (
      <section
        aria-label="Your shelf"
        className="group/shelf outline-none"
        ref={wrapperRef}
        tabIndex={-1}
      >
        <div className="border-border mt-9 border-t">
          <EmptyState role="alert">Could not load your shelf.</EmptyState>
          <Button
            className={INVITE_LINK_CLASS}
            data-appearance="editorial"
            onClick={requestShelfManifest}
          >
            Try again
          </Button>
        </div>
        {undoNotice}
      </section>
    );
  }
  if (!data) {
    return (
      <section
        aria-label="Your shelf"
        className="group/shelf outline-none"
        ref={wrapperRef}
        tabIndex={-1}
      >
        <EmptyState role="status">Loading your shelf…</EmptyState>
        {undoNotice}
      </section>
    );
  }

  return (
    <section
      aria-label="Your shelf"
      className="group/shelf outline-none"
      ref={wrapperRef}
      tabIndex={-1}
    >
      <ShelfLists data={data} onRemove={handleRemove} />
      {undoNotice}
    </section>
  );
}

function ShelfLists({
  data,
  onRemove,
}: {
  data: ShelfData;
  onRemove: (slug: string, title: string) => void;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<ShelfTab>(
    data.history.length === 0 && data.saved.length > 0 ? "saved" : "history"
  );
  const [sort, setSort] = useState<ShelfSort>("recent");
  const [domain, setDomain] = useState<WikiDomain | null>(null);
  const [compareMode, setCompareMode] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [view, setView] = useState<"books" | "list">("list");

  const selectableSlugs = useMemo(() => {
    const slugs = new Set(data.saved.map(({ meta }) => meta.slug));
    for (const row of data.history) {
      if (row.kind !== "deleted") {
        slugs.add(row.slug);
      }
    }
    return slugs;
  }, [data.history, data.saved]);

  if (selected.some((slug) => !selectableSlugs.has(slug))) {
    setSelected(selected.filter((slug) => selectableSlugs.has(slug)));
  }

  const selection: ListSelection = useMemo(
    () => ({
      selectedSlugs: new Set(selected),
      atLimit: selected.length >= MAX_COMPARE,
      onSelect: (slug, checked) =>
        setSelected((current) => {
          if (!checked) {
            return current.filter((entry) => entry !== slug);
          }
          if (current.includes(slug) || current.length >= MAX_COMPARE) {
            return current;
          }
          return [...current, slug];
        }),
    }),
    [selected]
  );
  const rowSelection = compareMode ? selection : undefined;

  const historyRows = useMemo(
    () =>
      sortByRead(
        data.history.filter(
          (row) => domain === null || domainOf(row) === domain
        ),
        sort,
        readOf
      ),
    [data.history, domain, sort]
  );
  const savedRows = useMemo(
    () =>
      sortByRead(
        data.saved.filter(
          (row) => domain === null || row.meta.domain === domain
        ),
        sort,
        savedReadOf
      ),
    [data.saved, domain, sort]
  );
  const grouped = tab === "history" && sort === "recent";
  const historyItems = useMemo(
    () =>
      buildHistoryItems({
        rows: historyRows,
        grouped,
        now: Date.now(),
        selection: rowSelection,
        onRemove,
      }),
    [historyRows, grouped, onRemove, rowSelection]
  );

  const startCompare = useCallback(() => {
    if (selected.length >= MIN_COMPARE) {
      router.push(buildCompareHref(selected));
    }
  }, [router, selected]);

  const handleCompareModeChange = useCallback((pressed: boolean) => {
    setCompareMode(pressed);
    setSelected([]);
  }, []);

  const clearSelection = useCallback(() => setSelected([]), []);
  const handleDomainChange = useCallback(([next]: (WikiDomain | "all")[]) => {
    setDomain(next === "all" ? null : (next ?? null));
  }, []);
  const handleSortChange = useCallback((value: ShelfSort | null) => {
    if (value !== null) {
      setSort(value);
    }
  }, []);
  const handleViewChange = useCallback((value: "books" | "list" | null) => {
    if (value === "books") {
      // Books has no compare checkboxes, so leaving compare mode.
      setCompareMode(false);
      setSelected([]);
      setView(value);
    } else if (value === "list") {
      setView(value);
    }
  }, []);
  const handleTabChange = useCallback((value: string | null) => {
    if (value === "history" || value === "saved") {
      setTab(value);
    }
  }, []);

  // The compare checkboxes live on rows, so pressing "Compare" always shows
  // the list, whatever view was picked.
  const showBooks = view === "books" && !compareMode;
  const historyBooks = useMemo(
    () => historyRows.filter((row) => row.kind !== "deleted"),
    [historyRows]
  );
  const historyUnavailable = useMemo(
    () => historyRows.filter((row) => row.kind === "deleted").length,
    [historyRows]
  );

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
            <TabsList aria-label="Reading shelf" variant="line">
              <TabsTab className={TAB_TRIGGER_CLASS} value="history">
                History
                <span className="text-foreground-subtle">
                  {data.history.length}
                </span>
              </TabsTab>
              <TabsTab className={TAB_TRIGGER_CLASS} value="saved">
                Saved
                <span className="text-foreground-subtle">
                  {data.saved.length}
                </span>
              </TabsTab>
            </TabsList>
            <span className="flex-1" />
            <Toggle
              className="border-border text-muted-foreground hover:border-brand hover:text-brand data-pressed:border-brand data-pressed:bg-brand data-pressed:text-background rounded-lg border px-3 py-1.5 font-mono text-[10.5px] tracking-[0.12em] uppercase transition-colors"
              data-appearance="editorial"
              onPressedChange={handleCompareModeChange}
              pressed={compareMode}
            >
              {compareMode ? "Cancel" : "Compare"}
            </Toggle>
            <SegmentedControl
              aria-label="View"
              className="border-border bg-card flex overflow-hidden rounded-lg border"
              data-appearance="editorial"
              onValueChange={handleViewChange}
              value={compareMode ? "list" : view}
            >
              {VIEWS.map(([key, label]) => (
                <SegmentedControlItem
                  className="border-border text-foreground-subtle hover:bg-secondary hover:text-foreground data-checked:bg-accent data-checked:text-foreground border-r px-2 py-1.5 font-mono text-[10.5px] tracking-[0.1em] uppercase transition-colors last-of-type:border-r-0 sm:px-3"
                  data-appearance="editorial"
                  key={key}
                  value={key}
                >
                  {label}
                </SegmentedControlItem>
              ))}
            </SegmentedControl>
            <SegmentedControl
              aria-label="Sort"
              className="border-border bg-card flex overflow-hidden rounded-lg border"
              data-appearance="editorial"
              onValueChange={handleSortChange}
              value={sort}
            >
              {SORTS.map(([key, label]) => (
                <SegmentedControlItem
                  className="border-border text-foreground-subtle hover:bg-secondary hover:text-foreground data-checked:bg-accent data-checked:text-foreground border-r px-2 py-1.5 font-mono text-[10.5px] tracking-[0.1em] uppercase transition-colors last-of-type:border-r-0 sm:px-3"
                  data-appearance="editorial"
                  key={key}
                  value={key}
                >
                  {label}
                </SegmentedControlItem>
              ))}
            </SegmentedControl>
          </div>
          <ToggleGroup<WikiDomain | "all">
            aria-label="Filter by domain"
            className="flex min-w-0 gap-2 overflow-x-auto pb-3"
            data-appearance="editorial"
            onValueChange={handleDomainChange}
            value={[domain ?? "all"]}
          >
            <Toggle
              className={cn(
                CHIP_CLASS,
                "border-border text-muted-foreground hover:text-foreground data-pressed:border-foreground-subtle data-pressed:text-foreground"
              )}
              data-appearance="editorial"
              value="all"
            >
              All
              <span className="text-foreground-subtle">
                {activeDomains.length}
              </span>
            </Toggle>
            {(Object.keys(DOMAIN_META) as WikiDomain[])
              .filter((key) => (domainCounts.get(key) ?? 0) > 0)
              .map((key) => (
                <DomainChip
                  count={domainCounts.get(key)}
                  domainKey={key}
                  key={key}
                />
              ))}
          </ToggleGroup>
        </div>

        <TabsPanel value="history">
          <HistoryPanel
            books={showBooks ? historyBooks : []}
            filteredEmpty={filteredEmpty}
            items={historyItems}
            unavailable={historyUnavailable}
          />
        </TabsPanel>
        <TabsPanel value="saved">
          <SavedPanel
            books={showBooks ? savedRows : []}
            filteredEmpty={filteredEmpty}
            rows={savedRows}
            selection={rowSelection}
          />
        </TabsPanel>
      </Tabs>
      {compareMode ? (
        <CompareBar
          count={selected.length}
          onClear={clearSelection}
          onCompare={startCompare}
        />
      ) : null}
    </>
  );
}
