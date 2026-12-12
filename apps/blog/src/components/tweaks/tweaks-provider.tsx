"use client";

import type { ReactNode } from "react";
import {
  createContext,
  useContext,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import { applyToDom, readStorage } from "./persistence";
import type {
  JournalLanguage,
  Leading,
  Measure,
  Mode,
  TextSize,
  Tweaks,
} from "./types";
import { DEFAULT_TWEAKS, TWEAKS_STORAGE_KEY } from "./types";

export { readStorage } from "./persistence";

interface TweaksContextValue {
  setFocusMode: (focusMode: boolean) => void;
  setGloss: (gloss: boolean) => void;
  setJournalLang: (lang: JournalLanguage) => void;
  setLeading: (leading: Leading) => void;
  setMeasure: (measure: Measure) => void;
  setMode: (mode: Mode) => void;
  setTapToScroll: (tapToScroll: boolean) => void;
  setTextSize: (textSize: TextSize) => void;
  state: Tweaks;
}

const TweaksContext = createContext<TweaksContextValue | null>(null);
const REFLOW_PREFERENCES = new Set<keyof Tweaks>([
  "textSize",
  "leading",
  "measure",
  "focusMode",
]);

function writeStorage(tweaks: Tweaks) {
  try {
    localStorage.setItem(TWEAKS_STORAGE_KEY, JSON.stringify(tweaks));
  } catch {
    // storage quota exceeded or private browsing — silently ignore
  }
}

function getServerSnapshot() {
  return DEFAULT_TWEAKS;
}

function createTweaksStore() {
  let snapshot: Tweaks | undefined;
  const listeners = new Set<() => void>();

  function getSnapshot() {
    snapshot ??= readStorage();
    return snapshot;
  }

  function subscribe(listener: () => void) {
    applyToDom(getSnapshot());
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }

  function set<Key extends keyof Tweaks>(key: Key, value: Tweaks[Key]) {
    const previous = getSnapshot();
    if (previous[key] === value) {
      return;
    }
    if (REFLOW_PREFERENCES.has(key)) {
      document.dispatchEvent(new Event("howardism:before-reflow"));
    }
    snapshot = { ...previous, [key]: value };
    writeStorage(snapshot);
    applyToDom(snapshot);
    for (const listener of listeners) {
      listener();
    }
  }

  const setters = {
    setFocusMode: (value: boolean) => set("focusMode", value),
    setGloss: (value: boolean) => set("gloss", value),
    setJournalLang: (value: JournalLanguage) => set("journalLang", value),
    setLeading: (value: Leading) => set("leading", value),
    setMeasure: (value: Measure) => set("measure", value),
    setMode: (value: Mode) => set("mode", value),
    setTapToScroll: (value: boolean) => set("tapToScroll", value),
    setTextSize: (value: TextSize) => set("textSize", value),
  };
  return { getSnapshot, subscribe, setters };
}

export function TweaksProvider({ children }: { children: ReactNode }) {
  const [store] = useState(createTweaksStore);
  const { getSnapshot, subscribe, setters } = store;
  const state = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  const value = useMemo(() => ({ state, ...setters }), [state, setters]);

  return <TweaksContext value={value}>{children}</TweaksContext>;
}

export function useTweaks(): TweaksContextValue {
  const ctx = useOptionalTweaks();
  if (!ctx) {
    throw new Error("useTweaks must be used inside TweaksProvider");
  }
  return ctx;
}

export function useOptionalTweaks() {
  return useContext(TweaksContext);
}
