/// <reference lib="webworker" />

import { offlineKeys } from "@/lib/offline-keys";
import type { OfflineProgress } from "@/lib/offline-store";
import { offlineResponse, syncOfflineWithReport } from "@/lib/offline-store";
import type {
  OfflineWorkerMessage,
  OfflineWorkerProgress,
  OfflineWorkerUpdate,
} from "@/lib/offline-worker";
import {
  articleSlug,
  OFFLINE_EVENT,
  OFFLINE_PROGRESS,
  offlineRequest,
  respondOffline,
} from "@/lib/offline-worker";

declare const __OFFLINE_REVISION__: string;
declare const __OFFLINE_SHELL__: string[];

const worker = self as unknown as ServiceWorkerGlobalScope;
const enabled = Object.keys(offlineKeys).length > 0;
const shellPaths = new Set(__OFFLINE_SHELL__);
const shellPrefix = "howardism-offline-shell-";
const shellName = crypto.subtle
  .digest(
    "SHA-256",
    new TextEncoder().encode(
      JSON.stringify([__OFFLINE_REVISION__, ...[...shellPaths].sort()])
    )
  )
  .then(
    (digest) =>
      shellPrefix +
      Array.from(new Uint8Array(digest), (byte) =>
        byte.toString(16).padStart(2, "0")
      ).join("")
  );

let refreshing: Promise<void> | undefined;
let refreshAgain = false;

async function broadcast(
  message: OfflineWorkerProgress | OfflineWorkerUpdate
): Promise<void> {
  const clients = await worker.clients.matchAll({ type: "window" });
  for (const client of clients) {
    client.postMessage(message);
  }
}

function refreshOnce(): Promise<void> {
  // Progress posts queue up so none lands after the final update.
  let posted: Promise<void> = Promise.resolve();
  const onProgress = ({ done, total }: OfflineProgress) => {
    posted = posted
      .then(() => broadcast({ done, total, type: OFFLINE_PROGRESS }))
      .catch(() => undefined);
  };
  return syncOfflineWithReport({ onProgress })
    .then(async ({ paused, updated }) => {
      await posted;
      await broadcast({ paused, type: OFFLINE_EVENT, updated });
    })
    .catch(async (error: unknown) => {
      console.warn("Could not refresh offline articles", error);
      // Let open pages drop a progress bar that will never finish.
      try {
        await posted;
        await broadcast({ type: OFFLINE_EVENT, updated: 0 });
      } catch {
        // The pages are gone, so there is nobody to tell.
      }
    });
}

async function refreshQueued(): Promise<void> {
  refreshAgain = false;
  await refreshOnce();
  if (refreshAgain) {
    await refreshQueued();
  }
}

function refresh(afterCurrent: boolean): Promise<void> {
  if (refreshing && afterCurrent) {
    refreshAgain = true;
  }
  refreshing ??= refreshQueued().finally(() => {
    refreshing = undefined;
  });
  return refreshing;
}

function slugFromUrl(url: string): string | undefined {
  if (url) {
    const { origin, pathname } = new URL(url);
    if (origin === worker.location.origin) {
      return articleSlug(pathname);
    }
  }
}

worker.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      if (enabled) {
        const shell = await caches.open(await shellName);
        await shell.addAll(
          [...shellPaths].map(
            (path) =>
              new Request(new URL(path, worker.location.origin), {
                cache: "reload",
              })
          )
        );
      }
      await worker.skipWaiting();
    })()
  );
});

worker.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const current = enabled ? await shellName : undefined;
      const names = await caches.keys();
      await Promise.all(
        names
          .filter((name) => name.startsWith(shellPrefix) && name !== current)
          .map((name) => caches.delete(name))
      );
      await worker.clients.claim();
      if (!enabled) {
        await worker.registration.unregister();
      }
    })()
  );
});

worker.addEventListener("fetch", (event) => {
  if (!enabled) {
    return;
  }
  const { request } = event;
  const route = offlineRequest(request, worker.location.origin, shellPaths);
  if (route) {
    event.respondWith(
      respondOffline(request, route, {
        network: (resource) => fetch(resource),
        shell: async (path) =>
          caches.match(new URL(path, worker.location.origin), {
            cacheName: await shellName,
          }),
        signed: (path) =>
          offlineResponse(path, async () => {
            const referrer = slugFromUrl(request.referrer);
            if (referrer || !event.clientId) {
              return referrer;
            }
            const client = await worker.clients.get(event.clientId);
            return slugFromUrl(client?.url ?? "");
          }),
      })
    );
  }
});

worker.addEventListener("message", (event) => {
  const message = event.data as OfflineWorkerMessage | null;
  if (enabled && message?.type === "refresh") {
    event.waitUntil(refresh(message.afterCurrent === true));
  }
});
