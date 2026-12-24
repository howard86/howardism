"use client";

import type { ReactNode, SyntheticEvent } from "react";
import { useCallback, useState, useSyncExternalStore } from "react";

/**
 * How often each fragment has been asked for while the archive is on screen:
 * once per `hashchange` to it and once per click on a link to it. The click
 * counts because a link to the fragment the URL already names changes nothing
 * the browser reports.
 */
const requests = new Map<string, number>();
const listeners = new Set<() => void>();

function record(hash: string) {
  requests.set(hash, (requests.get(hash) ?? 0) + 1);
  for (const listener of listeners) {
    listener();
  }
}

function onHashChange() {
  record(window.location.hash);
}

function onClick(event: MouseEvent) {
  // A click that opens the link elsewhere asks nothing of this page.
  const elsewhere =
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey;
  if (elsewhere || !(event.target instanceof Element)) {
    return;
  }
  const hash = event.target.closest("a[href^='#']")?.getAttribute("href");
  if (hash) {
    record(hash);
  }
}

function subscribe(listener: () => void) {
  if (listeners.size === 0) {
    window.addEventListener("hashchange", onHashChange);
    document.addEventListener("click", onClick);
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      window.removeEventListener("hashchange", onHashChange);
      document.removeEventListener("click", onClick);
      requests.clear();
    }
  };
}

/** Rises each time `hash` is asked for; the fragment in the URL counts once. */
function timesAsked(hash: string) {
  return (requests.get(hash) ?? 0) + (window.location.hash === hash ? 1 : 0);
}

function neverAsked() {
  return 0;
}

/**
 * One older issue, folded away until asked for. It opens whenever the URL
 * fragment names it or a link to it is followed, so an issue volume (or a URL
 * someone shared) lands on the issue's articles and not on a closed row. It
 * never folds by itself: folding the previous issue while the browser scrolls
 * to the next would move the next one out from under the reader.
 */
export function OlderIssue({
  children,
  id,
  summary,
}: {
  children: ReactNode;
  /** The id of the row this issue sits in, which a fragment would name. */
  id: string;
  summary: ReactNode;
}) {
  const getAsked = useCallback(() => timesAsked(`#${id}`), [id]);
  const asked = useSyncExternalStore(subscribe, getAsked, neverAsked);
  const [seen, setSeen] = useState(0);
  const [open, setOpen] = useState(false);
  if (asked !== seen) {
    setSeen(asked);
    if (asked > seen) {
      setOpen(true);
    }
  }
  const handleToggle = useCallback(
    (event: SyntheticEvent<HTMLDetailsElement>) => {
      setOpen(event.currentTarget.open);
    },
    []
  );
  return (
    <details className="group" onToggle={handleToggle} open={open}>
      <summary className="flex cursor-pointer list-none flex-wrap items-baseline justify-between gap-x-4 gap-y-2 py-2 hover:underline [&::-webkit-details-marker]:hidden">
        {summary}
      </summary>
      {children}
    </details>
  );
}
