import type { EditionManifest } from "@howardism/article-contract/manifests/edition";
import { EditionManifestSchema } from "@howardism/article-contract/manifests/edition";
import { useSyncExternalStore } from "react";
import { OFFLINE_EVENT } from "@/lib/offline-worker";

type EditionSnapshot = EditionManifest | null | undefined;

const listeners = new Set<() => void>();
let edition: EditionSnapshot;
let currentRequest: Promise<void> | undefined;

async function loadEdition() {
  const response = await fetch("/edition.json", { cache: "no-cache" });
  if (!response.ok) {
    throw new Error(`Edition manifest request failed (${response.status})`);
  }
  return EditionManifestSchema.parse(await response.json());
}

function publish(value: EditionSnapshot) {
  edition = value;
  for (const listener of listeners) {
    listener();
  }
}

export function retryEditionManifest() {
  if (currentRequest || edition) {
    return;
  }
  const request = loadEdition().then(
    (value) => {
      if (currentRequest === request) {
        currentRequest = undefined;
        publish(value);
      }
    },
    () => {
      if (currentRequest === request) {
        currentRequest = undefined;
        publish(null);
      }
    }
  );
  currentRequest = request;
  if (edition === null) {
    publish(undefined);
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1) {
    window.addEventListener("online", retryEditionManifest);
    window.addEventListener(OFFLINE_EVENT, retryEditionManifest);
    retryEditionManifest();
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      window.removeEventListener("online", retryEditionManifest);
      window.removeEventListener(OFFLINE_EVENT, retryEditionManifest);
    }
  };
}

const getEdition = () => edition;
const getEmpty = () => undefined;
const inactive = () => () => undefined;

export function useEditionManifest(enabled: boolean) {
  return useSyncExternalStore(
    enabled ? subscribe : inactive,
    enabled ? getEdition : getEmpty,
    getEmpty
  );
}

export function resetEditionManifestCache(): void {
  currentRequest = undefined;
  edition = undefined;
}
