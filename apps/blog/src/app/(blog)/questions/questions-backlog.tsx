"use client";

import { Button } from "@ui-sdk/react/button";
import { useState, useSyncExternalStore } from "react";

import { createBacklogStore } from "./questions-data";
import { QuestionsWorklist } from "./questions-worklist";

const NOTE_CLASS =
  "mt-10 font-mono text-[11px] text-foreground-subtle uppercase tracking-[0.16em]";

/**
 * Fetches the static backlog, then hands it to the worklist. The split is what
 * keeps the corpus out of the page: the server renders only the shell and the
 * headline counts, so the questions travel once, as a cacheable JSON chunk,
 * rather than as prerendered HTML *and* the flight payload beside it.
 */
export function QuestionsBacklog() {
  const [store] = useState(createBacklogStore);
  const state = useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
    store.getServerSnapshot
  );
  if (state.status === "ready") {
    return <QuestionsWorklist concepts={state.concepts} />;
  }

  return (
    <>
      <p className={NOTE_CLASS} role="status">
        {state.status === "failed"
          ? "The worklist failed to load."
          : "Loading the worklist…"}
      </p>
      {state.status === "failed" && (
        <Button
          className="text-brand hover:text-foreground mt-2 font-mono text-[11px] tracking-[0.16em] uppercase"
          data-appearance="editorial"
          onClick={store.retry}
          type="button"
        >
          Retry worklist
        </Button>
      )}
    </>
  );
}
