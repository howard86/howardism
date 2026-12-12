"use client";

import Link from "next/link";
import type {
  ChangeEvent,
  MouseEvent,
  KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { useCallback, useId, useRef, useState } from "react";
import { useJournal } from "../shell";
import "./search.css";

type Index = typeof import("./search-index");

const labels = {
  en: {
    close: "Close",
    concept: "Concept",
    essay: "Essay",
    failed: "Search could not load. Try again.",
    loading: "Loading search…",
    none: "No results.",
    prompt: "Search essays, tags, concepts, and questions",
    question: "Open question",
    search: "Search",
    tag: "Tag",
  },
  "zh-Hant": {
    close: "關閉",
    concept: "概念",
    essay: "文章",
    failed: "無法載入搜尋功能，請再試一次。",
    loading: "正在載入搜尋功能…",
    none: "沒有搜尋結果。",
    prompt: "搜尋文章、標籤、概念和開放問題",
    question: "開放問題",
    search: "搜尋",
    tag: "標籤",
  },
};

function isEditing(target: EventTarget | null) {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable ||
      target.closest("input, textarea, select, [role='textbox']") !== null)
  );
}

export function Search() {
  const { lang } = useJournal();
  const text = labels[lang];
  const titleId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const firstResult = useRef<HTMLAnchorElement>(null);
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState<Index | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      setIndex(await import("./search-index"));
    } catch {
      setFailed(true);
    }
  }, []);

  const open = useCallback(() => {
    if (!dialog.current || dialog.current.open) {
      return;
    }
    dialog.current.showModal();
    field.current?.focus();
    if (!index) {
      void load();
    }
  }, [index, load]);

  const attachDialog = useCallback(
    (element: HTMLDialogElement | null) => {
      dialog.current = element;
      if (!element) {
        return;
      }

      function handleKey(event: KeyboardEvent) {
        if (
          event.defaultPrevented ||
          event.isComposing ||
          event.repeat ||
          event.altKey ||
          event.shiftKey ||
          dialog.current?.open
        ) {
          return;
        }
        const slash = event.key === "/" && !event.ctrlKey && !event.metaKey;
        const chord =
          event.key.toLowerCase() === "k" && (event.ctrlKey || event.metaKey);
        if (chord || (slash && !isEditing(event.target))) {
          event.preventDefault();
          open();
        }
      }

      window.addEventListener("keydown", handleKey);
      return () => {
        window.removeEventListener("keydown", handleKey);
        dialog.current = null;
      };
    },
    [open]
  );

  const close = useCallback(() => {
    dialog.current?.close();
  }, []);

  const followResult = useCallback(
    (event: MouseEvent<HTMLAnchorElement>) => {
      close();
      if (
        event.button !== 0 ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey
      ) {
        return;
      }
      const destination = event.currentTarget;
      const { location } = window;
      if (
        destination.hash &&
        destination.pathname === location.pathname &&
        destination.search === location.search
      ) {
        event.preventDefault();
        if (location.hash === destination.hash) {
          document.getElementById(destination.hash.slice(1))?.scrollIntoView();
        } else {
          location.hash = destination.hash;
        }
      }
    },
    [close]
  );

  const handleDialogKey = useCallback(
    (event: ReactKeyboardEvent<HTMLDialogElement>) => {
      if (event.key === "Escape" && !event.nativeEvent.isComposing) {
        event.preventDefault();
        close();
      }
    },
    [close]
  );

  const handleEnter = useCallback(
    (event: ReactKeyboardEvent<HTMLInputElement>) => {
      if (event.key === "Enter" && !event.nativeEvent.isComposing) {
        event.preventDefault();
        firstResult.current?.click();
      }
    },
    []
  );

  const updateQuery = useCallback((event: ChangeEvent<HTMLInputElement>) => {
    setQuery(event.currentTarget.value);
  }, []);

  const results = index?.findEntries(query, lang) ?? [];
  const isEmpty = Boolean(index && query.trim()) && results.length === 0;

  return (
    <div data-journal-search="">
      <button
        aria-haspopup="dialog"
        aria-keyshortcuts="/ Control+K Meta+K"
        onClick={open}
        type="button"
      >
        {text.search}
      </button>
      <dialog
        aria-labelledby={titleId}
        className="journal-search"
        onKeyDown={handleDialogKey}
        ref={attachDialog}
      >
        <div className="journal-search-header">
          <h2 id={titleId}>{text.search}</h2>
          <button onClick={close} type="button">
            {text.close}
          </button>
        </div>
        <input
          aria-label={text.prompt}
          onChange={updateQuery}
          onKeyDown={handleEnter}
          placeholder={text.prompt}
          ref={field}
          type="search"
          value={query}
        />
        <output>
          {!(index || failed) && text.loading}
          {isEmpty ? text.none : null}
        </output>
        {failed ? (
          <button onClick={load} type="button">
            {text.failed}
          </button>
        ) : null}
        {results.length > 0 && (
          <ul>
            {results.map(({ href, kind, title }, position) => (
              <li key={href}>
                <Link
                  href={href}
                  onClick={followResult}
                  prefetch={false}
                  ref={position === 0 ? firstResult : undefined}
                >
                  <span>{title[lang]}</span>
                  <small>{text[kind]}</small>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </dialog>
    </div>
  );
}
