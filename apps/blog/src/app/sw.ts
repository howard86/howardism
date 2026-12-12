/// <reference lib="webworker" />

import { offlineResponse, saveOffline, syncOffline } from "@/lib/offline-store";
import type {
  OfflineWorkerMessage,
  OfflineWorkerUpdate,
} from "@/lib/offline-worker";
import {
  articleSlug,
  OFFLINE_EVENT,
  offlineRequest,
  respondOffline,
} from "@/lib/offline-worker";

declare const __OFFLINE_REVISION__: string;
declare const __OFFLINE_SHELL__: string[];

const worker = self as unknown as ServiceWorkerGlobalScope;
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

async function notifyClients(updated: number): Promise<void> {
  const clients = await worker.clients.matchAll({ type: "window" });
  for (const client of clients) {
    client.postMessage({
      type: OFFLINE_EVENT,
      updated,
    } satisfies OfflineWorkerUpdate);
  }
}

function refresh(): Promise<void> {
  refreshing ??= syncOffline()
    .then(notifyClients)
    .catch((error: unknown) => {
      console.warn("Could not refresh offline articles", error);
    })
    .finally(() => {
      refreshing = undefined;
    });
  return refreshing;
}

worker.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const shell = await caches.open(await shellName);
      await shell.addAll(
        [...shellPaths].map(
          (path) =>
            new Request(new URL(path, worker.location.origin), {
              cache: "reload",
            })
        )
      );
      await worker.skipWaiting();
    })()
  );
});

worker.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const current = await shellName;
      const names = await caches.keys();
      await Promise.all(
        names
          .filter((name) => name.startsWith(shellPrefix) && name !== current)
          .map((name) => caches.delete(name))
      );
      await worker.clients.claim();
      await refresh();
    })()
  );
});

worker.addEventListener("fetch", (event) => {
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
        signed: offlineResponse,
      })
    );
  }
});

worker.addEventListener("message", (event) => {
  const message = event.data as OfflineWorkerMessage | null;
  if (message?.type === "refresh") {
    event.waitUntil(refresh());
  } else if (
    message?.type === "save" &&
    typeof message.slug === "string" &&
    articleSlug(`/articles/${message.slug}`) === message.slug
  ) {
    event.waitUntil(
      (async () => {
        try {
          await refreshing;
          await saveOffline(message.slug);
          await notifyClients(0);
        } catch (error) {
          console.warn("Could not save an offline article", error);
        }
      })()
    );
  }
});
