"use client";

import dynamic from "next/dynamic";
import type { ReactNode } from "react";
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
} from "react";

import { useKeyboardShortcut } from "@/hooks/use-keyboard-shortcut";
import type { EditorialLocale } from "@/lib/editorial/schemas";

const SearchPalette = dynamic(
  () => import("./search-palette").then((m) => m.SearchPalette),
  { ssr: false }
);

const WebMcpTools = dynamic(
  () => import("./webmcp-tools").then((m) => m.WebMcpTools),
  { ssr: false }
);

interface SearchContextValue {
  lang?: EditorialLocale;
  openSearch: () => void;
  /**
   * Start fetching the palette chunk without mounting it, so the first
   * Cmd+K / click opens instantly. Safe to call repeatedly — the module
   * registry dedupes.
   */
  warmSearch: () => void;
}

const SearchContext = createContext<SearchContextValue | null>(null);

/**
 * Owns the global command-palette open state and the Cmd/Ctrl+K shortcut, and
 * mounts the palette once for the whole app. Any descendant (e.g. the site bar's
 * search button) opens it via {@link useSearch}.
 *
 * Both children are mounted lazily on purpose. `next/dynamic` with
 * `ssr: false` defers *rendering*, not the fetch: rendering them
 * unconditionally pulled the palette, the WebMCP tools and fuse.js
 * down on every page load right after hydration. The palette now mounts on
 * first open (warmed on trigger hover/focus and on the first Cmd/Ctrl
 * chord), and the WebMCP tools only where `document.modelContext` exists —
 * Chrome 150 behind a flag, a no-op everywhere else.
 */
export function SearchProvider({
  children,
  lang,
}: {
  children: ReactNode;
  lang?: EditorialLocale;
}) {
  const [open, setOpen] = useState(false);
  const [paletteMounted, setPaletteMounted] = useState(false);
  const [webMcpSupported, setWebMcpSupported] = useState(false);

  const warmSearch = useCallback(() => {
    import("./search-palette").catch(() => {
      // Warming is best-effort: the real mount re-imports and surfaces failures.
    });
  }, []);

  const openSearch = useCallback(() => {
    if (document.querySelector("dialog.er-drawer[open]")) {
      return;
    }
    setPaletteMounted(true);
    setOpen(true);
  }, []);

  const searchShortcutRef = useKeyboardShortcut<HTMLSpanElement>(
    "k",
    openSearch,
    {
      ctrlOrMeta: true,
    }
  );
  const attachSearch = useCallback(
    (node: HTMLSpanElement | null) => {
      if (!node) {
        return;
      }
      const { ownerDocument } = node;
      setWebMcpSupported(
        typeof ownerDocument.modelContext?.registerTool === "function"
      );
      const detachShortcut = searchShortcutRef(node);
      const warmOnModifier = (event: KeyboardEvent) => {
        if (event.metaKey || event.ctrlKey) {
          ownerDocument.removeEventListener("keydown", warmOnModifier);
          warmSearch();
        }
      };
      ownerDocument.addEventListener("keydown", warmOnModifier);
      return () => {
        ownerDocument.removeEventListener("keydown", warmOnModifier);
        detachShortcut?.();
      };
    },
    [searchShortcutRef, warmSearch]
  );

  const value = useMemo(
    () => ({ lang, openSearch, warmSearch }),
    [lang, openSearch, warmSearch]
  );

  return (
    <SearchContext value={value}>
      {children}
      <span hidden ref={attachSearch} />
      {paletteMounted ? (
        <SearchPalette lang={lang} onOpenChange={setOpen} open={open} />
      ) : null}
      {webMcpSupported ? <WebMcpTools /> : null}
    </SearchContext>
  );
}

export function useSearch(): SearchContextValue {
  const ctx = useContext(SearchContext);
  if (!ctx) {
    throw new Error("useSearch must be used within a SearchProvider");
  }
  return ctx;
}
