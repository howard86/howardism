import { useSyncExternalStore } from "react";

import { OFFLINE_EVENT } from "@/lib/offline-worker";

import type { ShelfManifestEntry } from "./shelf-rows";

export interface StorageStatus {
  /** True when the browser promised not to clear this site's storage. */
  persisted: boolean | null;
  /** Bytes the whole site uses, from navigator.storage.estimate(). */
  usage: number | null;
}

interface OfflineIssueGroup<T> {
  articles: T[];
  /** Issue number, or null for articles outside every known issue. */
  no: number | null;
  /** Articles of this issue that can open offline. */
  saved: number;
  total: number;
}

const SIZE_UNITS = ["B", "KB", "MB", "GB", "TB"];
const SIZE_FORMAT = new Intl.NumberFormat("en", { maximumFractionDigits: 1 });
const UNKNOWN: StorageStatus = { persisted: null, usage: null };
const DISMISSED_KEY = "howardism:offline-banner-dismissed";

export function formatBytes(bytes: number): string {
  if (!(Number.isFinite(bytes) && bytes > 0)) {
    return "0 B";
  }
  const unit = Math.min(
    Math.floor(Math.log10(bytes) / 3),
    SIZE_UNITS.length - 1
  );
  return `${SIZE_FORMAT.format(bytes / 1000 ** unit)} ${SIZE_UNITS[unit]}`;
}

/**
 * Include each saved article in every issue that published or revised it.
 */
export function groupByIssue<
  T extends { issue?: number; redirectOnly?: true; slug: string },
>(
  articles: readonly T[],
  manifest: ReadonlyMap<string, ShelfManifestEntry> | undefined
): OfflineIssueGroup<T>[] {
  const currentMembers = new Map<number, Set<string>>();
  for (const { archived, issues, slug } of manifest?.values() ?? []) {
    if (archived) {
      continue;
    }
    for (const no of issues ?? []) {
      const members = currentMembers.get(no) ?? new Set<string>();
      members.add(slug);
      currentMembers.set(no, members);
    }
  }
  const byIssue = new Map<number, T[]>();
  const other: T[] = [];
  for (const article of articles) {
    const issues = new Set(manifest?.get(article.slug)?.issues);
    if (article.issue !== undefined) {
      issues.add(article.issue);
    }
    if (issues.size === 0) {
      other.push(article);
      continue;
    }
    for (const no of issues) {
      const group = byIssue.get(no) ?? [];
      group.push(article);
      byIssue.set(no, group);
    }
  }
  const groups: OfflineIssueGroup<T>[] = [...byIssue]
    .sort(([left], [right]) => right - left)
    .map(([no, group]) => ({
      articles: group,
      no,
      saved: group.filter(({ redirectOnly }) => !redirectOnly).length,
      // Include historical members in the total while they are on this device.
      total: new Set([
        ...(currentMembers.get(no) ?? []),
        ...group.map(({ slug }) => slug),
      ]).size,
    }));
  if (other.length > 0) {
    groups.push({
      articles: other,
      no: null,
      saved: other.filter(({ redirectOnly }) => !redirectOnly).length,
      total: other.length,
    });
  }
  return groups;
}

// --- storage estimate and persistence -------------------------------------

const listeners = new Set<() => void>();
let status = UNKNOWN;
let request = 0;

function publish(next: StorageStatus): void {
  if (next.persisted === status.persisted && next.usage === status.usage) {
    return;
  }
  status = next;
  for (const listener of listeners) {
    listener();
  }
}

function refresh(): void {
  request += 1;
  const current = request;
  const { storage } = navigator;
  Promise.all([
    Promise.resolve()
      .then(() => storage?.persisted?.())
      .then(
        (persisted) => (typeof persisted === "boolean" ? persisted : null),
        () => null
      ),
    Promise.resolve()
      .then(() => storage?.estimate?.())
      .then(
        (estimate) =>
          typeof estimate?.usage === "number" ? estimate.usage : null,
        () => null
      ),
  ]).then(([persisted, usage]) => {
    if (current === request) {
      publish({ persisted, usage });
    }
  });
}

export function requestOfflinePersistence(): void {
  const refreshIfSubscribed = () => {
    if (listeners.size > 0) {
      refresh();
    }
  };
  navigator.storage?.persist?.().then(refreshIfSubscribed, refreshIfSubscribed);
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (listeners.size === 1) {
    window.addEventListener(OFFLINE_EVENT, refresh);
    refresh();
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      window.removeEventListener(OFFLINE_EVENT, refresh);
      request += 1;
      status = UNKNOWN;
    }
  };
}

const subscribeInactive = () => () => undefined;
const getStatus = () => status;
const getUnknown = () => UNKNOWN;

export function useStorageStatus(active: boolean): StorageStatus {
  return useSyncExternalStore(
    active ? subscribe : subscribeInactive,
    active ? getStatus : getUnknown,
    getUnknown
  );
}

// --- session-scoped banner dismissal --------------------------------------

const dismissListeners = new Set<() => void>();
let dismissedInMemory = false;

function readDismissed(): boolean {
  try {
    return dismissedInMemory || sessionStorage.getItem(DISMISSED_KEY) === "1";
  } catch {
    return dismissedInMemory;
  }
}

export function dismissStorageBanner(): void {
  dismissedInMemory = true;
  try {
    sessionStorage.setItem(DISMISSED_KEY, "1");
  } catch {
    // Dismissal then lasts until the page unloads.
  }
  for (const listener of dismissListeners) {
    listener();
  }
}

function subscribeDismissed(listener: () => void): () => void {
  dismissListeners.add(listener);
  return () => {
    dismissListeners.delete(listener);
  };
}

export function useStorageBannerDismissed(): boolean {
  return useSyncExternalStore(subscribeDismissed, readDismissed, () => true);
}

/** Test-only: clears module-level state. */
export function resetStorageStatus(): void {
  request += 1;
  status = UNKNOWN;
  dismissedInMemory = false;
  try {
    sessionStorage.removeItem(DISMISSED_KEY);
  } catch {
    // Nothing to clear.
  }
}
