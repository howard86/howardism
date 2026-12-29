/**
 * Browser-local reading history for the Shelf. Owns the `howardism:reading*`
 * localStorage namespace: the most-recent-first history index plus the
 * per-slug resume state written by the article reader. A pure client module
 * (no React) so later Shelf slices can reuse it without re-implementing the
 * storage contract. None of this is a build manifest — it never enters
 * `@howardism/article-contract`.
 */

import type { ResumePosition } from "@howardism/article-contract/offline";
import {
  ResumePositionSchema,
  SavedEntrySchema,
} from "@howardism/article-contract/offline";

import { isResumable } from "./shelf-view";

/** Per-slug resume-progress key prefix (shared with the resume chip). */
const PER_SLUG_PREFIX = "howardism:reading:";
/** History index key. Distinct from the per-slug prefix (no trailing colon). */
const HISTORY_KEY = "howardism:reading-history";
/** Save-for-later index key. Uncapped, newest-saved first. */
const SAVED_KEY = "howardism:reading-saved";
const CLEAR_KEY = "howardism:reading-cleared";
/** Below this scroll fraction a read isn't worth remembering. */
const MIN_RECORD_PCT = 0.25;
/** Most-recent reads to keep; older reads are evicted LRU-style. */
const MAX_HISTORY = 50;
const ARTICLE_SLUG = /^[a-z0-9][a-z0-9-]*$/u;
const IMPORT_CLOCK_SKEW_MS = 5 * 60 * 1000;

export interface ReadingEntry {
  /**
   * Epoch ms of the first recorded read — the Shelf's accession order, which
   * never changes once set. Histories written before this field existed
   * backfill it from `lastReadAt` on read.
   */
  firstReadAt: number;
  /** Epoch ms of the most recent read, for the relative "last read" time. */
  lastReadAt: number;
  /** Latest scroll fraction (0–1), for the row's progress indicator. */
  pct: number;
  /** Article slug; the join key against the article manifest. */
  slug: string;
}

/** localStorage key holding the resume state for a single article. */
export const perSlugKey = (slug: string): string => PER_SLUG_PREFIX + slug;

function isReadTime(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value >= 0 &&
    value <= 8.64e15
  );
}

function parseReadingEntry(value: unknown): ReadingEntry | undefined {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return;
  }
  const {
    slug,
    pct,
    lastReadAt,
    firstReadAt = lastReadAt,
  } = value as Record<string, unknown>;
  if (
    typeof slug !== "string" ||
    !ARTICLE_SLUG.test(slug) ||
    typeof pct !== "number" ||
    !Number.isFinite(pct) ||
    pct < 0 ||
    pct > 1 ||
    !isReadTime(lastReadAt) ||
    !isReadTime(firstReadAt) ||
    firstReadAt > lastReadAt
  ) {
    return;
  }
  return { slug, pct, lastReadAt, firstReadAt };
}

export interface SavedEntry {
  /** Epoch ms when the article was saved, for newest-first ordering. */
  savedAt: number;
  /** Article slug; the join key against the article manifest. */
  slug: string;
}

function isSavedEntry(value: unknown): value is SavedEntry {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const entry = value as Record<string, unknown>;
  return typeof entry.slug === "string" && typeof entry.savedAt === "number";
}

function parseSavedEntry(value: unknown): SavedEntry | undefined {
  const parsed = SavedEntrySchema.safeParse(value);
  return parsed.success ? parsed.data : undefined;
}

/**
 * Module-level caches of the parsed history and saved list: a listing page's
 * SaveButton column checks `isSaved` once per row, and a scroll handler calls
 * `recordProgress` every tick, so re-reading and re-parsing localStorage on
 * every call is wasted work. Every writer below refreshes these directly
 * (rather than merely invalidating them), so the very next read never
 * re-parses what the writer just produced. A `storage` listener invalidates
 * them on a cross-tab change, since another tab's writes bypass these.
 */
const EMPTY_HISTORY: readonly ReadingEntry[] = [];
const EMPTY_SAVED: readonly SavedEntry[] = [];
const EMPTY_SAVED_SLUGS: ReadonlySet<string> = new Set();

let historyCache: readonly ReadingEntry[] | null = null;
let savedCache: readonly SavedEntry[] | null = null;
let savedSlugSetCache: ReadonlySet<string> | null = null;
let readingDataClearVersion = 0;
let clearMarker: string | null = null;
const listeners = new Set<() => void>();

function notifyReadingStore(): void {
  for (const listener of listeners) {
    listener();
  }
}

export function subscribeReadingStore(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getServerReadingSnapshot(): null {
  return null;
}

export function getReadingDataClearVersion(): string {
  try {
    const marker = localStorage.getItem(CLEAR_KEY);
    if (marker !== clearMarker) {
      clearMarker = marker;
      historyCache = null;
      savedCache = null;
      savedSlugSetCache = null;
    }
  } catch {
    // The local version still records clears when storage is unavailable.
  }
  return `${readingDataClearVersion}:${clearMarker ?? ""}`;
}

function handleStorage({ key, storageArea }: StorageEvent): void {
  if (
    (key !== null &&
      key !== HISTORY_KEY &&
      key !== SAVED_KEY &&
      key !== CLEAR_KEY) ||
    (storageArea && storageArea !== window.localStorage)
  ) {
    return;
  }
  if (key !== SAVED_KEY) {
    historyCache = null;
  }
  if (key !== HISTORY_KEY) {
    savedCache = null;
    savedSlugSetCache = null;
  }
  notifyReadingStore();
}

if (typeof window !== "undefined") {
  window.addEventListener("storage", handleStorage);
}

/** Test-only: clears the module-level caches so the next read re-parses. */
export function resetReadingStoreCache(): void {
  historyCache = null;
  savedCache = null;
  savedSlugSetCache = null;
}

function readStoredHistory(): readonly ReadingEntry[] {
  const raw = localStorage.getItem(HISTORY_KEY);
  if (!raw) {
    return EMPTY_HISTORY;
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return EMPTY_HISTORY;
    }
    return parsed.flatMap((value: unknown) => {
      const entry = parseReadingEntry(value);
      return entry ? [entry] : [];
    });
  } catch {
    return EMPTY_HISTORY;
  }
}

/**
 * Reading history, most-recent-first. Returns `[]` when storage is
 * unavailable (private browsing) or the stored value is missing/corrupt.
 */
export function getHistory(): readonly ReadingEntry[] {
  if (historyCache) {
    return historyCache;
  }
  try {
    historyCache = readStoredHistory();
  } catch {
    historyCache = EMPTY_HISTORY;
  }
  return historyCache;
}

export function mergeReadingHistory(history: unknown): void {
  if (!Array.isArray(history)) {
    return;
  }
  const local = new Map(getHistory().map((entry) => [entry.slug, entry]));
  const additions = new Map<string, ReadingEntry>();
  const futureLimit = Date.now() + IMPORT_CLOCK_SKEW_MS;
  let localChanged = false;
  for (const value of history) {
    const imported = parseReadingEntry(value);
    if (!imported || imported.lastReadAt > futureLimit) {
      continue;
    }
    const entries = local.has(imported.slug) ? local : additions;
    const current = entries.get(imported.slug);
    const latest =
      !current || imported.lastReadAt > current.lastReadAt ? imported : current;
    const firstReadAt = Math.min(
      imported.firstReadAt,
      current?.firstReadAt ?? imported.firstReadAt
    );
    if (latest !== current || firstReadAt !== current.firstReadAt) {
      entries.set(imported.slug, { ...latest, firstReadAt });
      localChanged ||= entries === local;
    }
  }
  const compareReads = (left: ReadingEntry, right: ReadingEntry) =>
    right.lastReadAt - left.lastReadAt;
  const added = [...additions.values()]
    .sort(compareReads)
    .slice(0, Math.max(0, MAX_HISTORY - local.size));
  if (!(localChanged || added.length)) {
    return;
  }

  const merged = [...local.values(), ...added].sort(compareReads);
  localStorage.setItem(HISTORY_KEY, JSON.stringify(merged));
  historyCache = merged;
  notifyReadingStore();
}

/**
 * History for export, with one entry per slug even if local storage has duplicates.
 */
export function getHistoryForExport(): ReadingEntry[] {
  const entries = new Map<string, ReadingEntry>();
  for (const entry of getHistory()) {
    const current = entries.get(entry.slug);
    if (!current) {
      entries.set(entry.slug, entry);
      continue;
    }
    const latest = entry.lastReadAt > current.lastReadAt ? entry : current;
    entries.set(entry.slug, {
      ...latest,
      firstReadAt: Math.min(entry.firstReadAt, current.firstReadAt),
    });
  }
  return [...entries.values()].sort(
    (left, right) => right.lastReadAt - left.lastReadAt
  );
}

/** The saved list as the bundle schema accepts it, newest first. */
export function getSavedForExport(): SavedEntry[] {
  const seen = new Set<string>();
  return getSaved().flatMap((entry) => {
    const parsed = parseSavedEntry(entry);
    if (!parsed || seen.has(parsed.slug)) {
      return [];
    }
    seen.add(parsed.slug);
    return [parsed];
  });
}

/** A section the reader can resume, including older records with extra fields. */
export function getResumePosition(
  slug: string
): (ResumePosition & { hash: string }) | null {
  try {
    const saved = parseStoredJson(
      localStorage.getItem(perSlugKey(slug))
    ) as Partial<ResumePosition> | null;
    const position = ResumePositionSchema.safeParse({
      headingId: saved?.headingId,
      pct: saved?.pct,
    });
    if (
      position.success &&
      position.data.pct >= MIN_RECORD_PCT &&
      isResumable(position.data.pct)
    ) {
      return {
        ...position.data,
        hash: `#${encodeURIComponent(position.data.headingId)}`,
      };
    }
  } catch {
    // Storage can be unavailable, or a corrupt heading can fail URI encoding.
  }
  return null;
}

/** Per-slug resume positions written by the article reader, keyed by slug. */
export function getProgressForExport(): Record<string, ResumePosition> {
  const progress: Record<string, ResumePosition> = {};
  try {
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (!key?.startsWith(PER_SLUG_PREFIX)) {
        continue;
      }
      const slug = key.slice(PER_SLUG_PREFIX.length);
      const position = ResumePositionSchema.safeParse(
        parseStoredJson(localStorage.getItem(key))
      );
      if (ARTICLE_SLUG.test(slug) && position.success) {
        progress[slug] = position.data;
      }
    }
  } catch {
    // ignore storage errors (private mode)
  }
  return progress;
}

/** A corrupt row is skipped rather than ending the export loop. */
function parseStoredJson(raw: string | null): unknown {
  try {
    return JSON.parse(raw ?? "null");
  } catch {
    return null;
  }
}

/**
 * Merge an imported saved list: union by slug, keeping the newest `savedAt`.
 * Returns how many articles were newly saved.
 */
export function mergeSavedList(saved: unknown): number {
  if (!Array.isArray(saved)) {
    return 0;
  }
  const local = new Map(getSaved().map((entry) => [entry.slug, entry]));
  const futureLimit = Date.now() + IMPORT_CLOCK_SKEW_MS;
  let added = 0;
  let changed = false;
  for (const value of saved) {
    const imported = parseSavedEntry(value);
    if (!imported || imported.savedAt > futureLimit) {
      continue;
    }
    const current = local.get(imported.slug);
    if (!current || imported.savedAt > current.savedAt) {
      local.set(imported.slug, imported);
      changed = true;
      added += Number(!current);
    }
  }
  if (!changed) {
    return 0;
  }
  const merged = [...local.values()].sort(
    (left, right) => right.savedAt - left.savedAt
  );
  localStorage.setItem(SAVED_KEY, JSON.stringify(merged));
  savedCache = merged;
  savedSlugSetCache = new Set(merged.map((entry) => entry.slug));
  notifyReadingStore();
  return added;
}

/**
 * Merge imported resume positions. A position carries no timestamp, so the
 * local one always wins; only slugs without a local position are added.
 * Returns how many were added.
 */
export function mergeReadingProgress(progress: unknown): number {
  if (typeof progress !== "object" || progress === null) {
    return 0;
  }
  const local = getProgressForExport();
  let added = 0;
  for (const [slug, value] of Object.entries(progress)) {
    const position = ResumePositionSchema.safeParse(value);
    if (
      !(ARTICLE_SLUG.test(slug) && position.success) ||
      Object.hasOwn(local, slug)
    ) {
      continue;
    }
    localStorage.setItem(perSlugKey(slug), JSON.stringify(position.data));
    added += 1;
  }
  return added;
}

/**
 * Record (or refresh) a read once it crosses the meaningful-read threshold:
 * moves the slug to the front, updates its last-read time and progress, and
 * caps the list at the 50 most recent — evicting older entries and dropping
 * their per-slug resume state along with them. One pass finds and drops the
 * existing entry (if any), then an unshift + splice re-caps in place. Below-
 * threshold scrolls and any storage error are silently ignored, so a reader
 * in private browsing sees no failure.
 */
export function recordProgress(slug: string, pct: number): void {
  if (pct < MIN_RECORD_PCT) {
    return;
  }
  const now = Date.now();
  const history = getHistory();
  let firstReadAt = now;
  const withoutSlug: ReadingEntry[] = [];
  for (const entry of history) {
    if (entry.slug === slug) {
      ({ firstReadAt } = entry);
    } else {
      withoutSlug.push(entry);
    }
  }
  withoutSlug.unshift({
    slug,
    pct,
    lastReadAt: Math.max(now, firstReadAt),
    firstReadAt,
  });
  const evicted = withoutSlug.splice(MAX_HISTORY);
  historyCache = withoutSlug;
  try {
    for (const entry of evicted) {
      localStorage.removeItem(perSlugKey(entry.slug));
    }
    localStorage.setItem(HISTORY_KEY, JSON.stringify(withoutSlug));
  } catch {
    // ignore storage errors (quota / private mode)
  }
  notifyReadingStore();
}

/** What `removeFromHistory` took away: enough to put it back. */
export interface RemovedReading {
  entry: ReadingEntry;
  /** The raw stored resume position for the slug, or null when there was none. */
  resume: string | null;
}

/**
 * Forget a single read: drop it from the history index and delete its per-slug
 * resume state. Backs both the per-row "remove" control and the "dismiss" on a
 * no-longer-available tombstone. Storage errors are silently ignored.
 *
 * Returns what was taken away — the history entry and its raw stored resume
 * position (or `null` for an unknown slug) — so the caller can offer an undo.
 */
export function removeFromHistory(slug: string): RemovedReading | null {
  const history = getHistory();
  const current = history.find((entry) => entry.slug === slug);
  const next = history.filter((entry) => entry.slug !== slug);
  historyCache = next;
  let resume: string | null = null;
  try {
    resume = localStorage.getItem(perSlugKey(slug));
    localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
    localStorage.removeItem(perSlugKey(slug));
  } catch {
    // ignore storage errors (quota / private mode)
  }
  notifyReadingStore();
  return current ? { entry: current, resume } : null;
}

/**
 * Put back a read that `removeFromHistory` took away, restoring its resume
 * position when the reader hasn't rewritten it since. A no-op when the slug is
 * in history again (the reader re-opened the article), so the newer entry wins,
 * or when the cap pushes the entry back out before it can land: the cut
 * entries' resume keys are dropped with them, like `recordProgress` does.
 * Storage errors are silently ignored, like the other writers.
 */
export function restoreReading(removed: RemovedReading): void {
  const { entry, resume } = removed;
  const previous = getHistory();
  let current = previous;
  let canPersist = false;
  try {
    // Another tab may have written history before its storage event arrives.
    current = readStoredHistory();
    canPersist = true;
  } catch {
    // Keep the undo in memory when the stored history cannot be read.
  }
  const compareReads = (left: ReadingEntry, right: ReadingEntry) =>
    right.lastReadAt - left.lastReadAt;
  const alreadyPresent = current.some((read) => read.slug === entry.slug);
  const candidates = alreadyPresent
    ? current
    : [...current, entry].sort(compareReads);
  const next = candidates.slice(0, MAX_HISTORY);
  const restored =
    !alreadyPresent && next.some((read) => read.slug === entry.slug);
  historyCache = restored ? next : current;
  if (restored && canPersist) {
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
      for (const dropped of candidates.slice(MAX_HISTORY)) {
        localStorage.removeItem(perSlugKey(dropped.slug));
      }
      if (
        resume !== null &&
        localStorage.getItem(perSlugKey(entry.slug)) === null
      ) {
        localStorage.setItem(perSlugKey(entry.slug), resume);
      }
    } catch {
      // ignore storage errors (quota / private mode)
    }
  }
  if (historyCache !== previous) {
    notifyReadingStore();
  }
}

/* ── save-for-later (deliberate, uncapped, separate from history) ── */

/**
 * The save-for-later list, newest-saved first. Uncapped — only the reader
 * trims it by unsaving. Returns `[]` when storage is unavailable or corrupt.
 */
export function getSaved(): readonly SavedEntry[] {
  if (savedCache) {
    return savedCache;
  }
  try {
    const raw = localStorage.getItem(SAVED_KEY);
    if (!raw) {
      savedCache = EMPTY_SAVED;
      return savedCache;
    }
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      savedCache = EMPTY_SAVED;
      return savedCache;
    }
    savedCache = parsed.filter(isSavedEntry);
  } catch {
    savedCache = EMPTY_SAVED;
  }
  return savedCache;
}

/** `getSaved()`'s slugs as a Set, for O(1) membership checks (`isSaved`). */
export function getSavedSlugSet(): ReadonlySet<string> {
  if (!savedSlugSetCache) {
    const saved = getSaved();
    savedSlugSetCache =
      saved.length > 0
        ? new Set(saved.map((entry) => entry.slug))
        : EMPTY_SAVED_SLUGS;
  }
  return savedSlugSetCache;
}

/** Whether `slug` is currently saved for later. */
export function isSaved(slug: string): boolean {
  return getSavedSlugSet().has(slug);
}

/**
 * Toggle `slug`'s saved state, persisting the change, and return the new state
 * (`true` if it is now saved). Saving moves it to the front; the list is never
 * auto-trimmed. Storage errors are swallowed; the returned state (and cache)
 * still reflect the intended toggle so the control stays responsive.
 */
export function toggleSave(slug: string): boolean {
  const saved = getSaved();
  const wasSaved = saved.some((entry) => entry.slug === slug);
  const next = wasSaved
    ? saved.filter((entry) => entry.slug !== slug)
    : [{ slug, savedAt: Date.now() }, ...saved];
  savedCache = next;
  savedSlugSetCache = new Set(next.map((entry) => entry.slug));
  try {
    localStorage.setItem(SAVED_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors (quota / private mode)
  }
  notifyReadingStore();
  return !wasSaved;
}

/* ── wipe everything (privacy / fresh start) ── */

/**
 * Erase all reading state from this browser: the history index, the saved
 * list, and every per-slug resume entry. After this the Shelf is empty and
 * in-article resume chips no longer appear (they read the same per-slug keys).
 * Storage errors are silently ignored.
 */
export function clearReadingData(): void {
  readingDataClearVersion += 1;
  historyCache = EMPTY_HISTORY;
  savedCache = EMPTY_SAVED;
  savedSlugSetCache = EMPTY_SAVED_SLUGS;
  try {
    localStorage.removeItem(HISTORY_KEY);
    localStorage.removeItem(SAVED_KEY);
    // Collect per-slug keys first — removing during iteration shifts indices.
    const perSlugKeys: string[] = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (key?.startsWith(PER_SLUG_PREFIX)) {
        perSlugKeys.push(key);
      }
    }
    for (const key of perSlugKeys) {
      localStorage.removeItem(key);
    }
  } catch {
    // ignore storage errors (quota / private mode)
  }
  try {
    const marker = `${Date.now()}:${Math.random()}`;
    localStorage.setItem(CLEAR_KEY, marker);
    clearMarker = marker;
  } catch {
    // Other tabs cannot observe the clear when storage is unavailable.
  }
  notifyReadingStore();
}
