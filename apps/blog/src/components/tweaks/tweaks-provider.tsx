"use client";

import type { ReactNode } from "react";
import {
  createContext,
  useContext,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import type { Mode, TextSize, Tweaks } from "./types";
import { DEFAULT_TWEAKS, TWEAKS_STORAGE_KEY } from "./types";

interface TweaksContextValue {
  setFocusMode: (focusMode: boolean) => void;
  setMode: (mode: Mode) => void;
  setTapToScroll: (tapToScroll: boolean) => void;
  setTextSize: (textSize: TextSize) => void;
  state: Tweaks;
}

const TweaksContext = createContext<TweaksContextValue | null>(null);

function applyToDom(tweaks: Tweaks) {
  document.documentElement.classList.toggle("dark", tweaks.mode === "dark");
  document.documentElement.dataset.textSize = tweaks.textSize;
}

export function readStorage(): Tweaks {
  try {
    const raw = localStorage.getItem(TWEAKS_STORAGE_KEY);
    if (!raw) {
      return DEFAULT_TWEAKS;
    }
    const parsed = JSON.parse(raw) as Partial<Tweaks>;
    const focusMode = parsed.focusMode ?? DEFAULT_TWEAKS.focusMode;
    const mode = parsed.mode ?? DEFAULT_TWEAKS.mode;
    const tapToScroll = parsed.tapToScroll ?? DEFAULT_TWEAKS.tapToScroll;
    const textSize = parsed.textSize ?? DEFAULT_TWEAKS.textSize;
    if (
      focusMode === DEFAULT_TWEAKS.focusMode &&
      mode === DEFAULT_TWEAKS.mode &&
      tapToScroll === DEFAULT_TWEAKS.tapToScroll &&
      textSize === DEFAULT_TWEAKS.textSize
    ) {
      return DEFAULT_TWEAKS;
    }
    return { focusMode, mode, tapToScroll, textSize };
  } catch {
    return DEFAULT_TWEAKS;
  }
}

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
    snapshot = { ...previous, [key]: value };
    writeStorage(snapshot);
    if (key === "mode" || key === "textSize") {
      applyToDom(snapshot);
    }
    for (const listener of listeners) {
      listener();
    }
  }

  return {
    getSnapshot,
    subscribe,
    setFocusMode: (value: boolean) => set("focusMode", value),
    setMode: (value: Mode) => set("mode", value),
    setTapToScroll: (value: boolean) => set("tapToScroll", value),
    setTextSize: (value: TextSize) => set("textSize", value),
  };
}

export function TweaksProvider({ children }: { children: ReactNode }) {
  const [store] = useState(createTweaksStore);
  const {
    getSnapshot,
    subscribe,
    setFocusMode,
    setMode,
    setTapToScroll,
    setTextSize,
  } = store;
  const state = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  const value = useMemo(
    () => ({ state, setFocusMode, setMode, setTapToScroll, setTextSize }),
    [state, setFocusMode, setMode, setTapToScroll, setTextSize]
  );

  return <TweaksContext value={value}>{children}</TweaksContext>;
}

export function useTweaks(): TweaksContextValue {
  const ctx = useContext(TweaksContext);
  if (!ctx) {
    throw new Error("useTweaks must be used inside TweaksProvider");
  }
  return ctx;
}
