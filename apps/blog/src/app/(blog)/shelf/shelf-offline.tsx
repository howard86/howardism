"use client";

import { Button } from "@ui-sdk/react/button";
import type { ChangeEvent } from "react";
import { useCallback, useState, useSyncExternalStore } from "react";

import {
  importOfflineBundle,
  OFFLINE_ACTION_CLASS,
  OFFLINE_CRYPTO_REQUIRED,
  offlineImportError,
  offlineUpdateMessage,
  requestOfflinePersistence,
  useOfflineCryptoSupport,
} from "@/components/offline-actions";
import { exportOffline, listOffline } from "@/lib/offline-store";
import { OFFLINE_EVENT } from "@/lib/offline-worker";
import { getHistory } from "@/lib/reading-store";
import { useShelfManifest } from "@/lib/shelf-manifest";

import { ArchivedBadge } from "./shelf-article-row";

type OfflineEntries = Awaited<ReturnType<typeof listOffline>>;
interface OfflineSnapshot {
  entries: OfflineEntries | null;
  failed: boolean;
  syncMessage: string;
}

const INITIAL: OfflineSnapshot = {
  entries: null,
  failed: false,
  syncMessage: "",
};
let snapshot = INITIAL;
let latestRequest = 0;
const listeners = new Set<() => void>();

function publish(next: OfflineSnapshot): void {
  snapshot = next;
  for (const listener of listeners) {
    listener();
  }
}

function refreshOfflineList(): void {
  latestRequest += 1;
  const request = latestRequest;
  listOffline()
    .then((entries) => {
      if (request === latestRequest) {
        publish({ ...snapshot, entries, failed: false });
      }
    })
    .catch(() => {
      if (request === latestRequest) {
        publish({ ...snapshot, failed: true });
      }
    });
}

function offlineChanged(event: Event): void {
  const detail: unknown = (event as CustomEvent<unknown>).detail;
  const count =
    typeof detail === "object" && detail !== null && "updated" in detail
      ? detail.updated
      : undefined;
  if (typeof count === "number" && Number.isSafeInteger(count) && count > 0) {
    publish({ ...snapshot, syncMessage: offlineUpdateMessage(count) });
  }
  refreshOfflineList();
}

const subscribeInactive = () => () => undefined;

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (listeners.size === 1) {
    window.addEventListener(OFFLINE_EVENT, offlineChanged);
    refreshOfflineList();
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      window.removeEventListener(OFFLINE_EVENT, offlineChanged);
      latestRequest += 1;
      snapshot = INITIAL;
    }
  };
}

function downloadShelf(blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "shelf.howardism";
  try {
    link.click();
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}

export function ShelfOffline({ trailingSlash }: { trailingSlash: boolean }) {
  const cryptoSupported = useOfflineCryptoSupport();
  const { entries, failed, syncMessage } = useSyncExternalStore(
    cryptoSupported ? subscribe : subscribeInactive,
    () => snapshot,
    () => INITIAL
  );
  const manifest = useShelfManifest(Boolean(entries?.length));
  const [busy, setBusy] = useState(false);
  const [includeHistory, setIncludeHistory] = useState(true);
  const [message, setMessage] = useState("");
  const status = cryptoSupported === false ? OFFLINE_CRYPTO_REQUIRED : message;

  const changeIncludeHistory = useCallback(
    (event: ChangeEvent<HTMLInputElement>) => {
      setIncludeHistory(event.currentTarget.checked);
    },
    []
  );

  const importFile = useCallback(
    async (event: ChangeEvent<HTMLInputElement>) => {
      const file = event.currentTarget.files?.[0];
      event.currentTarget.value = "";
      if (!file) {
        return;
      }
      setBusy(true);
      setMessage("Importing offline bundle…");
      try {
        requestOfflinePersistence();
        setMessage(await importOfflineBundle(file));
      } catch (error) {
        setMessage(offlineImportError(error));
      } finally {
        setBusy(false);
      }
    },
    []
  );

  const exportFile = useCallback(async () => {
    setBusy(true);
    setMessage("Preparing offline bundle…");
    try {
      downloadShelf(await exportOffline(includeHistory ? getHistory() : []));
      setMessage("Shelf bundle ready to download.");
    } catch (error) {
      const missingManifest =
        error instanceof Error &&
        error.message === "No signed offline manifest available to export";
      setMessage(
        missingManifest
          ? "Save an article offline before exporting your shelf."
          : "Could not export your shelf."
      );
    } finally {
      setBusy(false);
    }
  }, [includeHistory]);

  return (
    <section
      aria-label="Offline reading"
      className="border-border mt-9 border-t pt-6"
      id="offline-reading"
    >
      <h2 className="font-display text-foreground text-2xl font-medium">
        Offline reading
      </h2>
      <p
        className="text-muted-foreground mt-2 text-sm"
        id="shelf-export-history-description"
      >
        Reading history includes which articles you read, when you first and
        last read them, and how far you got.
      </p>
      <label className="text-foreground-subtle mt-3 flex w-fit items-center gap-2 text-sm">
        <input
          aria-describedby="shelf-export-history-description"
          checked={includeHistory}
          className="accent-brand"
          disabled={busy || cryptoSupported !== true}
          onChange={changeIncludeHistory}
          type="checkbox"
        />
        Include reading history
      </label>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <Button
          className={OFFLINE_ACTION_CLASS}
          data-appearance="editorial"
          disabled={busy || cryptoSupported !== true}
          onClick={exportFile}
        >
          Export shelf
        </Button>
        <label className="text-foreground-subtle flex max-w-full flex-wrap items-center gap-2 font-mono text-[10.5px] tracking-[0.12em] uppercase">
          Import .howardism
          <input
            accept=".howardism"
            className="text-muted-foreground file:border-border file:text-foreground-subtle hover:file:border-brand hover:file:text-brand max-w-full font-mono text-[10.5px] file:mr-2 file:rounded-full file:border file:px-3 file:py-1.5 file:tracking-[0.12em] file:uppercase disabled:opacity-60"
            disabled={busy || cryptoSupported !== true}
            onChange={importFile}
            type="file"
          />
        </label>
      </div>
      <p
        aria-atomic="true"
        className="text-foreground-subtle mt-2 font-mono text-xs empty:m-0"
        role="status"
      >
        {status}
      </p>
      <p
        aria-atomic="true"
        className="text-foreground-subtle mt-2 font-mono text-xs empty:m-0"
        role="status"
      >
        {syncMessage}
      </p>
      {failed ? (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <p className="text-muted-foreground text-sm" role="status">
            Could not load offline articles.
          </p>
          <Button
            className={OFFLINE_ACTION_CLASS}
            data-appearance="editorial"
            onClick={refreshOfflineList}
          >
            Try again
          </Button>
        </div>
      ) : null}
      {!failed && entries?.length === 0 && (
        <p className="text-muted-foreground mt-3 text-sm">
          No articles saved offline yet.
        </p>
      )}
      {entries && entries.length > 0 && (
        <ul className="mt-3">
          {entries.map(({ archived, slug }) => {
            const article =
              manifest.status === "ready"
                ? manifest.entries.get(slug)
                : undefined;
            const href = `/articles/${encodeURIComponent(slug)}${trailingSlash ? "/" : ""}`;
            return (
              <li
                className="border-border flex items-baseline gap-3 border-t py-2.5"
                key={slug}
              >
                <a
                  className="font-display text-foreground hover:text-brand text-base transition-colors"
                  href={href}
                >
                  {article?.title ?? slug}
                </a>
                {archived || article?.archived ? <ArchivedBadge /> : null}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
