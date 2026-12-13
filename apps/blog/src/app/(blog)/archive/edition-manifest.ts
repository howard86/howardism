import { EditionManifestSchema } from "@howardism/article-contract/manifests/edition";
import { useSyncExternalStore } from "react";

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

export function requestEdition() {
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
  requestEdition();
  return () => {
    listeners.delete(listener);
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
