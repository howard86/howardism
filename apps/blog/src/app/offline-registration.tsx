"use client";

import { usePathname } from "next/navigation";
import { useCallback, useSyncExternalStore } from "react";
import { offlineKeys } from "@/lib/offline-keys";
import type {
  OfflineWorkerMessage,
  OfflineWorkerUpdate,
} from "@/lib/offline-worker";
import { articleSlug, OFFLINE_EVENT } from "@/lib/offline-worker";

const enabled = Object.keys(offlineKeys).length > 0;
const getSnapshot = () => null;

function subscribeToWorker(): () => void {
  if (!(enabled && "serviceWorker" in navigator)) {
    return () => undefined;
  }

  const workers = navigator.serviceWorker;
  const messageReceived = (event: MessageEvent<OfflineWorkerUpdate | null>) => {
    if (event.data?.type === OFFLINE_EVENT) {
      window.dispatchEvent(
        new CustomEvent(OFFLINE_EVENT, {
          detail: { updated: event.data.updated },
        })
      );
    }
  };
  const refresh = () => {
    if (document.visibilityState === "visible") {
      workers.controller?.postMessage({
        type: "refresh",
      } satisfies OfflineWorkerMessage);
    }
  };

  workers.addEventListener("message", messageReceived);
  document.addEventListener("visibilitychange", refresh);
  window.addEventListener("online", refresh);
  workers.register("/sw.js").catch((error: unknown) => {
    console.warn("Could not register the offline reader", error);
  });

  return () => {
    workers.removeEventListener("message", messageReceived);
    document.removeEventListener("visibilitychange", refresh);
    window.removeEventListener("online", refresh);
  };
}

export function OfflineRegistration() {
  const pathname = usePathname();
  const slug = pathname && articleSlug(pathname);
  const subscribeToRead = useCallback(() => {
    if (!(slug && enabled && "serviceWorker" in navigator)) {
      return () => undefined;
    }

    let current = true;
    navigator.serviceWorker.ready.then((registration) => {
      if (current) {
        registration.active?.postMessage({
          type: "save",
          slug,
        } satisfies OfflineWorkerMessage);
      }
    });
    return () => {
      current = false;
    };
  }, [slug]);

  useSyncExternalStore(subscribeToWorker, getSnapshot, getSnapshot);
  useSyncExternalStore(subscribeToRead, getSnapshot, getSnapshot);
  return null;
}
