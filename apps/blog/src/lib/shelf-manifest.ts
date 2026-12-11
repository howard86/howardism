import { useSyncExternalStore } from "react";

import type { ShelfManifestEntry } from "./shelf-rows";

type ShelfManifest = ReadonlyMap<string, ShelfManifestEntry>;
type ManifestSnapshot =
  | { status: "idle" | "loading" | "error" }
  | { status: "ready"; entries: ShelfManifest };

const IDLE: ManifestSnapshot = { status: "idle" };
let manifestSnapshot: ManifestSnapshot = IDLE;
let manifestPromise: Promise<ShelfManifest> | null = null;
const listeners = new Set<() => void>();

function publishManifest(snapshot: ManifestSnapshot): void {
  manifestSnapshot = snapshot;
  for (const listener of listeners) {
    listener();
  }
}

/**
 * Lazily fetch the Shelf's article manifest (a static JSON route — see
 * app/shelf/manifest.json/route.ts) and index it by slug. Cached at module
 * scope, mirroring components/search/search-data.ts, so the Shelf's several
 * client components share one fetch instead of each re-fetching or building
 * their own slug-keyed Map.
 */
export function loadShelfManifest(): Promise<ShelfManifest> {
  if (manifestPromise) {
    return manifestPromise;
  }

  const request = Promise.resolve()
    .then(() => fetch("/shelf/manifest.json"))
    .then((response) => {
      if (!response.ok) {
        throw new Error(`Shelf manifest request failed (${response.status})`);
      }
      return response.json() as Promise<ShelfManifestEntry[]>;
    })
    .then((entries) => {
      const indexed = new Map(entries.map((entry) => [entry.slug, entry]));
      if (manifestPromise === request) {
        publishManifest({ status: "ready", entries: indexed });
      }
      return indexed;
    })
    .catch((error: unknown) => {
      if (manifestPromise === request) {
        manifestPromise = null;
        publishManifest({ status: "error" });
      }
      throw error;
    });
  manifestPromise = request;
  publishManifest({ status: "loading" });
  return request;
}

export function requestShelfManifest(): void {
  loadShelfManifest().catch(() => undefined);
}

/** Test-only: clears the module-level cache so the next call refetches. */
export function resetShelfManifestCache(): void {
  manifestPromise = null;
  manifestSnapshot = IDLE;
}

function subscribeManifest(listener: () => void): () => void {
  listeners.add(listener);
  if (manifestSnapshot.status === "idle") {
    requestShelfManifest();
  }
  return () => {
    listeners.delete(listener);
  };
}

const subscribeInactive = () => () => undefined;
const getIdleSnapshot = (): ManifestSnapshot => IDLE;
const getManifestSnapshot = (): ManifestSnapshot => manifestSnapshot;

export function useShelfManifest(active: boolean): ManifestSnapshot {
  return useSyncExternalStore(
    active ? subscribeManifest : subscribeInactive,
    active ? getManifestSnapshot : getIdleSnapshot,
    getIdleSnapshot
  );
}
