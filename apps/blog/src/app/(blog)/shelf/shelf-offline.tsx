"use client";

import { Button } from "@ui-sdk/react/button";
import Link from "next/link";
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
import { requestShelfManifest, useShelfManifest } from "@/lib/shelf-manifest";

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
  const [busy, setBusy] = useState(false);
  const [includeHistory, setIncludeHistory] = useState(true);
  const [importStatus, setImportStatus] = useState("");
  const [exportStatus, setExportStatus] = useState("");
  const status =
    cryptoSupported === false ? OFFLINE_CRYPTO_REQUIRED : importStatus;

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
      setExportStatus("");
      setImportStatus("Importing offline bundle…");
      try {
        requestOfflinePersistence();
        setImportStatus(await importOfflineBundle(file));
      } catch (error) {
        setImportStatus(offlineImportError(error));
      } finally {
        setBusy(false);
      }
    },
    []
  );

  const exportFile = useCallback(async () => {
    setBusy(true);
    setImportStatus("");
    setExportStatus("Preparing offline bundle…");
    try {
      downloadShelf(await exportOffline(includeHistory ? getHistory() : []));
      setExportStatus("Shelf bundle ready to download.");
    } catch (error) {
      const missingManifest =
        error instanceof Error &&
        error.message === "No signed offline manifest available to export";
      setExportStatus(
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
      className="border-foreground mt-9 scroll-mt-20 border-t pt-6"
      id="offline-reading"
    >
      <h2 className="font-display text-foreground text-2xl font-medium">
        Offline reading
      </h2>
      <div className="mt-4 grid gap-6 sm:grid-cols-2 sm:gap-10">
        <div>
          <h3 className="font-display text-xl">Add articles to this browser</h3>
          <p className="text-muted-foreground mt-2 max-w-[60ch] text-sm leading-relaxed">
            Choose a file from the{" "}
            <Link
              className="text-foreground underline underline-offset-4"
              href="/archive#downloads"
            >
              release archive
            </Link>{" "}
            or another shelf. Articles stay on this device. Newer copies are
            kept.
          </p>
          <label className="bg-foreground text-background hover:bg-muted-foreground focus-within:outline-ring has-disabled:bg-muted-foreground relative mt-4 inline-flex min-h-11 cursor-pointer items-center rounded-full px-5 py-2 text-sm font-medium focus-within:outline-2 focus-within:outline-offset-4 has-disabled:cursor-not-allowed">
            Import .howardism
            <input
              accept=".howardism"
              className="sr-only"
              disabled={busy || cryptoSupported !== true}
              onChange={importFile}
              type="file"
            />
          </label>
          <p
            aria-atomic="true"
            className="text-foreground mt-3 text-sm font-medium empty:m-0"
            role="status"
          >
            {status}
          </p>
        </div>
        <div className="border-border border-t pt-5 sm:border-t-0 sm:border-l sm:pt-0 sm:pl-8">
          <h3 className="font-display text-xl">Take a copy with you</h3>
          <p className="text-muted-foreground mt-2 max-w-[60ch] text-sm leading-relaxed">
            Export your offline articles as a .howardism file for another
            browser.
          </p>
          <label className="mt-2 flex w-fit cursor-pointer items-center gap-2 py-2 text-sm font-medium">
            <input
              aria-describedby="shelf-export-history-description"
              checked={includeHistory}
              className="accent-foreground size-4"
              disabled={busy || cryptoSupported !== true}
              onChange={changeIncludeHistory}
              type="checkbox"
            />
            Include reading history
          </label>
          <p
            className="text-muted-foreground max-w-[60ch] text-sm leading-relaxed"
            id="shelf-export-history-description"
          >
            Reading history includes which articles you read, when you first and
            last read them, and how far you got.
          </p>
          <Button
            className={`${OFFLINE_ACTION_CLASS} mt-4`}
            data-appearance="editorial"
            disabled={busy || cryptoSupported !== true || entries?.length === 0}
            onClick={exportFile}
          >
            Export shelf
          </Button>
          <p
            aria-atomic="true"
            className="text-foreground mt-3 text-sm font-medium empty:m-0"
            role="status"
          >
            {exportStatus}
          </p>
        </div>
      </div>
      <p
        aria-atomic="true"
        className="text-muted-foreground mt-2 text-sm empty:m-0"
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
      {!(failed || entries) && cryptoSupported !== false && (
        <p className="text-muted-foreground mt-4 text-sm" role="status">
          Loading offline articles…
        </p>
      )}
      {!failed && entries?.length === 0 && (
        <p className="text-muted-foreground mt-3 text-sm">
          No articles saved offline yet.
        </p>
      )}
      {entries && entries.length > 0 && (
        <OfflineArticles entries={entries} trailingSlash={trailingSlash} />
      )}
    </section>
  );
}

function OfflineArticles({
  entries,
  trailingSlash,
}: {
  entries: OfflineEntries;
  trailingSlash: boolean;
}) {
  const manifest = useShelfManifest(true);
  const [query, setQuery] = useState("");
  const changeQuery = useCallback((event: ChangeEvent<HTMLInputElement>) => {
    setQuery(event.currentTarget.value);
  }, []);
  const clearQuery = useCallback(() => setQuery(""), []);
  const search = query.trim().toLowerCase();
  const articles = entries
    .map(({ archived, slug }) => {
      const article =
        manifest.status === "ready" ? manifest.entries.get(slug) : undefined;
      return {
        archived: archived || article?.archived,
        slug,
        title: article?.title ?? slug,
      };
    })
    .filter(({ title, slug }) =>
      `${title} ${slug}`.toLowerCase().includes(search)
    );
  return (
    <div className="border-border mt-7 border-t pt-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="font-display text-xl">
          {entries.length} {entries.length === 1 ? "article" : "articles"} on
          this device
        </h3>
        <input
          aria-label="Search offline articles"
          className="border-muted-foreground placeholder:text-muted-foreground min-h-11 w-full rounded-full border bg-transparent px-4 py-2 text-base sm:w-72"
          onChange={changeQuery}
          placeholder="Search offline articles"
          type="search"
          value={query}
        />
      </div>
      {manifest.status === "error" && (
        <p className="text-muted-foreground mt-3 text-sm" role="status">
          Showing article addresses.{" "}
          <button
            className="cursor-pointer py-2 underline"
            onClick={requestShelfManifest}
            type="button"
          >
            Retry titles
          </button>
        </p>
      )}
      {articles.length === 0 ? (
        <p className="mt-3 text-sm" role="status">
          No matching offline articles.{" "}
          <button
            className="cursor-pointer py-2 underline"
            onClick={clearQuery}
            type="button"
          >
            Clear search
          </button>
        </p>
      ) : (
        <ul className="mt-3">
          {articles.map(({ archived, slug, title }) => {
            const href = `/articles/${encodeURIComponent(slug)}${trailingSlash ? "/" : ""}`;
            return (
              <li
                className="border-border flex items-baseline gap-3 border-t"
                key={slug}
              >
                <a
                  className="font-display text-foreground min-w-0 grow py-3 text-base wrap-anywhere transition-colors hover:underline"
                  href={href}
                >
                  {title}
                </a>
                {archived ? <ArchivedBadge /> : null}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
