"use client";

import {
  useCallback,
  useDeferredValue,
  useMemo,
  useSyncExternalStore,
} from "react";

const HIGHLIGHT_ALL = "article-find";
const HIGHLIGHT_ACTIVE = "article-find-active";
const BODY_SELECTOR = "[data-article-body]";
const MIN_QUERY_LENGTH = 2;

function prefersReducedMotion(): boolean {
  return (
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false
  );
}

// Injected at runtime rather than living in globals.css: Turbopack's build-time
// CSS parser does not recognise the `::highlight()` pseudo-element and drops the
// rules. Browsers parse them fine, so we add them to <head> on first use.
const STYLE_ELEMENT_ID = "article-find-highlight-styles";
const HIGHLIGHT_CSS = `::highlight(${HIGHLIGHT_ALL}){background-color:oklch(from var(--brand) l c h / 0.22);}
::highlight(${HIGHLIGHT_ACTIVE}){background-color:var(--brand);color:var(--primary-foreground);}
.dark ::highlight(${HIGHLIGHT_ALL}){background-color:oklch(from var(--brand) l c h / 0.34);}`;
function ensureHighlightStyles(document: Document): void {
  if (document.getElementById(STYLE_ELEMENT_ID)) {
    return;
  }
  const style = document.createElement("style");
  style.id = STYLE_ELEMENT_ID;
  style.textContent = HIGHLIGHT_CSS;
  document.head.appendChild(style);
}

export interface FindHighlights {
  /** Total matches in the article body. */
  count: number;
  /** 0-based index of the active match, or -1 when there are none. */
  current: number;
  goNext: () => void;
  goPrev: () => void;
}

interface TextNodeEntry {
  lower: string;
  node: Node;
}

/**
 * Every text node under `root`, with its text lowercased once. The article
 * body is static MDX, so this survives the whole find session — otherwise the
 * whole body is walked and lowercased again on every keystroke.
 */
function indexTextNodes(root: HTMLElement): TextNodeEntry[] {
  const entries: TextNodeEntry[] = [];
  const walker = root.ownerDocument.createTreeWalker(
    root,
    NodeFilter.SHOW_TEXT
  );

  let node = walker.nextNode();
  while (node) {
    entries.push({ node, lower: node.nodeValue?.toLowerCase() ?? "" });
    node = walker.nextNode();
  }
  return entries;
}

/**
 * False for text the reader cannot see, such as the collapsed Sources list: a
 * match there has no box to highlight or scroll to. Asked per query instead of
 * being stored with the index, because a disclosure can open or close while
 * the find bar is up.
 */
function isRendered(node: Node): boolean {
  return node.parentElement?.checkVisibility?.() ?? true;
}

/**
 * Build a Range for every case-insensitive occurrence of `query` in rendered
 * text, in order.
 */
function collectRanges(
  document: Document,
  entries: readonly TextNodeEntry[],
  query: string
): Range[] {
  const ranges: Range[] = [];
  const needle = query.toLowerCase();

  for (const { node, lower } of entries) {
    let from = lower.indexOf(needle);
    if (from !== -1 && !isRendered(node)) {
      continue;
    }
    while (from !== -1) {
      const range = document.createRange();
      range.setStart(node, from);
      range.setEnd(node, from + needle.length);
      ranges.push(range);
      from = lower.indexOf(needle, from + needle.length);
    }
  }
  return ranges;
}

const NO_MATCHES = { count: 0, current: -1 };
const getServerSnapshot = () => NO_MATCHES;

function showMatch(range: Range, behavior: ScrollBehavior): void {
  const target = range.startContainer.parentElement;
  // The search dialog previews the count while the article is inert.
  if (target && !target.closest("[inert]")) {
    target.scrollIntoView({ block: "center", behavior });
  }
}

function createFindController() {
  let indexedRoot: HTMLElement | null = null;
  let entries: TextNodeEntry[] = [];
  let scrolledFor: string | null = null;
  let snapshot = NO_MATCHES;
  let notify: (() => void) | null = null;
  let move: ((offset: number) => void) | null = null;

  const publish = (next: typeof NO_MATCHES) => {
    snapshot = next;
    notify?.();
  };

  const match = (document: Document, query: string) => {
    const root = document.querySelector<HTMLElement>(BODY_SELECTOR);
    if (indexedRoot !== root) {
      indexedRoot = root;
      entries = root ? indexTextNodes(root) : [];
      scrolledFor = null;
    }

    if (
      !root ||
      query.length < MIN_QUERY_LENGTH ||
      typeof CSS === "undefined" ||
      !CSS.highlights ||
      typeof Highlight === "undefined"
    ) {
      scrolledFor = null;
      publish(NO_MATCHES);
      return;
    }

    const ranges = collectRanges(document, entries, query);
    if (ranges.length === 0) {
      scrolledFor = null;
      publish(NO_MATCHES);
      return;
    }

    ensureHighlightStyles(document);
    const registry = CSS.highlights;
    const all = new Highlight(...ranges);
    let current = 0;
    registry.set(HIGHLIGHT_ALL, all);
    registry.set(HIGHLIGHT_ACTIVE, new Highlight(ranges[current]));
    if (scrolledFor !== query) {
      scrolledFor = query;
      showMatch(ranges[current], prefersReducedMotion() ? "auto" : "smooth");
    }
    publish({ count: ranges.length, current });

    const moveMatch = (offset: number) => {
      if (registry.get(HIGHLIGHT_ALL) !== all) {
        return;
      }
      current = (current + offset + ranges.length) % ranges.length;
      const range = ranges[current];
      registry.set(HIGHLIGHT_ACTIVE, new Highlight(range));
      // A second smooth scroll can cancel the first one mid-page in WebKit.
      showMatch(range, "instant");
      publish({ count: ranges.length, current });
    };
    move = moveMatch;

    return () => {
      if (move === moveMatch) {
        move = null;
      }
      if (registry.get(HIGHLIGHT_ALL) === all) {
        registry.delete(HIGHLIGHT_ACTIVE);
        registry.delete(HIGHLIGHT_ALL);
      }
    };
  };

  return {
    getSnapshot: () => snapshot,
    goNext: () => move?.(1),
    goPrev: () => move?.(-1),
    subscribe: (query: string, onChange: () => void) => {
      notify = onChange;
      let disposeMatches = match(document, query);
      // Opening or closing a disclosure changes which matches are rendered.
      // `toggle` does not bubble, so listen in the capture phase.
      const root = indexedRoot;
      const rematch = () => {
        disposeMatches?.();
        disposeMatches = match(document, query);
      };
      root?.addEventListener("toggle", rematch, true);
      return () => {
        root?.removeEventListener("toggle", rematch, true);
        disposeMatches?.();
        notify = null;
      };
    },
  };
}

/**
 * Highlight every occurrence of `query` in the article body via the CSS Custom
 * Highlight API — no DOM mutation, so it never fights React's ownership of the
 * rendered MDX. Returns the match count, the active index, and prev/next
 * controls that move the lone "active" highlight and scroll it into view.
 * Inert (count 0) when `active` is false, the query is too short, or the
 * browser lacks the API.
 */
export function useFindHighlights(
  query: string,
  active: boolean,
  slug: string | null
): FindHighlights {
  // Rebuilding the ranges is synchronous over the whole article body, so let
  // the find input paint the typed character before matching against it.
  const deferredQuery = useDeferredValue(query).trim();
  const controller = useMemo(
    () => (active && slug !== null ? createFindController() : null),
    [active, slug]
  );
  const subscribe = useCallback(
    (onChange: () => void) =>
      controller?.subscribe(deferredQuery, onChange) ?? noMove,
    [controller, deferredQuery]
  );
  const matches = useSyncExternalStore(
    subscribe,
    controller?.getSnapshot ?? getServerSnapshot,
    getServerSnapshot
  );

  return {
    ...matches,
    goNext: controller?.goNext ?? noMove,
    goPrev: controller?.goPrev ?? noMove,
  };
}

const noMove = () => undefined;
