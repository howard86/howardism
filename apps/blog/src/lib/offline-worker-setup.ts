import { OFFLINE_WORKER_PATH } from "@/lib/offline-worker";

/**
 * Whether this page can use the offline worker. A first visit is "pending"
 * until the worker has installed and taken control of the page.
 */
export type OfflineWorkerStatus = "controlled" | "pending" | "unavailable";

const listeners = new Set<() => void>();
let installing = false;

function setInstalling(value: boolean): void {
  if (installing === value) {
    return;
  }
  installing = value;
  for (const listener of listeners) {
    listener();
  }
}

export function offlineWorkerStatus(): OfflineWorkerStatus {
  if (
    navigator.serviceWorker?.controller?.scriptURL ===
    `${window.location.origin}${OFFLINE_WORKER_PATH}`
  ) {
    return "controlled";
  }
  return installing ? "pending" : "unavailable";
}

export function subscribeToOfflineWorker(listener: () => void): () => void {
  const workers = navigator.serviceWorker;
  listeners.add(listener);
  workers?.addEventListener("controllerchange", listener);
  return () => {
    listeners.delete(listener);
    workers?.removeEventListener("controllerchange", listener);
  };
}

/**
 * Register the offline worker and report it as pending until it activates or
 * fails. A worker that was already active settles at once, so a page it does
 * not control (a forced reload) is reported as unavailable.
 */
export async function registerOfflineWorker(
  workers: ServiceWorkerContainer
): Promise<void> {
  setInstalling(true);
  try {
    const registration = await workers.register(OFFLINE_WORKER_PATH);
    const worker =
      registration.installing ?? registration.waiting ?? registration.active;
    const settle = () => {
      if (
        !worker ||
        worker.state === "activated" ||
        worker.state === "redundant"
      ) {
        worker?.removeEventListener("statechange", settle);
        setInstalling(false);
      }
    };
    worker?.addEventListener("statechange", settle);
    settle();
  } catch (error) {
    setInstalling(false);
    throw error;
  }
}

export function resetOfflineWorkerSetup(): void {
  installing = false;
}
