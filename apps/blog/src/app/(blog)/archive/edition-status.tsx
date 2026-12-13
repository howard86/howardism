"use client";

import { EditionManifestSchema } from "@howardism/article-contract/manifests/edition";
import Link from "next/link";
import { useSyncExternalStore } from "react";

import { offlineKeys } from "@/lib/offline-keys";
import { listOffline } from "@/lib/offline-store";
import { OFFLINE_EVENT } from "@/lib/offline-worker";

interface EditionSnapshot {
  issues?: ReadonlyMap<number, readonly string[]> | null;
  saved?: ReadonlySet<string> | null;
}

const EMPTY: EditionSnapshot = {};
const STATUS_CLASS = "text-foreground-subtle font-mono text-xs";
const listeners = new Set<() => void>();
let snapshot = EMPTY;
let manifestRequest: Promise<void> | undefined;
let offlineRequest = 0;

function publish(update: EditionSnapshot): void {
  snapshot = { ...snapshot, ...update };
  for (const listener of listeners) {
    listener();
  }
}

async function loadIssues() {
  const response = await fetch("/edition.json", { mode: "same-origin" });
  if (!response.ok) {
    throw new Error(`Edition manifest request failed (${response.status})`);
  }
  const { releases } = EditionManifestSchema.parse(await response.json());
  return new Map(
    releases.map(({ no, new: added, revised }) => [
      no,
      [...new Set([...added, ...revised])],
    ])
  );
}

function loadManifest(): void {
  const request = loadIssues().then(
    (issues) => {
      if (request === manifestRequest) {
        publish({ issues });
      }
    },
    () => {
      if (request === manifestRequest) {
        manifestRequest = undefined;
        publish({ issues: null });
      }
    }
  );
  manifestRequest = request;
}

async function refresh(): Promise<void> {
  if (!manifestRequest) {
    loadManifest();
  }
  offlineRequest += 1;
  const request = offlineRequest;
  const saved = await listOffline().then(
    (entries) => new Set(entries.map(({ slug }) => slug)),
    () => null
  );
  if (request === offlineRequest) {
    publish({ saved });
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (listeners.size === 1) {
    window.addEventListener(OFFLINE_EVENT, refresh);
    window.addEventListener("online", refresh);
    refresh();
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      window.removeEventListener(OFFLINE_EVENT, refresh);
      window.removeEventListener("online", refresh);
      offlineRequest += 1;
      snapshot = { issues: snapshot.issues };
    }
  };
}

const subscribeInactive = () => () => undefined;
const getEmptySnapshot = () => EMPTY;
const getSnapshot = () => snapshot;

export function resetEditionStatusCache(): void {
  manifestRequest = undefined;
  snapshot = EMPTY;
}

export function EditionStatus({ no }: { no: number }) {
  const signed = Object.keys(offlineKeys).length > 0;
  const { issues, saved } = useSyncExternalStore(
    signed ? subscribe : subscribeInactive,
    signed ? getSnapshot : getEmptySnapshot,
    getEmptySnapshot
  );
  if (issues === null || (issues?.has(no) && saved === null)) {
    return (
      <p className={STATUS_CLASS} role="status">
        Issue {no} · Offline status unavailable
      </p>
    );
  }

  const slugs = issues?.get(no);
  if (!(slugs && saved)) {
    return null;
  }

  const missing = slugs.filter((slug) => !saved.has(slug));
  const count = `Issue ${no} · ${slugs.length - missing.length}/${slugs.length} saved offline`;
  if (missing.length === 0) {
    return <p className={STATUS_CLASS}>{count}</p>;
  }

  return (
    <details className={STATUS_CLASS}>
      <summary className="hover:text-brand cursor-pointer transition-colors">
        {count}
      </summary>
      <ul aria-label={`Missing articles for Issue ${no}`} className="mt-2">
        {missing.map((slug) => (
          <li key={slug}>
            <Link
              className="hover:text-brand underline underline-offset-2 transition-colors"
              href={`/articles/${slug}`}
              prefetch={false}
            >
              {slug}
            </Link>
          </li>
        ))}
      </ul>
    </details>
  );
}
