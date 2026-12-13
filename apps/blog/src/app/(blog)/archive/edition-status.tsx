"use client";

import { DOMAIN_PAGE_BY_MOC } from "@howardism/article-contract";
import Link from "next/link";
import { useMemo, useSyncExternalStore } from "react";

import { offlineKeys } from "@/lib/offline-keys";
import { listOffline } from "@/lib/offline-store";
import { OFFLINE_EVENT } from "@/lib/offline-worker";

import { requestEdition, useEditionManifest } from "./edition-manifest";

const STATUS_CLASS = "text-foreground-subtle font-mono text-xs";
const listeners = new Set<() => void>();
let snapshot: ReadonlySet<string> | null | undefined;
let offlineRequest = 0;

async function refresh(): Promise<void> {
  requestEdition();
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

export function EditionStatus({ no }: { no: number }) {
  const signed = Object.keys(offlineKeys).length > 0;
  const edition = useEditionManifest(signed);
  const issue = edition?.releases.find((release) => release.no === no);
  const slugs = useMemo(
    () => issue && [...new Set([...issue.new, ...issue.revised])],
    [issue]
  );
  const saved = useSyncExternalStore(
    signed ? subscribe : subscribeInactive,
    signed ? getSnapshot : getEmptySnapshot,
    getEmptySnapshot
  );
  if (edition === null || (issue && saved === null)) {
    return (
      <p className={STATUS_CLASS} role="status">
        Issue {no} · Offline status unavailable
      </p>
    );
  }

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
              href={DOMAIN_PAGE_BY_MOC.get(slug) ?? `/articles/${slug}`}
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
