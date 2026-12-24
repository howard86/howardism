import { afterEach, describe, expect, it, mock, spyOn } from "bun:test";

import {
  clearReadingData,
  getHistory,
  getHistoryForExport,
  getProgressForExport,
  getSaved,
  getSavedForExport,
  getSavedSlugSet,
  isSaved,
  mergeReadingHistory,
  mergeReadingProgress,
  mergeSavedList,
  perSlugKey,
  recordProgress,
  removeFromHistory,
  resetReadingStoreCache,
  restoreReading,
  subscribeReadingStore,
  toggleSave,
} from "@/lib/reading-store";

afterEach(() => {
  localStorage.clear();
  resetReadingStoreCache();
});

const HISTORY_KEY = "howardism:reading-history";
const SAVED_KEY = "howardism:reading-saved";
const CAP = 50;

describe("reading-store", () => {
  it("records a read once it crosses the 25% threshold", () => {
    recordProgress("alpha", 0.3);
    const history = getHistory();
    expect(history).toHaveLength(1);
    expect(history[0]?.slug).toBe("alpha");
    expect(history[0]?.pct).toBe(0.3);
  });

  it("ignores scrolls below the 25% threshold", () => {
    recordProgress("barely", 0.1);
    expect(getHistory()).toHaveLength(0);
  });

  it("moves a re-read slug to the front and refreshes its progress", () => {
    recordProgress("alpha", 0.3);
    recordProgress("beta", 0.4);
    recordProgress("alpha", 0.9);
    const history = getHistory();
    expect(history.map((entry) => entry.slug)).toEqual(["alpha", "beta"]);
    expect(history[0]?.pct).toBe(0.9);
  });

  it("caps history at 50, evicting the oldest read and its resume state", () => {
    for (let i = 0; i <= CAP; i += 1) {
      localStorage.setItem(
        perSlugKey(`slug-${i}`),
        JSON.stringify({ headingId: "h", pct: 0.5 })
      );
      recordProgress(`slug-${i}`, 0.5);
    }

    const history = getHistory();
    expect(history).toHaveLength(CAP);
    // slug-0 was the oldest read — evicted past the cap...
    expect(history.some((entry) => entry.slug === "slug-0")).toBe(false);
    // ...and its per-slug resume state is dropped with it.
    expect(localStorage.getItem(perSlugKey("slug-0"))).toBeNull();
    // The newest read survives, resume state intact.
    expect(history[0]?.slug).toBe(`slug-${CAP}`);
    expect(localStorage.getItem(perSlugKey(`slug-${CAP}`))).not.toBeNull();
  });

  it("returns an empty history when storage is empty or corrupt", () => {
    expect(getHistory()).toEqual([]);
    localStorage.setItem(HISTORY_KEY, "{not-json");
    expect(getHistory()).toEqual([]);
  });

  it("removes one read and drops its per-slug resume state, leaving the rest", () => {
    localStorage.setItem(
      perSlugKey("beta"),
      JSON.stringify({ headingId: "h", pct: 0.5 })
    );
    recordProgress("alpha", 0.3);
    recordProgress("beta", 0.4);

    removeFromHistory("beta");

    expect(getHistory().map((entry) => entry.slug)).toEqual(["alpha"]);
    expect(localStorage.getItem(perSlugKey("beta"))).toBeNull();
  });

  it("returns the removed entry and its stored resume string", () => {
    localStorage.setItem(
      perSlugKey("beta"),
      JSON.stringify({ headingId: "h", pct: 0.5 })
    );
    recordProgress("alpha", 0.3);
    recordProgress("beta", 0.4);

    const removed = removeFromHistory("beta");

    expect(removed?.entry.slug).toBe("beta");
    expect(removed?.entry.pct).toBe(0.4);
    expect(removed?.resume).toBe(JSON.stringify({ headingId: "h", pct: 0.5 }));
  });

  it("returns null for a slug with no entry", () => {
    expect(removeFromHistory("never-read")).toBeNull();
  });

  it("puts a removed read back between the older and newer reads", () => {
    const resume = JSON.stringify({ headingId: "h", pct: 0.4 });
    localStorage.setItem(perSlugKey("beta"), resume);
    localStorage.setItem(
      HISTORY_KEY,
      JSON.stringify([
        { slug: "gamma", pct: 0.5, lastReadAt: 30, firstReadAt: 20 },
        { slug: "beta", pct: 0.4, lastReadAt: 20, firstReadAt: 10 },
        { slug: "alpha", pct: 0.3, lastReadAt: 10, firstReadAt: 5 },
      ])
    );
    const removed = removeFromHistory("beta");
    if (removed === null) {
      throw new Error("beta should have been removed");
    }
    expect(removed.resume).toBe(resume);

    restoreReading(removed);

    const history = getHistory();
    expect(history.map((entry) => entry.slug)).toEqual([
      "gamma",
      "beta",
      "alpha",
    ]);
    expect(history[1]).toEqual(removed.entry);
    expect(localStorage.getItem(HISTORY_KEY)).toBe(JSON.stringify(history));
    expect(localStorage.getItem(perSlugKey("beta"))).toBe(resume);
  });

  it("changes nothing when the slug is in history again", () => {
    recordProgress("alpha", 0.3);
    recordProgress("beta", 0.4);
    const removed = removeFromHistory("beta");
    if (removed === null) {
      throw new Error("beta should have been removed");
    }
    recordProgress("beta", 0.9);
    const newer = getHistory();

    restoreReading(removed);

    expect(getHistory().map((entry) => entry.slug)).toEqual(["beta", "alpha"]);
    expect(getHistory()[0]?.pct).toBe(0.9);
    expect(getHistory()).toEqual(newer);
  });

  it("merges an undo with another tab's writes before the storage event arrives", () => {
    recordProgress("alpha", 0.4);
    const removed = removeFromHistory("alpha");
    if (removed === null) {
      throw new Error("alpha should have been removed");
    }
    const newer = {
      slug: "beta",
      pct: 0.7,
      lastReadAt: removed.entry.lastReadAt + 1,
      firstReadAt: removed.entry.lastReadAt + 1,
    };
    localStorage.setItem(HISTORY_KEY, JSON.stringify([newer]));

    restoreReading(removed);

    expect(getHistory()).toEqual([newer, removed.entry]);
    expect(JSON.parse(localStorage.getItem(HISTORY_KEY) ?? "[]")).toEqual([
      newer,
      removed.entry,
    ]);
  });

  it("preserves a newer read of the removed article before the storage event arrives", () => {
    recordProgress("alpha", 0.4);
    const removed = removeFromHistory("alpha");
    if (removed === null) {
      throw new Error("alpha should have been removed");
    }
    const newer = {
      ...removed.entry,
      pct: 0.9,
      lastReadAt: removed.entry.lastReadAt + 1,
    };
    const stored = JSON.stringify([newer]);
    localStorage.setItem(HISTORY_KEY, stored);

    restoreReading(removed);

    expect(getHistory()).toEqual([newer]);
    expect(localStorage.getItem(HISTORY_KEY)).toBe(stored);
  });

  it("drops the undo at the cap instead of writing a read that cannot fit", () => {
    const entries = Array.from({ length: CAP }, (_, index) => ({
      slug: `slug-${index}`,
      pct: 0.5,
      lastReadAt: index + 1,
      firstReadAt: index + 1,
    }));
    localStorage.setItem(HISTORY_KEY, JSON.stringify(entries));
    localStorage.setItem(perSlugKey("slug-0"), '{"headingId":"h","pct":0.5}');
    const removed = removeFromHistory("slug-0");
    if (removed === null) {
      throw new Error("slug-0 should have been removed");
    }
    // The reader moved on: a new read fills the freed slot.
    recordProgress("fresh", 0.6);
    const before = localStorage.getItem(HISTORY_KEY);

    restoreReading(removed);

    // The restored entry cannot fit without evicting a newer read, so the
    // undo writes nothing at all — history and resume keys untouched.
    expect(localStorage.getItem(HISTORY_KEY)).toBe(before);
    expect(getHistory().map((entry) => entry.slug)).not.toContain("slug-0");
    expect(localStorage.getItem(perSlugKey("slug-0"))).toBeNull();
  });

  it("evicts the cut entries' resume keys when an undo pushes them out", () => {
    const entries = Array.from({ length: CAP }, (_, index) => ({
      slug: `slug-${index}`,
      pct: 0.5,
      lastReadAt: index + 1,
      firstReadAt: index + 1,
    }));
    localStorage.setItem(HISTORY_KEY, JSON.stringify(entries));
    for (let index = 0; index < CAP; index += 1) {
      localStorage.setItem(
        perSlugKey(`slug-${index}`),
        JSON.stringify({ headingId: "h", pct: 0.5 })
      );
    }
    // Remove from the middle, then read a new article so the cut falls on
    // the oldest entry rather than the removed one.
    const removed = removeFromHistory("slug-24");
    if (removed === null) {
      throw new Error("slug-24 should have been removed");
    }
    recordProgress("fresh", 0.6);

    restoreReading(removed);

    const history = getHistory();
    expect(history).toHaveLength(CAP);
    expect(history.map((entry) => entry.slug)).toContain("slug-24");
    expect(history.map((entry) => entry.slug)).not.toContain("slug-0");
    // The evicted oldest read loses its resume state with the entry.
    expect(localStorage.getItem(perSlugKey("slug-0"))).toBeNull();
    expect(localStorage.getItem(perSlugKey("slug-24"))).toBe(
      JSON.stringify({ headingId: "h", pct: 0.5 })
    );
  });

  it("notifies subscribers when an undo restores a read", () => {
    recordProgress("alpha", 0.3);
    const removed = removeFromHistory("alpha");
    if (removed === null) {
      throw new Error("alpha should have been removed");
    }
    const listener = mock(() => undefined);
    const unsubscribe = subscribeReadingStore(listener);

    restoreReading(removed);
    unsubscribe();

    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("keeps a resume position written after the removal", () => {
    localStorage.setItem(
      perSlugKey("beta"),
      JSON.stringify({ headingId: "old", pct: 0.4 })
    );
    recordProgress("beta", 0.4);
    const removed = removeFromHistory("beta");
    if (removed === null) {
      throw new Error("beta should have been removed");
    }
    // The reader reopens the article and moves on before the undo lands.
    const newer = JSON.stringify({ headingId: "new", pct: 0.8 });
    localStorage.setItem(perSlugKey("beta"), newer);

    restoreReading(removed);

    expect(localStorage.getItem(perSlugKey("beta"))).toBe(newer);
    expect(getHistory().map((entry) => entry.slug)).toContain("beta");
  });

  it("swallows storage write errors instead of throwing (private browsing)", () => {
    const spy = spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("quota exceeded");
    });
    expect(() => recordProgress("gamma", 0.6)).not.toThrow();
    spy.mockRestore();
  });
});

describe("reading-store save-for-later", () => {
  it("toggles a save on and off, persisting and reporting the new state", () => {
    expect(isSaved("alpha")).toBe(false);

    expect(toggleSave("alpha")).toBe(true);
    expect(isSaved("alpha")).toBe(true);
    expect(getSaved().map((entry) => entry.slug)).toEqual(["alpha"]);

    expect(toggleSave("alpha")).toBe(false);
    expect(isSaved("alpha")).toBe(false);
    expect(getSaved()).toEqual([]);
  });

  it("orders saves newest-first", () => {
    toggleSave("alpha");
    toggleSave("beta");
    toggleSave("gamma");
    expect(getSaved().map((entry) => entry.slug)).toEqual([
      "gamma",
      "beta",
      "alpha",
    ]);
  });

  it("never caps the saved list", () => {
    for (let i = 0; i < 60; i += 1) {
      toggleSave(`slug-${i}`);
    }
    expect(getSaved()).toHaveLength(60);
  });

  it("returns an empty saved list when storage is empty or corrupt", () => {
    expect(getSaved()).toEqual([]);
    localStorage.setItem(SAVED_KEY, "{not-json");
    expect(getSaved()).toEqual([]);
  });
});

describe("reading history import", () => {
  it("merges earliest reads and keeps progress from the latest read per slug", () => {
    const original = [
      { slug: "alpha", firstReadAt: 20, lastReadAt: 40, pct: 0.7 },
    ];
    localStorage.setItem(HISTORY_KEY, JSON.stringify(original));
    const listener = mock(() => undefined);
    const unsubscribe = subscribeReadingStore(listener);

    mergeReadingHistory([
      { slug: "alpha", firstReadAt: 10, lastReadAt: 30, pct: 0.9 },
      { slug: "alpha", firstReadAt: 25, lastReadAt: 45, pct: 0.5 },
      { slug: "alpha", firstReadAt: 25, lastReadAt: 45, pct: 0.3 },
      { slug: "beta", lastReadAt: 50, pct: 0.6 },
    ]);
    unsubscribe();

    expect(getHistory()).toEqual([
      { slug: "beta", firstReadAt: 50, lastReadAt: 50, pct: 0.6 },
      { slug: "alpha", firstReadAt: 10, lastReadAt: 45, pct: 0.5 },
    ]);
    expect(JSON.parse(localStorage.getItem(HISTORY_KEY) ?? "null")).toEqual(
      getHistory()
    );
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("ignores unsafe slugs, invalid progress, and malformed dates", () => {
    recordProgress("alpha", 0.7);
    const before = getHistory();
    mergeReadingHistory({ history: before });
    mergeReadingHistory([
      { slug: "../unsafe", lastReadAt: 30, pct: 0.7 },
      { slug: "over", lastReadAt: 30, pct: 1.1 },
      { slug: "nan", lastReadAt: 30, pct: Number.NaN },
      { slug: "infinite", lastReadAt: Number.POSITIVE_INFINITY, pct: 0.7 },
      { slug: "negative", lastReadAt: -1, pct: 0.7 },
      { slug: "backwards", firstReadAt: 40, lastReadAt: 30, pct: 0.7 },
      { slug: "bad-first", firstReadAt: "10", lastReadAt: 30, pct: 0.7 },
      { slug: "alpha", lastReadAt: Date.now() + 86_400_000, pct: 0 },
      null,
    ]);
    expect(getHistory()).toBe(before);
  });

  it("fills available slots without letting newer imported entries evict local reads", () => {
    const original = {
      slug: "oldest",
      firstReadAt: 1,
      lastReadAt: 1,
      pct: 0.5,
    };
    const resume = JSON.stringify({ headingId: "intro", pct: 0.5 });
    localStorage.setItem(perSlugKey("oldest"), resume);
    localStorage.setItem(HISTORY_KEY, JSON.stringify([original]));
    mergeReadingHistory(
      Array.from({ length: CAP }, (_, index) => ({
        slug: `item-${index}`,
        lastReadAt: index + 2,
        pct: 0.5,
      }))
    );
    expect(getHistory()).toHaveLength(CAP);
    expect(getHistory()[0]?.slug).toBe("item-49");
    expect(getHistory().at(-1)).toEqual(original);
    expect(getHistory().some(({ slug }) => slug === "item-0")).toBe(false);
    expect(localStorage.getItem(perSlugKey("oldest"))).toBe(resume);

    const full = getHistory();
    mergeReadingHistory([{ slug: "newer", lastReadAt: 1000, pct: 0.8 }]);
    expect(getHistory()).toBe(full);
  });
});

describe("reading-store caching", () => {
  it("keeps snapshots stable and notifies subscribers after every mutation", () => {
    const history = getHistory();
    const saved = getSaved();
    const observations: string[] = [];
    const listener = mock(() => {
      observations.push(
        `${getHistory()[0]?.slug ?? ""}/${getSaved()[0]?.slug ?? ""}`
      );
    });
    const unsubscribe = subscribeReadingStore(listener);

    try {
      expect(getHistory()).toBe(history);
      expect(getSaved()).toBe(saved);
      recordProgress("ignored", 0.1);
      expect(listener).not.toHaveBeenCalled();

      recordProgress("alpha", 0.5);
      expect(getHistory()).not.toBe(history);
      expect(getSaved()).toBe(saved);
      recordProgress("alpha", 0.6);
      toggleSave("beta");
      removeFromHistory("alpha");
      clearReadingData();

      expect(observations).toEqual([
        "alpha/",
        "alpha/",
        "alpha/beta",
        "/beta",
        "/",
      ]);
    } finally {
      unsubscribe();
    }

    toggleSave("gamma");
    expect(listener).toHaveBeenCalledTimes(5);
  });

  it("getSavedSlugSet reflects isSaved/toggleSave immediately, not a stale cache", () => {
    expect(getSavedSlugSet().has("alpha")).toBe(false); // populates the cache
    toggleSave("alpha");
    expect(getSavedSlugSet().has("alpha")).toBe(true);
    expect(isSaved("alpha")).toBe(true);
  });

  it("invalidates the cache on a cross-tab storage event", () => {
    expect(getHistory()).toEqual([]); // populates the cache as empty
    // Same-tab writes never fire `storage` — seed localStorage directly (as
    // another tab would) and dispatch the event by hand.
    localStorage.setItem(
      HISTORY_KEY,
      JSON.stringify([
        { slug: "alpha", pct: 0.5, lastReadAt: 1, firstReadAt: 1 },
      ])
    );
    window.dispatchEvent(new StorageEvent("storage", { key: HISTORY_KEY }));
    expect(getHistory().map((entry) => entry.slug)).toEqual(["alpha"]);
  });

  it("publishes cross-tab changes and preserves unaffected snapshots", () => {
    recordProgress("alpha", 0.5);
    const history = getHistory();
    const listener = mock();
    const unsubscribe = subscribeReadingStore(listener);

    try {
      window.dispatchEvent(new StorageEvent("storage", { key: "unrelated" }));
      expect(listener).not.toHaveBeenCalled();

      localStorage.setItem(
        SAVED_KEY,
        JSON.stringify([{ slug: "beta", savedAt: 1 }])
      );
      window.dispatchEvent(new StorageEvent("storage", { key: SAVED_KEY }));
      expect(getHistory()).toBe(history);
      expect(isSaved("beta")).toBe(true);
      expect(listener).toHaveBeenCalledTimes(1);

      localStorage.clear();
      window.dispatchEvent(new StorageEvent("storage", { key: null }));
      expect(getHistory()).toHaveLength(0);
      expect(getSaved()).toHaveLength(0);
      expect(listener).toHaveBeenCalledTimes(2);
    } finally {
      unsubscribe();
    }
  });
});

describe("reading-store clearReadingData", () => {
  it("wipes history, the saved list, and every per-slug resume entry", () => {
    recordProgress("alpha", 0.4);
    toggleSave("beta");
    localStorage.setItem(
      perSlugKey("alpha"),
      JSON.stringify({ headingId: "h", pct: 0.4 })
    );
    localStorage.setItem(
      perSlugKey("gamma"),
      JSON.stringify({ headingId: "h", pct: 0.5 })
    );
    // An unrelated namespace must survive the wipe.
    localStorage.setItem("howardism:tweaks", "{}");

    clearReadingData();

    expect(getHistory()).toEqual([]);
    expect(getSaved()).toEqual([]);
    expect(localStorage.getItem(perSlugKey("alpha"))).toBeNull();
    expect(localStorage.getItem(perSlugKey("gamma"))).toBeNull();
    expect(localStorage.getItem("howardism:tweaks")).not.toBeNull();
  });
});

describe("reading-store export and merge", () => {
  it("reads the saved list, history and positions for export", () => {
    localStorage.setItem(
      SAVED_KEY,
      JSON.stringify([
        { slug: "alpha", savedAt: 5 },
        { slug: "alpha", savedAt: 4 },
        { slug: "Bad Slug", savedAt: 3 },
      ])
    );
    localStorage.setItem(
      HISTORY_KEY,
      JSON.stringify([
        { slug: "alpha", pct: 0.2, lastReadAt: 4 },
        { slug: "alpha", pct: 0.5, lastReadAt: 9 },
      ])
    );
    localStorage.setItem(
      perSlugKey("alpha"),
      JSON.stringify({ headingId: "intro", pct: 0.5 })
    );
    localStorage.setItem(perSlugKey("beta"), "not json");
    expect(getSavedForExport()).toEqual([{ slug: "alpha", savedAt: 5 }]);
    expect(getHistoryForExport()).toEqual([
      { slug: "alpha", pct: 0.5, lastReadAt: 9, firstReadAt: 4 },
    ]);
    expect(getProgressForExport()).toEqual({
      alpha: { headingId: "intro", pct: 0.5 },
    });
  });

  it("skips a corrupt position without dropping the rest", () => {
    localStorage.setItem(perSlugKey("alpha"), "not json");
    localStorage.setItem(
      perSlugKey("beta"),
      JSON.stringify({ headingId: "intro", pct: 0.5 })
    );
    expect(getProgressForExport()).toEqual({
      beta: { headingId: "intro", pct: 0.5 },
    });
  });

  it("unions the saved list and keeps the newest savedAt", () => {
    localStorage.setItem(
      SAVED_KEY,
      JSON.stringify([
        { slug: "alpha", savedAt: 10 },
        { slug: "beta", savedAt: 1 },
      ])
    );
    const added = mergeSavedList([
      { slug: "alpha", savedAt: 5 },
      { slug: "beta", savedAt: 7 },
      { slug: "gamma", savedAt: 20 },
      { slug: "future", savedAt: Date.now() + 10 * 60 * 1000 },
      "junk",
    ]);
    expect(added).toBe(1);
    expect(getSaved()).toEqual([
      { slug: "gamma", savedAt: 20 },
      { slug: "alpha", savedAt: 10 },
      { slug: "beta", savedAt: 7 },
    ]);
    expect(isSaved("gamma")).toBe(true);
    expect(mergeSavedList([{ slug: "alpha", savedAt: 1 }])).toBe(0);
    expect(mergeSavedList(null)).toBe(0);
  });

  it("keeps the local position and adds only missing ones", () => {
    localStorage.setItem(
      perSlugKey("alpha"),
      JSON.stringify({ headingId: "local", pct: 0.3 })
    );
    const added = mergeReadingProgress({
      alpha: { headingId: "remote", pct: 0.9 },
      beta: { headingId: "intro", pct: 0.5 },
      "Bad Slug": { headingId: "intro", pct: 0.5 },
      gamma: { headingId: "", pct: 0.5 },
    });
    expect(added).toBe(1);
    expect(getProgressForExport()).toEqual({
      alpha: { headingId: "local", pct: 0.3 },
      beta: { headingId: "intro", pct: 0.5 },
    });
  });

  it("can retry a saved-list import after a failed storage write", () => {
    const saved = [{ slug: "alpha", savedAt: 10 }];
    // Swap the global rather than spying on Storage.prototype: under happy-dom a
    // restored prototype spy can leave later spies in the file without effect.
    const storage = window.localStorage;
    const descriptor = Object.getOwnPropertyDescriptor(
      globalThis,
      "localStorage"
    );
    const full = new Proxy(storage, {
      get(target, key) {
        if (key === "setItem") {
          return () => {
            throw new DOMException("Storage is full", "QuotaExceededError");
          };
        }
        const value = Reflect.get(target, key);
        return typeof value === "function" ? value.bind(target) : value;
      },
    });
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      get: () => full,
    });
    try {
      expect(() => mergeSavedList(saved)).toThrow("Storage is full");
      expect(getSaved()).toEqual([]);
      expect(isSaved("alpha")).toBe(false);
    } finally {
      if (descriptor) {
        Object.defineProperty(globalThis, "localStorage", descriptor);
      }
    }
    expect(mergeSavedList(saved)).toBe(1);
    resetReadingStoreCache();
    expect(getSaved()).toEqual(saved);
    expect(isSaved("alpha")).toBe(true);
  });
});
