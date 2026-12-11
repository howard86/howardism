import type { OpenQuestionConcept } from "@howardism/article-contract/manifests/open-questions";

type BacklogState =
  | { status: "loading" | "failed" }
  | { status: "ready"; concepts: OpenQuestionConcept[] };

const LOADING: BacklogState = { status: "loading" };
const FAILED: BacklogState = { status: "failed" };

async function fetchBacklog(signal: AbortSignal): Promise<BacklogState> {
  const { pathname } = window.location;
  const directory = pathname.endsWith("/") ? pathname : `${pathname}/`;
  const response = await fetch(`${directory}backlog.json`, { signal });
  if (!response.ok) {
    return FAILED;
  }
  const concepts: OpenQuestionConcept[] = await response.json();
  return { status: "ready", concepts };
}

export function createBacklogStore() {
  let snapshot: BacklogState = LOADING;
  let notify: (() => void) | undefined;
  let request: AbortController | undefined;

  const load = () => {
    if (!notify || request) {
      return;
    }
    const controller = new AbortController();
    request = controller;
    snapshot = LOADING;
    notify();

    fetchBacklog(controller.signal)
      .catch(() => FAILED)
      .then((result) => {
        if (controller.signal.aborted) {
          return;
        }
        request = undefined;
        snapshot = result;
        notify?.();
      });
  };

  return {
    getSnapshot: () => snapshot,
    getServerSnapshot: () => LOADING,
    subscribe(onChange: () => void) {
      notify = onChange;
      if (snapshot.status === "loading") {
        load();
      }
      return () => {
        notify = undefined;
        request?.abort();
        request = undefined;
      };
    },
    retry() {
      if (snapshot.status === "failed") {
        load();
      }
    },
  };
}
