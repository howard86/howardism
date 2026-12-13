import { EditionManifestSchema } from "@howardism/article-contract/manifests/edition";
import { useSyncExternalStore } from "react";
import { OFFLINE_EVENT } from "@/lib/offline-worker";

type EditionSnapshot =
  | ReturnType<typeof EditionManifestSchema.parse>
  | null
  | undefined;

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

function requestEdition() {
  if (currentRequest) {
    return;
  }
  const request = loadEdition().then(
    (value) => {
      if (currentRequest === request) {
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
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1) {
    window.addEventListener("online", requestEdition);
    window.addEventListener(OFFLINE_EVENT, requestEdition);
  }
  requestEdition();
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      window.removeEventListener("online", requestEdition);
      window.removeEventListener(OFFLINE_EVENT, requestEdition);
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
