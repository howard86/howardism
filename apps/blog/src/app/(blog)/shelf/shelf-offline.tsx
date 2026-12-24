"use client";

import { Button } from "@ui-sdk/react/button";
import Link from "next/link";
import type { ChangeEvent, MouseEvent } from "react";
import { useCallback, useRef, useState, useSyncExternalStore } from "react";

import {
  importOfflineBundle,
  OFFLINE_ACTION_CLASS,
  OFFLINE_CRYPTO_REQUIRED,
  offlineImportError,
  offlineUpdateMessage,
  useOfflineCryptoSupport,
} from "@/components/offline-actions";
import type { StorageStatus } from "@/lib/offline-storage-status";
import {
  dismissStorageBanner,
  formatBytes as formatStorageBytes,
  groupByIssue,
  requestOfflinePersistence,
  useStorageBannerDismissed,
  useStorageStatus,
} from "@/lib/offline-storage-status";
import type {
  OfflineBundleSummary,
  OfflineProgress,
} from "@/lib/offline-store";
import {
  estimateExport,
  exportOffline,
  getOfflinePolicy,
  inspectOffline,
  listOffline,
  removeOffline,
  setKeepAll,
} from "@/lib/offline-store";
import {
  OFFLINE_EVENT,
  OFFLINE_PROGRESS,
  requestKeepAllSync,
} from "@/lib/offline-worker";
import {
  getHistoryForExport,
  getProgressForExport,
  getReadingDataClearVersion,
  getSavedForExport,
  subscribeReadingStore,
} from "@/lib/reading-store";
import { requestShelfManifest, useShelfManifest } from "@/lib/shelf-manifest";

import { ArchivedBadge } from "./shelf-article-row";

const IMPORT_ACCEPT =
  ".howardism,application/gzip,application/x-gzip,application/octet-stream";
const CHECKBOX_LABEL =
  "flex w-fit cursor-pointer items-center gap-2 py-2 text-sm font-medium";
const CHECKBOX_CLASS = "accent-foreground size-4";
const HINT_CLASS = "text-muted-foreground max-w-[60ch] text-sm leading-relaxed";
const MISSING_MANIFEST = "No signed offline manifest available to export";
const EXPORT_READING_DATA_CLEARED =
  "Reading data was cleared. Prepare the shelf again.";

type OfflineEntries = Awaited<ReturnType<typeof listOffline>>;

interface ImportPreview {
  file: File;
  launchName?: string;
  summary: OfflineBundleSummary;
}

interface OfflineSnapshot {
  busy: boolean;
  entries: OfflineEntries | null;
  estimate: number | null;
  failed: boolean;
  importStatus: string;
  keepAll: boolean | null;
  launchFailed: boolean;
  paused: boolean;
  preview: ImportPreview | null;
  progress: OfflineProgress | null;
  syncMessage: string;
}

type OpenFile = () => File | Promise<File>;

interface LaunchedFile {
  getFile: () => Promise<File>;
  name: string;
}

interface LaunchParams {
  files: LaunchedFile[];
}

interface LaunchQueue {
  setConsumer: (consumer: (params: LaunchParams) => void) => void;
}

const INITIAL: OfflineSnapshot = {
  busy: false,
  entries: null,
  estimate: null,
  failed: false,
  importStatus: "",
  keepAll: null,
  launchFailed: false,
  paused: false,
  progress: null,
  preview: null,
  syncMessage: "",
};
let snapshot = INITIAL;
let latestRequest = 0;
let importSession = 0;
const pendingLaunches: LaunchedFile[] = [];
const listeners = new Set<() => void>();

function publish(next: OfflineSnapshot): void {
  snapshot = next;
  for (const listener of listeners) {
    listener();
  }
}

function safeEstimate(slugs?: string[]): Promise<number | null> {
  return Promise.resolve()
    .then(() => estimateExport(slugs))
    .catch(() => null);
}

function refreshOfflineList(): void {
  latestRequest += 1;
  const request = latestRequest;
  // The toggle is secondary, so a policy read failure must not hide the list.
  Promise.all([
    listOffline(),
    getOfflinePolicy().then(
      ({ keepAll }) => keepAll,
      () => null
    ),
  ])
    .then(async ([entries, keepAll]) => {
      if (request !== latestRequest) {
        return;
      }
      publish({
        ...snapshot,
        entries,
        estimate: null,
        failed: false,
        keepAll,
        paused: keepAll === true && snapshot.paused,
      });
      if (entries.length > 0) {
        const estimate = await safeEstimate();
        if (request === latestRequest) {
          publish({ ...snapshot, estimate });
        }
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
  const fields = typeof detail === "object" && detail !== null ? detail : {};
  const count = "updated" in fields ? fields.updated : undefined;
  // Only the worker reports a pause, so local changes leave it as it was.
  const paused =
    "paused" in fields && typeof fields.paused === "boolean"
      ? fields.paused
      : snapshot.paused;
  const syncMessage =
    typeof count === "number" && Number.isSafeInteger(count) && count > 0
      ? offlineUpdateMessage(count)
      : snapshot.syncMessage;
  publish({ ...snapshot, paused, progress: null, syncMessage });
  refreshOfflineList();
}

function offlineProgressed(event: Event): void {
  const detail: unknown = (event as CustomEvent<unknown>).detail;
  if (
    typeof detail === "object" &&
    detail !== null &&
    "done" in detail &&
    "total" in detail &&
    typeof detail.done === "number" &&
    typeof detail.total === "number" &&
    detail.total > 0
  ) {
    publish({
      ...snapshot,
      progress: { done: detail.done, total: detail.total },
    });
  }
}

function finishOfflineOperation(session: number): void {
  if (session === importSession) {
    publish({ ...snapshot, busy: false });
    previewNextLaunch();
  }
}

function previewNextLaunch(): void {
  if (snapshot.busy || snapshot.preview || snapshot.launchFailed) {
    return;
  }
  const handle = pendingLaunches.shift();
  if (handle) {
    previewFile(() => handle.getFile(), handle.name);
  }
}

function dismissLaunchError(): void {
  publish({ ...snapshot, importStatus: "", launchFailed: false });
  previewNextLaunch();
}

function reportImportFailure(error: unknown, launchName?: string): void {
  const message = offlineImportError(error);
  publish({
    ...snapshot,
    busy: false,
    importStatus:
      launchName === undefined ? message : `${launchName}: ${message}`,
    launchFailed: launchName !== undefined,
  });
  previewNextLaunch();
}

async function previewFile(
  openFile: OpenFile,
  launchName?: string
): Promise<void> {
  if (snapshot.busy || snapshot.launchFailed) {
    return;
  }
  const session = importSession;
  publish({
    ...snapshot,
    busy: true,
    importStatus: "Checking offline bundle…",
    preview: null,
  });
  try {
    const file = await openFile();
    if (session !== importSession) {
      return;
    }
    const summary = await inspectOffline(file);
    if (session === importSession) {
      publish({
        ...snapshot,
        busy: false,
        importStatus: "",
        preview: { file, launchName, summary },
      });
    }
  } catch (error) {
    if (session === importSession) {
      reportImportFailure(error, launchName);
    }
  }
}

async function applyPreview(): Promise<void> {
  const { busy, preview } = snapshot;
  if (!preview || busy) {
    return;
  }
  const session = importSession;
  publish({
    ...snapshot,
    busy: true,
    importStatus: "Importing offline bundle…",
    preview: null,
  });
  try {
    requestOfflinePersistence();
    const importStatus = await importOfflineBundle(
      preview.file,
      preview.summary.willEnableKeepAll
    );
    if (session === importSession) {
      publish({ ...snapshot, busy: false, importStatus });
      previewNextLaunch();
    }
  } catch (error) {
    if (session === importSession) {
      reportImportFailure(error, preview.launchName);
    }
  }
}

function cancelPreview(): void {
  publish({ ...snapshot, importStatus: "", preview: null });
  previewNextLaunch();
}

function launchQueue(): LaunchQueue | undefined {
  return (window as { launchQueue?: LaunchQueue }).launchQueue;
}

function consumeLaunch({ files }: LaunchParams): void {
  for (const handle of files) {
    pendingLaunches.push(handle);
  }
  previewNextLaunch();
}

const subscribeInactive = () => () => undefined;

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (listeners.size === 1) {
    window.addEventListener(OFFLINE_EVENT, offlineChanged);
    window.addEventListener(OFFLINE_PROGRESS, offlineProgressed);
    launchQueue()?.setConsumer(consumeLaunch);
    refreshOfflineList();
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      window.removeEventListener(OFFLINE_EVENT, offlineChanged);
      window.removeEventListener(OFFLINE_PROGRESS, offlineProgressed);
      launchQueue()?.setConsumer(() => undefined);
      importSession += 1;
      pendingLaunches.length = 0;
      latestRequest += 1;
      snapshot = INITIAL;
    }
  };
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

/** `howardism-shelf-YYYY-MM-DD.howardism`, dated in the reader's timezone. */
export function shelfFilename(date = new Date()): string {
  return `howardism-shelf-${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}.howardism`;
}

function hasShareApi(): boolean {
  return (
    typeof navigator.share === "function" &&
    typeof navigator.canShare === "function"
  );
}

const getServerShare = () => false;
const getServerClearVersion = () => "0:";

function formatBytes(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatScope(scope: string): string {
  return scope.replace(":", " ");
}

function downloadShelf(file: File): void {
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = file.name;
  try {
    link.click();
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}

function stateLine(label: string, count: number): string {
  return `${label}: ${count > 0 ? count : "not included"}`;
}

function ImportPreviewPanel({
  disabled,
  onCancel,
  onImport,
  summary,
}: {
  disabled: boolean;
  onCancel: () => void;
  onImport: () => void;
  summary: OfflineBundleSummary;
}) {
  const { articles } = summary;
  return (
    <fieldset className="border-border mt-4 border p-4">
      <legend className="font-display px-1 text-lg">Import preview</legend>
      <ul className="mt-2 text-sm leading-relaxed">
        <li>New articles: {articles.new.length}</li>
        <li>Updated articles: {articles.updated.length}</li>
        <li>Skipped, older or unchanged: {articles.skipped.length}</li>
        {summary.archived.length > 0 && (
          <li>Existing articles marked archived: {summary.archived.length}</li>
        )}
        {summary.restored.length > 0 && (
          <li>Existing articles marked current: {summary.restored.length}</li>
        )}
        <li>Signed manifests: {summary.scopes.map(formatScope).join(", ")}</li>
        <li>File size: {formatBytes(summary.bytes)}</li>
        <li>{stateLine("Reading history", summary.history)}</li>
        <li>{stateLine("Saved list", summary.saved)}</li>
        <li>{stateLine("Reading positions", summary.progress)}</li>
      </ul>
      {summary.willEnableKeepAll ? (
        <p className="mt-2 text-sm">
          Importing turns on Keep every issue on this device. The browser can
          automatically download the rest of the catalog when online.
        </p>
      ) : null}
      <div className="mt-3 flex flex-wrap gap-2">
        <Button
          className={OFFLINE_ACTION_CLASS}
          data-appearance="editorial"
          disabled={disabled}
          onClick={onImport}
        >
          Import
        </Button>
        <Button
          className={OFFLINE_ACTION_CLASS}
          data-appearance="editorial"
          onClick={onCancel}
        >
          Cancel
        </Button>
      </div>
    </fieldset>
  );
}

function ArticleChoice({
  checked,
  onToggle,
  slug,
  title,
}: {
  checked: boolean;
  onToggle: (slug: string) => void;
  slug: string;
  title: string;
}) {
  const change = useCallback(() => onToggle(slug), [onToggle, slug]);
  return (
    <label className={`${CHECKBOX_LABEL} min-h-11`}>
      <input
        checked={checked}
        className={CHECKBOX_CLASS}
        onChange={change}
        type="checkbox"
      />
      <span className="wrap-anywhere">{title}</span>
    </label>
  );
}

function ExportArticles({
  disabled,
  entries,
  excluded,
  onToggle,
}: {
  disabled: boolean;
  entries: OfflineEntries;
  excluded: ReadonlySet<string>;
  onToggle: (slug: string) => void;
}) {
  const manifest = useShelfManifest(true);
  const selectedCount = entries.filter(
    ({ slug }) => !excluded.has(slug)
  ).length;
  return (
    <details className="mt-2">
      <summary className="min-h-11 cursor-pointer py-2 text-sm font-medium">
        Choose articles ({selectedCount} of {entries.length})
      </summary>
      <fieldset className="mt-1" disabled={disabled}>
        <legend className="sr-only">Articles to export</legend>
        {entries.map(({ slug }) => (
          <ArticleChoice
            checked={!excluded.has(slug)}
            key={slug}
            onToggle={onToggle}
            slug={slug}
            title={
              (manifest.status === "ready"
                ? manifest.entries.get(slug)?.title
                : undefined) ?? slug
            }
          />
        ))}
      </fieldset>
    </details>
  );
}

interface ExportFlags {
  history: boolean;
  progress: boolean;
  saved: boolean;
}

const NO_FLAGS: ExportFlags = { history: false, progress: false, saved: false };

const FLAG_OPTIONS = [
  {
    description:
      "Shares which articles you read, when you first and last read them, and how far you got.",
    flag: "history",
    label: "Include reading history",
  },
  {
    description:
      "Shares the articles you saved for later and when you saved them.",
    flag: "saved",
    label: "Include saved list",
  },
  {
    description: "Shares where you stopped in each article you were reading.",
    flag: "progress",
    label: "Include reading position",
  },
] as const;

function ExportPanel({
  busy,
  entries,
  estimate,
  supported,
}: {
  busy: boolean;
  entries: OfflineEntries | null;
  estimate: number | null;
  supported: boolean;
}) {
  const canShare = useSyncExternalStore(
    subscribeInactive,
    hasShareApi,
    getServerShare
  );
  const clearVersion = useSyncExternalStore(
    subscribeReadingStore,
    getReadingDataClearVersion,
    getServerClearVersion
  );
  const [flags, setFlags] = useState(NO_FLAGS);
  const [excluded, setExcluded] = useState<ReadonlySet<string>>(new Set());
  const [prepared, setPrepared] = useState<{
    clearVersion: string | null;
    entries: OfflineEntries | null;
    file: File;
  } | null>(null);
  const [custom, setCustom] = useState<{
    bytes: number | null;
    key: string;
  } | null>(null);
  const [exportStatus, setExportStatus] = useState("");
  const chosenSlugs = (entries ?? [])
    .map(({ slug }) => slug)
    .filter((slug) => !excluded.has(slug));
  const slugs = excluded.size > 0 ? chosenSlugs : undefined;
  const customSize =
    custom?.key === chosenSlugs.join(",") ? custom.bytes : null;
  const size = excluded.size > 0 ? customSize : estimate;
  const unavailable = busy || !supported;
  const cannotExport =
    unavailable || entries?.length === 0 || chosenSlugs.length === 0;
  const needsOffline = !unavailable && entries?.length === 0;
  const shareFile =
    prepared?.entries === entries &&
    (prepared.clearVersion === null || prepared.clearVersion === clearVersion)
      ? prepared.file
      : null;

  const changeFlag = useCallback((event: ChangeEvent<HTMLInputElement>) => {
    const { checked, name } = event.currentTarget;
    setPrepared(null);
    setFlags((previous) => ({ ...previous, [name]: checked }));
  }, []);

  const toggleSlug = useCallback(
    (slug: string) => {
      const next = new Set(excluded);
      if (!next.delete(slug)) {
        next.add(slug);
      }
      setPrepared(null);
      setExcluded(next);
      const chosen = (entries ?? [])
        .map((entry) => entry.slug)
        .filter((candidate) => !next.has(candidate));
      if (next.size > 0 && chosen.length > 0) {
        safeEstimate(chosen).then((bytes) =>
          setCustom({ bytes, key: chosen.join(",") })
        );
      }
    },
    [entries, excluded]
  );

  const exportBundle = useCallback(
    async (mode: "download" | "share") => {
      const session = importSession;
      publish({ ...snapshot, busy: true });
      setExportStatus("Preparing offline bundle…");
      try {
        const version = Object.values(flags).some(Boolean)
          ? getReadingDataClearVersion()
          : null;
        const blob = await exportOffline({
          extras: exportExtras(flags),
          ...(slugs && { slugs }),
        });
        if (version !== null && version !== getReadingDataClearVersion()) {
          setExportStatus(EXPORT_READING_DATA_CLEARED);
          return;
        }
        const file = new File([blob], shelfFilename(), {
          type: blob.type || "application/gzip",
        });
        if (mode === "share") {
          if (navigator.canShare({ files: [file] })) {
            setPrepared({ clearVersion: version, entries, file });
            setExportStatus("");
          } else {
            setExportStatus(
              "This browser cannot share this file. Try Export shelf instead."
            );
          }
        } else {
          downloadShelf(file);
          setExportStatus("Shelf bundle ready to download.");
        }
      } catch (error) {
        setExportStatus(exportError(error, mode));
      } finally {
        finishOfflineOperation(session);
      }
    },
    [entries, flags, slugs]
  );
  const download = useCallback(() => exportBundle("download"), [exportBundle]);
  const prepareShare = useCallback(() => exportBundle("share"), [exportBundle]);
  const share = useCallback(async () => {
    if (!(shareFile && prepared)) {
      return;
    }
    if (
      prepared.clearVersion !== null &&
      prepared.clearVersion !== getReadingDataClearVersion()
    ) {
      setPrepared(null);
      setExportStatus(EXPORT_READING_DATA_CLEARED);
      return;
    }
    const session = importSession;
    publish({ ...snapshot, busy: true });
    try {
      await navigator.share({ files: [shareFile], title: "Howardism shelf" });
      setPrepared(null);
      setExportStatus("Shelf shared.");
    } catch (error) {
      setExportStatus(exportError(error, "share"));
    } finally {
      finishOfflineOperation(session);
    }
  }, [prepared, shareFile]);

  return (
    <div
      className="border-border scroll-mt-20 border-t pt-5 sm:border-t-0 sm:border-l sm:pt-0 sm:pl-8"
      id="shelf-export"
    >
      <h3 className="font-display text-xl">Take a copy with you</h3>
      <p className="text-muted-foreground mt-2 max-w-[60ch] text-sm leading-relaxed">
        Export your offline articles as a .howardism file for another browser.
        Reading data is left out unless you tick it.
      </p>
      {entries && entries.length > 0 ? (
        <ExportArticles
          disabled={unavailable}
          entries={entries}
          excluded={excluded}
          onToggle={toggleSlug}
        />
      ) : null}
      {FLAG_OPTIONS.map(({ description, flag, label }) => (
        <div key={flag}>
          <label className={`${CHECKBOX_LABEL} mt-1`}>
            <input
              aria-describedby={`shelf-export-${flag}-description`}
              checked={flags[flag]}
              className={CHECKBOX_CLASS}
              disabled={unavailable}
              name={flag}
              onChange={changeFlag}
              type="checkbox"
            />
            {label}
          </label>
          <p className={HINT_CLASS} id={`shelf-export-${flag}-description`}>
            {description}
          </p>
        </div>
      ))}
      {size === null ? null : (
        <p className="text-muted-foreground mt-3 text-sm">
          Article data before compression: {formatBytes(size)}
        </p>
      )}
      {needsOffline ? (
        <p className={HINT_CLASS} id="shelf-export-needs-offline">
          Save at least one article offline first. Reading data can only be
          exported alongside offline articles.
        </p>
      ) : null}
      <div className="mt-4 flex flex-wrap gap-2">
        <Button
          aria-describedby={
            needsOffline ? "shelf-export-needs-offline" : undefined
          }
          className={OFFLINE_ACTION_CLASS}
          data-appearance="editorial"
          disabled={cannotExport}
          onClick={download}
        >
          Export shelf
        </Button>
        {canShare ? (
          <Button
            className={OFFLINE_ACTION_CLASS}
            data-appearance="editorial"
            disabled={cannotExport}
            onClick={shareFile ? share : prepareShare}
          >
            {shareFile ? "Share" : "Prepare to share"}
          </Button>
        ) : null}
      </div>
      <p
        aria-atomic="true"
        className="text-foreground mt-3 text-sm font-medium empty:m-0"
        role="status"
      >
        {exportStatus}
      </p>
    </div>
  );
}

function exportExtras({ history, progress, saved }: ExportFlags) {
  return {
    ...(history && { history: getHistoryForExport() }),
    ...(saved && { saved: getSavedForExport() }),
    ...(progress && { progress: getProgressForExport() }),
  };
}

function exportError(error: unknown, mode: "download" | "share"): string {
  if (error instanceof Error && error.name === "AbortError") {
    return "";
  }
  if (error instanceof Error && error.message === MISSING_MANIFEST) {
    return "Save an article offline before exporting your shelf.";
  }
  return mode === "share"
    ? "Could not share your shelf. Try Export shelf instead."
    : "Could not export your shelf.";
}

function ImportPanel({
  disabled,
  launchFailed,
  preview,
  status,
}: {
  disabled: boolean;
  launchFailed: boolean;
  preview: ImportPreview | null;
  status: string;
}) {
  const [dragging, setDragging] = useState(false);

  const importFile = useCallback((event: ChangeEvent<HTMLInputElement>) => {
    const [file] = event.currentTarget.files ?? [];
    event.currentTarget.value = "";
    if (file) {
      previewFile(() => file);
    }
  }, []);
  // Native listeners: a label is not an interactive element for JSX handlers.
  const dropZone = useCallback(
    (node: HTMLLabelElement | null) => {
      if (!node) {
        return;
      }
      const allow = (event: Event) => {
        event.preventDefault();
        setDragging(true);
      };
      const leave = () => setDragging(false);
      const drop = (event: Event) => {
        event.preventDefault();
        setDragging(false);
        const [file] =
          (event as globalThis.DragEvent).dataTransfer?.files ?? [];
        if (file && !disabled) {
          previewFile(() => file);
        }
      };
      node.addEventListener("dragover", allow);
      node.addEventListener("dragleave", leave);
      node.addEventListener("drop", drop);
      return () => {
        node.removeEventListener("dragover", allow);
        node.removeEventListener("dragleave", leave);
        node.removeEventListener("drop", drop);
      };
    },
    [disabled]
  );

  return (
    <div>
      <h3 className="font-display text-xl">Add articles to this browser</h3>
      <p className="text-muted-foreground mt-2 max-w-[60ch] text-sm leading-relaxed">
        Choose or drop a file from the{" "}
        <Link
          className="text-foreground underline underline-offset-4"
          href="/archive#downloads"
        >
          release archive
        </Link>{" "}
        or another shelf. You can check what it adds before importing. Articles
        stay on this device. Newer copies are kept.
      </p>
      <p className="text-muted-foreground mt-2 max-w-[60ch] text-sm leading-relaxed">
        Older issues:{" "}
        <Link
          className="text-foreground underline underline-offset-4"
          href="/archive#downloads"
        >
          download them from the archive
        </Link>
        , then import here.
      </p>
      <label
        className={`bg-foreground text-background hover:bg-muted-foreground focus-within:outline-ring has-disabled:bg-muted-foreground relative mt-4 inline-flex min-h-11 cursor-pointer items-center rounded-full px-5 py-2 text-sm font-medium focus-within:outline-2 focus-within:outline-offset-4 has-disabled:cursor-not-allowed ${dragging ? "outline-ring outline-2 outline-offset-4 outline-dashed" : ""}`}
        ref={dropZone}
      >
        Import .howardism
        <input
          accept={IMPORT_ACCEPT}
          className="sr-only"
          disabled={disabled}
          onChange={importFile}
          type="file"
        />
      </label>
      {preview ? (
        <ImportPreviewPanel
          disabled={disabled}
          onCancel={cancelPreview}
          onImport={applyPreview}
          summary={preview.summary}
        />
      ) : null}
      <p
        aria-atomic="true"
        className="text-foreground mt-3 text-sm font-medium empty:m-0"
        role={launchFailed ? "alert" : "status"}
      >
        {status}
      </p>
      {launchFailed ? (
        <Button onClick={dismissLaunchError}>Dismiss file error</Button>
      ) : null}
    </div>
  );
}

export function ShelfOffline({ trailingSlash }: { trailingSlash: boolean }) {
  const cryptoSupported = useOfflineCryptoSupport();
  const {
    busy,
    entries,
    estimate,
    failed,
    importStatus,
    keepAll,
    launchFailed,
    paused,
    preview,
    progress,
    syncMessage,
  } = useSyncExternalStore<OfflineSnapshot>(
    cryptoSupported ? subscribe : subscribeInactive,
    () => snapshot,
    () => INITIAL
  );
  const storage = useStorageStatus(cryptoSupported === true);
  const [keepAllStatus, setKeepAllStatus] = useState("");
  const headingRef = useRef<HTMLHeadingElement>(null);
  const focusOfflineHeading = useCallback(
    () => headingRef.current?.focus(),
    []
  );

  const changeKeepAll = useCallback(
    async (event: ChangeEvent<HTMLInputElement>) => {
      const on = event.currentTarget.checked;
      const session = importSession;
      publish({ ...snapshot, busy: true });
      setKeepAllStatus("");
      try {
        await setKeepAll(on);
        window.dispatchEvent(new Event(OFFLINE_EVENT));
        if (on) {
          requestKeepAllSync();
        }
      } catch {
        setKeepAllStatus("Could not change this setting.");
      } finally {
        finishOfflineOperation(session);
      }
    },
    []
  );

  return (
    <section
      aria-label="Offline reading"
      className="border-foreground mt-9 scroll-mt-20 border-t pt-6"
      id="offline-reading"
    >
      <h2
        className="font-display text-foreground text-2xl font-medium"
        ref={headingRef}
        tabIndex={-1}
      >
        Offline reading
      </h2>
      {entries && entries.length > 0 ? (
        <StorageSummary
          count={entries.filter(({ redirectOnly }) => !redirectOnly).length}
          storage={storage}
        />
      ) : null}
      <div className="mt-3">
        <label className="flex w-fit cursor-pointer items-center gap-2 py-2 text-sm font-medium">
          <input
            aria-describedby="shelf-keep-all-description"
            checked={keepAll === true}
            className="accent-foreground size-4"
            disabled={busy || cryptoSupported !== true || keepAll === null}
            onChange={changeKeepAll}
            type="checkbox"
          />
          Keep every issue on this device
        </label>
        <p
          className="text-muted-foreground max-w-[60ch] text-sm leading-relaxed"
          id="shelf-keep-all-description"
        >
          New issues download automatically. Remove an article to keep it off
          this device.
        </p>
        <p
          aria-atomic="true"
          className="text-foreground mt-2 text-sm font-medium empty:m-0"
          role="status"
        >
          {keepAllStatus}
        </p>
      </div>
      <div aria-atomic="true" className="empty:m-0" role="status">
        {keepAll && paused ? (
          <p className="text-muted-foreground mt-2 text-sm">
            Paused: Data Saver is on.
          </p>
        ) : null}
        {progress ? (
          <div className="text-muted-foreground mt-2 flex items-center gap-3 text-sm">
            <span id="shelf-progress-label">Downloading</span>
            <progress
              aria-labelledby="shelf-progress-label"
              className="w-full max-w-xs"
              max={progress.total}
              value={Math.min(progress.done, progress.total)}
            />
            <span>{`${Math.round((Math.min(progress.done, progress.total) / progress.total) * 100)}%`}</span>
          </div>
        ) : null}
      </div>
      <p
        aria-atomic="true"
        className="text-muted-foreground mt-2 text-sm empty:m-0"
        role="status"
      >
        {syncMessage}
      </p>
      <div className="mt-4 grid gap-6 sm:grid-cols-2 sm:gap-10">
        <ImportPanel
          disabled={cryptoSupported !== true || busy || launchFailed}
          launchFailed={launchFailed}
          preview={preview}
          status={
            cryptoSupported === false ? OFFLINE_CRYPTO_REQUIRED : importStatus
          }
        />
        <ExportPanel
          busy={busy}
          entries={entries}
          estimate={estimate}
          supported={cryptoSupported === true}
        />
      </div>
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
          No articles saved offline yet. Save an article or a whole issue
          offline to keep a copy in this browser.
        </p>
      )}
      {entries && entries.length > 0 && (
        <OfflineArticles
          entries={entries}
          focusOfflineHeading={focusOfflineHeading}
          trailingSlash={trailingSlash}
        />
      )}
    </section>
  );
}

function StorageSummary({
  count,
  storage,
}: {
  count: number;
  storage: StorageStatus;
}) {
  const dismissed = useStorageBannerDismissed();
  return (
    <>
      <div className="mt-4">
        <p className="text-foreground text-base font-medium" role="status">
          {summaryText(count, storage.usage)}
        </p>
        {storage.persisted === null ? null : (
          <p className="text-muted-foreground mt-1 text-sm" role="status">
            {storage.persisted
              ? "Protected from automatic clearing"
              : "The browser may clear this"}
          </p>
        )}
      </div>
      {storage.persisted === false && !dismissed ? (
        <div className="border-border mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border p-4">
          <p className="max-w-[60ch] text-sm leading-relaxed" role="status">
            This browser may clear offline articles to free up space. Export a
            backup to keep a copy.
          </p>
          <a
            className="text-foreground inline-flex min-h-11 items-center text-sm font-medium underline underline-offset-4"
            href="#shelf-export"
          >
            Export a backup
          </a>
          <button
            className="text-muted-foreground hover:text-foreground min-h-11 cursor-pointer px-2 text-sm underline"
            onClick={dismissStorageBanner}
            type="button"
          >
            Dismiss
          </button>
        </div>
      ) : null}
    </>
  );
}

function summaryText(count: number, usage: number | null): string {
  const articles = `${count} ${count === 1 ? "article" : "articles"}`;
  return usage === null
    ? articles
    : `${articles} · Site storage ${formatStorageBytes(usage)}`;
}

const REMOVE_CLASS =
  "text-muted-foreground hover:text-foreground min-h-11 shrink-0 cursor-pointer px-2 text-sm underline disabled:cursor-not-allowed";

async function removeArticle(slug: string): Promise<void> {
  try {
    await removeOffline([slug]);
  } finally {
    window.dispatchEvent(new Event(OFFLINE_EVENT));
  }
}

function OfflineArticles({
  entries,
  focusOfflineHeading,
  trailingSlash,
}: {
  entries: OfflineEntries;
  focusOfflineHeading: () => void;
  trailingSlash: boolean;
}) {
  const manifest = useShelfManifest(true);
  const metadata = manifest.status === "ready" ? manifest.entries : undefined;
  const [query, setQuery] = useState("");
  const changeQuery = useCallback((event: ChangeEvent<HTMLInputElement>) => {
    setQuery(event.currentTarget.value);
  }, []);
  const clearQuery = useCallback(() => setQuery(""), []);
  const search = query.trim().toLowerCase();
  const allGroups = groupByIssue(
    entries.map(({ archived, issue, redirectOnly, slug }) => {
      const article = metadata?.get(slug);
      return {
        archived: archived || article?.archived,
        issue,
        redirectOnly,
        slug,
        title: article?.title ?? slug,
      };
    }),
    metadata
  );
  // Without issue data every article is "Other"; a lone heading adds nothing.
  const grouped = allGroups.some(({ no }) => no !== null);
  const groups = allGroups
    .map((group) => ({
      ...group,
      shown: group.articles.filter(({ title, slug }) =>
        `${title} ${slug}`.toLowerCase().includes(search)
      ),
    }))
    .filter(({ shown }) => shown.length > 0);
  return (
    <div className="border-border mt-7 border-t pt-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="font-display text-xl">On this device</h3>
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
      {groups.length === 0 ? (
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
        groups.map(({ articles, no, saved, shown, total }) => (
          <IssueGroup
            articles={shown}
            focusOfflineHeading={focusOfflineHeading}
            grouped={grouped}
            key={no ?? "other"}
            no={no}
            saved={saved}
            slugs={articles.map(({ slug }) => slug)}
            total={total}
            trailingSlash={trailingSlash}
          />
        ))
      )}
    </div>
  );
}

function IssueGroup({
  articles,
  focusOfflineHeading,
  grouped,
  no,
  saved,
  slugs,
  total,
  trailingSlash,
}: {
  articles: { archived?: boolean; slug: string; title: string }[];
  focusOfflineHeading: () => void;
  grouped: boolean;
  no: number | null;
  saved: number;
  slugs: string[];
  total: number;
  trailingSlash: boolean;
}) {
  const [pending, setPending] = useState(false);
  const [targets, setTargets] = useState<string[] | null>(null);
  const [removeFailed, setRemoveFailed] = useState(false);
  const heading = no === null ? "Other" : `Issue ${no} · ${saved}/${total}`;
  const headingId = `offline-group-${no ?? "other"}`;
  const toggleConfirm = useCallback(
    (event: MouseEvent<HTMLButtonElement>) => {
      event.currentTarget.focus();
      setTargets(targets ? null : slugs);
      setRemoveFailed(false);
    },
    [slugs, targets]
  );
  const removeIssue = useCallback(
    async (event: MouseEvent<HTMLButtonElement>) => {
      if (!targets || pending) {
        return;
      }
      const confirm = event.currentTarget;
      confirm.focus();
      setPending(true);
      setRemoveFailed(false);
      try {
        await removeOffline(targets);
        if (document.activeElement === confirm) {
          focusOfflineHeading();
        }
        setTargets(null);
      } catch {
        setRemoveFailed(true);
      } finally {
        window.dispatchEvent(new Event(OFFLINE_EVENT));
        setPending(false);
      }
    },
    [focusOfflineHeading, pending, targets]
  );
  return (
    <section aria-labelledby={grouped ? headingId : undefined} className="mt-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {grouped ? (
          <h4 className="font-display text-lg" id={headingId}>
            {heading}
          </h4>
        ) : null}
        {no === null ? null : (
          <div className="flex flex-wrap items-center gap-1">
            {targets ? (
              <span className="text-sm" role="status">
                {`Remove ${targets.length} ${targets.length === 1 ? "article" : "articles"} from this device?`}{" "}
                Shared articles will also be removed from other issues.
              </span>
            ) : null}
            <button
              aria-label={targets ? undefined : `Remove Issue ${no}`}
              className={REMOVE_CLASS}
              disabled={pending}
              onClick={toggleConfirm}
              type="button"
            >
              {targets ? "Cancel" : "Remove issue"}
            </button>
            {targets ? (
              <button
                aria-disabled={pending}
                aria-label={`Confirm remove Issue ${no}`}
                className={`${REMOVE_CLASS} aria-disabled:cursor-not-allowed`}
                onClick={removeIssue}
                type="button"
              >
                Remove
              </button>
            ) : null}
          </div>
        )}
      </div>
      {removeFailed ? (
        <p className="mt-2 text-sm" role="alert">
          Could not remove these articles. Try again.
        </p>
      ) : null}
      <ul className="mt-1">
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
              <RemoveButton slug={slug} title={title} />
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function RemoveButton({ slug, title }: { slug: string; title: string }) {
  const [failed, setFailed] = useState(false);
  const [pending, setPending] = useState(false);
  const remove = useCallback(async () => {
    setFailed(false);
    setPending(true);
    try {
      await removeArticle(slug);
    } catch {
      setFailed(true);
    } finally {
      setPending(false);
    }
  }, [slug]);
  return (
    <div className="shrink-0 text-right">
      <button
        aria-label={`Remove ${title}`}
        className="text-muted-foreground hover:text-foreground min-h-11 cursor-pointer px-2 text-sm underline disabled:cursor-not-allowed"
        disabled={pending}
        onClick={remove}
        type="button"
      >
        Remove
      </button>
      {failed ? (
        <p className="text-muted-foreground text-sm" role="status">
          Could not remove this article. Try again.
        </p>
      ) : null}
    </div>
  );
}
