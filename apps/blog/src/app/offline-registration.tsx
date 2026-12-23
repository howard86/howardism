"use client";

import { useSyncExternalStore } from "react";
import { offlineKeys } from "@/lib/offline-keys";
import type {
  OfflineWorkerMessage,
  OfflineWorkerProgress,
  OfflineWorkerUpdate,
} from "@/lib/offline-worker";
import { OFFLINE_EVENT, OFFLINE_PROGRESS } from "@/lib/offline-worker";
import { registerOfflineWorker } from "@/lib/offline-worker-setup";

const enabled = Object.keys(offlineKeys).length > 0;
const getSnapshot = () => null;

function subscribeToWorker(): () => void {
  if (!(enabled && "serviceWorker" in navigator)) {
    return () => undefined;
  }

  const workers = navigator.serviceWorker;
  const messageReceived = (
    event: MessageEvent<OfflineWorkerProgress | OfflineWorkerUpdate | null>
  ) => {
    const message = event.data;
    if (message?.type === OFFLINE_EVENT) {
      window.dispatchEvent(
        new CustomEvent(OFFLINE_EVENT, {
          detail: { paused: message.paused, updated: message.updated },
        })
      );
    } else if (message?.type === OFFLINE_PROGRESS) {
      window.dispatchEvent(
        new CustomEvent(OFFLINE_PROGRESS, {
          detail: { done: message.done, total: message.total },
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
  let subscribed = true;

  workers.addEventListener("message", messageReceived);
  workers.addEventListener("controllerchange", refresh);
  document.addEventListener("visibilitychange", refresh);
  window.addEventListener("online", refresh);
  registerOfflineWorker(workers)
    .then(() => {
      if (subscribed) {
        refresh();
      }
    })
    .catch((error: unknown) => {
      console.warn("Could not register the offline reader", error);
    });

  return () => {
    subscribed = false;
    workers.removeEventListener("message", messageReceived);
    workers.removeEventListener("controllerchange", refresh);
    document.removeEventListener("visibilitychange", refresh);
    window.removeEventListener("online", refresh);
  };
}

export function OfflineRegistration() {
  useSyncExternalStore(subscribeToWorker, getSnapshot, getSnapshot);
  return null;
}
