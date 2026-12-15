"use client";

import { DOMAIN_PAGE_BY_MOC } from "@howardism/article-contract";
import Link from "next/link";
import { useSyncExternalStore } from "react";

import { offlineKeys } from "@/lib/offline-keys";
import { listOffline } from "@/lib/offline-store";
import { OFFLINE_EVENT } from "@/lib/offline-worker";

const STATUS_CLASS = "text-muted-foreground min-w-0 text-sm leading-relaxed";
const listeners = new Set<() => void>();
let snapshot: ReadonlySet<string> | null | undefined;
let offlineRequest = 0;

async function refresh(): Promise<void> {
  offlineRequest += 1;
  const request = offlineRequest;
  const saved = await listOffline({ canonicalMaps: true }).then(
    (entries) => new Set(entries.map(({ slug }) => slug)),
    () => null
  );
  if (request === offlineRequest) {
    snapshot = saved;
    for (const listener of listeners) {
      listener();
    }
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
      snapshot = undefined;
    }
  };
}

const subscribeInactive = () => () => undefined;
const getEmptySnapshot = () => undefined;
const getSnapshot = () => snapshot;

export function EditionStatus({
  no,
  slugs,
  titles,
}: {
  no: number;
  slugs: readonly string[];
  titles?: Readonly<Record<string, string>>;
}) {
  const signed = Object.keys(offlineKeys).length > 0;
  const enabled = signed && slugs.length > 0;
  const saved = useSyncExternalStore(
    enabled ? subscribe : subscribeInactive,
    enabled ? getSnapshot : getEmptySnapshot,
    getEmptySnapshot
  );
  if (saved === null) {
    return (
      <p className={STATUS_CLASS} role="status">
        Issue {no} · Offline status unavailable
      </p>
    );
  }

  if (!saved) {
    return null;
  }

  const missing = slugs.filter((slug) => !saved.has(slug));
  const count =
    missing.length === 0
      ? `Issue ${no} · On this device`
      : `Issue ${no} · ${slugs.length - missing.length}/${slugs.length} on this device`;
  if (missing.length === 0) {
    return <p className={STATUS_CLASS}>{count}</p>;
  }

  return (
    <details className={STATUS_CLASS}>
      <summary className="hover:text-foreground cursor-pointer py-2 transition-colors">
        {count}
      </summary>
      <ul aria-label={`Missing articles for Issue ${no}`} className="mt-2">
        {missing.map((slug) => (
          <li key={slug}>
            <Link
              className="hover:text-foreground inline-block py-2 wrap-anywhere underline underline-offset-2 transition-colors"
              href={DOMAIN_PAGE_BY_MOC.get(slug) ?? `/articles/${slug}`}
              prefetch={false}
            >
              {titles?.[slug] ?? slug}
            </Link>
          </li>
        ))}
      </ul>
    </details>
  );
}
