"use client";

import { useSyncExternalStore } from "react";

/**
 * A fragment link the browser follows by itself adds a history entry the
 * router knows nothing about. Coming Back to that entry from another page
 * changes the URL and leaves the other page on screen. Recording the entry
 * again through the History API lets the router attach its state to it.
 */
function recordEntry() {
  window.history.replaceState(null, "", window.location.href);
}

function subscribe() {
  window.addEventListener("hashchange", recordEntry);
  return () => window.removeEventListener("hashchange", recordEntry);
}

function nothing() {
  return null;
}

/**
 * Keeps Back working after a jump to a fragment of the current page: a table
 * of contents entry, a heading anchor, the skip link, an issue volume. Those
 * are plain anchors (they must be, for `:target` and `hashchange`). Mounted
 * once in the site shell; renders nothing.
 */
export function FragmentHistory() {
  useSyncExternalStore(subscribe, nothing, nothing);
  return null;
}
