"use client";

import { useSyncExternalStore } from "react";

import { watchPlaces } from "./fragment-place";

/**
 * The router's history state for the page on screen, kept from before a jump.
 * A fragment link the browser follows by itself adds a history entry without
 * that state, and the router ignores an entry it has no state for: coming
 * Back to it from another page changes the URL and leaves the other page on
 * screen.
 */
let known: { page: string; state: unknown } | null = null;

function currentPage() {
  return window.location.pathname + window.location.search;
}

function remember() {
  const { state } = window.history;
  if (state !== null) {
    known = { page: currentPage(), state };
  }
}

function recordEntry() {
  if (window.history.state !== null) {
    return;
  }
  if (known?.page === currentPage()) {
    // The same page, so the same state. The router stores state it wrote
    // itself as it is; a URL here would make it start a navigation of its
    // own, which cancels a link the reader has just followed.
    window.history.replaceState(known.state, "");
    return;
  }
  window.history.replaceState(null, "", window.location.href);
}

function subscribe() {
  remember();
  const unwatchPlaces = watchPlaces();
  // Capture: the state has to be read before the click's jump replaces it.
  document.addEventListener("click", remember, true);
  window.addEventListener("popstate", remember);
  window.addEventListener("hashchange", recordEntry);
  return () => {
    unwatchPlaces();
    document.removeEventListener("click", remember, true);
    window.removeEventListener("popstate", remember);
    window.removeEventListener("hashchange", recordEntry);
    known = null;
  };
}

function nothing() {
  return null;
}

/**
 * Keeps Back working after a jump to a fragment of the current page: a table
 * of contents entry, a heading anchor, the skip link, an issue volume. Those
 * are plain anchors (they must be, for `:target` and `hashchange`). Back then
 * shows the right page, at the place the reader left it. The root layout keeps
 * this mounted while the router replaces the page content.
 */
export function FragmentHistory() {
  useSyncExternalStore(subscribe, nothing, nothing);
  return null;
}
