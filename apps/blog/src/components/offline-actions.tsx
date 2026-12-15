"use client";

import { Button } from "@ui-sdk/react/button";
import { useCallback, useState, useSyncExternalStore } from "react";

import { offlineKeys } from "@/lib/offline-keys";
import {
  importOffline,
  saveOffline,
  saveOfflineMany,
} from "@/lib/offline-store";
import {
  OFFLINE_EVENT,
  OFFLINE_WORKER_PATH,
  requestKeepAllSync,
} from "@/lib/offline-worker";
import {
  getHistory,
  getReadingDataClearVersion,
  mergeReadingHistory,
  mergeReadingProgress,
  mergeSavedList,
} from "@/lib/reading-store";

export const OFFLINE_ACTION_CLASS =
  "border-muted-foreground text-foreground enabled:hover:bg-foreground enabled:hover:text-background inline-flex min-h-11 cursor-pointer items-center justify-center rounded-full border px-4 py-2 font-body text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:border-dashed disabled:text-muted-foreground";

export const OFFLINE_CRYPTO_REQUIRED =
  "Offline reading needs Web Crypto. Open this site over HTTPS in a supported browser.";
const OFFLINE_SIGNATURE_UNSUPPORTED =
  "This browser cannot verify offline signatures. Try a current browser.";
const IMPORT_FAILED =
  "Could not import this offline bundle. Try again or download a fresh copy.";
const KEEP_ALL_NOTICE =
  "New issues will be kept on this device. Change this on Shelf.";
const OFFLINE_WORKER_REQUIRED =
  "Offline reader is unavailable on this page. Reload while online and try again.";

const subscribeToCrypto = () => () => undefined;
const getServerCryptoSnapshot = () => null;

function hasWebCrypto(): boolean {
  const subtle = window.crypto?.subtle;
  return (
    typeof subtle?.digest === "function" &&
    typeof subtle.importKey === "function" &&
    typeof subtle.verify === "function"
  );
}

export function useOfflineCryptoSupport(): boolean | null {
  return useSyncExternalStore(
    subscribeToCrypto,
    hasWebCrypto,
    getServerCryptoSnapshot
  );
}

function hasOfflineController(): boolean {
  return (
    navigator.serviceWorker?.controller?.scriptURL ===
    `${window.location.origin}${OFFLINE_WORKER_PATH}`
  );
}

function subscribeToController(listener: () => void): () => void {
  const workers = navigator.serviceWorker;
  workers?.addEventListener("controllerchange", listener);
  return () => workers?.removeEventListener("controllerchange", listener);
}

export function requestOfflinePersistence(): void {
  navigator.storage?.persist?.().catch(() => undefined);
}

export function offlineUpdateMessage(updated: number): string {
  return updated === 1
    ? "1 offline article updated."
    : `${updated} offline articles updated.`;
}

export function offlineImportError(error: unknown): string {
  if (!(error instanceof Error)) {
    return IMPORT_FAILED;
  }
  if (error.name === "NotSupportedError") {
    return OFFLINE_SIGNATURE_UNSUPPORTED;
  }
  if (error.name === "QuotaExceededError") {
    return "Browser storage is full. Free some space and try the import again.";
  }
  if (error.message === "Invalid offline manifest signature") {
    return "Invalid offline signature. Download a fresh bundle from Howardism.";
  }
  if (error.message.startsWith("Unknown offline signing key:")) {
    return "Unknown offline signing key. Download a current bundle from Howardism.";
  }
  if (
    error.message.startsWith("Invalid offline object:") ||
    error.message.startsWith("Unknown offline object:") ||
    error.message.startsWith("Conflicting offline object length:") ||
    error.message.startsWith(
      "Offline object belongs to an incomplete article:"
    ) ||
    error.message === "Invalid reader bundle object"
  ) {
    return "Damaged or incomplete article data. Download a fresh bundle and try again.";
  }
  if (error.message === "Invalid reader bundle history") {
    return "This file's reading history is invalid.";
  }
  if (error.message === "Invalid reader bundle saved list") {
    return "This file's saved list is invalid.";
  }
  if (error.message === "Invalid reader bundle progress") {
    return "This file's reading positions are invalid.";
  }
  if (error.message === "Invalid reader bundle metadata") {
    return "This file's details are invalid. Choose a .howardism file downloaded from Howardism or exported from Shelf.";
  }
  if (error.message === "Unsupported reader bundle version") {
    return "Unsupported bundle version. Open the current Howardism site or download a current bundle.";
  }
  if (
    error.name === "SyntaxError" ||
    error.name === "ZodError" ||
    error.message.includes("reader bundle") ||
    error.message.startsWith("Invalid offline ") ||
    error.message === "Invalid base64 encoding"
  ) {
    return "Invalid offline bundle. Choose a .howardism file downloaded from Howardism or exported from Shelf.";
  }
  return IMPORT_FAILED;
}

function notifyOfflineChange(keepAllEnabled?: true): void {
  window.dispatchEvent(new Event(OFFLINE_EVENT));
  if (keepAllEnabled) {
    requestKeepAllSync();
  }
}

function withKeepAllNotice(message: string, enabled: boolean | undefined) {
  return enabled ? `${message} ${KEEP_ALL_NOTICE}` : message;
}

function count(total: number, singular: string, plural: string) {
  return `${total} ${total === 1 ? singular : plural}`;
}

function newHistorySlugs(before: Set<string>) {
  return getHistory().filter(({ slug }) => !before.has(slug)).length;
}

export async function importOfflineBundle(
  blob: Blob,
  allowKeepAll: boolean
): Promise<string> {
  const clearVersion = getReadingDataClearVersion();
  const { history, keepAllEnabled, progress, saved, updated } =
    await importOffline(blob, { allowKeepAll });
  notifyOfflineChange(keepAllEnabled);
  const status = withKeepAllNotice(
    offlineUpdateMessage(updated),
    keepAllEnabled
  );
  if (
    (history?.length || progress || saved) &&
    clearVersion !== getReadingDataClearVersion()
  ) {
    return `${status} Reading data was cleared during import. Reading state was skipped.`;
  }
  const message = [status];
  try {
    if (history?.length) {
      const before = new Set(getHistory().map(({ slug }) => slug));
      mergeReadingHistory(history);
      message.push(
        `Added ${count(newHistorySlugs(before), "reading history entry", "reading history entries")}.`
      );
    } else {
      message.push("No reading history included.");
    }
    if (saved) {
      message.push(
        `Added ${count(mergeSavedList(saved), "saved article", "saved articles")}.`
      );
    }
    if (progress) {
      message.push(
        `Added ${count(mergeReadingProgress(progress), "reading position", "reading positions")}.`
      );
    }
    return message.join(" ");
  } catch {
    return `${message[0]} Reading state could not be saved.`;
  }
}

type SaveTarget = { slug: string } | { slugs: string[] };

export function SaveOfflineButton(target: SaveTarget & { label?: string }) {
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const cryptoSupported = useOfflineCryptoSupport();
  const controlled = useSyncExternalStore(
    subscribeToController,
    hasOfflineController,
    getServerCryptoSnapshot
  );
  let status = message;
  if (cryptoSupported === false) {
    status = OFFLINE_CRYPTO_REQUIRED;
  } else if (controlled === false) {
    status = OFFLINE_WORKER_REQUIRED;
  }

  const save = useCallback(async () => {
    if (!hasOfflineController()) {
      return;
    }
    setPending(true);
    setMessage("");
    try {
      requestOfflinePersistence();
      const result =
        "slug" in target
          ? await saveOffline(target.slug)
          : await saveOfflineMany(target.slugs);
      setMessage(
        withKeepAllNotice(
          "slug" in target
            ? "Article saved offline."
            : "This release is saved offline.",
          result.keepAllEnabled
        )
      );
      notifyOfflineChange(result.keepAllEnabled);
    } catch (error) {
      if (error instanceof Error && error.name === "NotSupportedError") {
        setMessage(OFFLINE_SIGNATURE_UNSUPPORTED);
      } else {
        setMessage(
          "slug" in target
            ? "Could not save this article offline."
            : "Could not save this release offline."
        );
      }
    } finally {
      setPending(false);
    }
  }, [target]);

  if (Object.keys(offlineKeys).length === 0) {
    return null;
  }

  return (
    <div>
      <Button
        className={OFFLINE_ACTION_CLASS}
        data-appearance="editorial"
        disabled={pending || cryptoSupported !== true || controlled !== true}
        onClick={save}
      >
        {pending ? "Saving offline…" : (target.label ?? "Save offline")}
      </Button>
      <p
        aria-atomic="true"
        className="text-muted-foreground mt-2 text-sm empty:m-0"
        role="status"
      >
        {status}
      </p>
    </div>
  );
}
