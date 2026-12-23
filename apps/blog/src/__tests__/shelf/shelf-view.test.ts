import { describe, expect, it } from "bun:test";
import type { ShelfRead } from "@/lib/shelf-view";
import {
  BUCKET_LABELS,
  bucketOf,
  computeShelfStats,
  DONE_PCT,
  isInProgress,
  isResumable,
  RESUME_MAX_PCT,
  SHELF_SORT_COMPARATORS,
} from "@/lib/shelf-view";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const NOW = 1_800_000_000_000;

const read = (overrides: Partial<ShelfRead>): ShelfRead => ({
  lastReadAt: NOW - HOUR,
  pct: 1,
  readingTime: 10,
  ...overrides,
});

describe("bucketOf", () => {
  it("assigns rolling 24h windows to the five labelled buckets", () => {
    const label = (age: number) => BUCKET_LABELS[bucketOf(NOW - age, NOW)];
    expect(label(23 * HOUR)).toBe("Today");
    expect(label(24 * HOUR)).toBe("Yesterday");
    expect(label(47 * HOUR)).toBe("Yesterday");
    expect(label(48 * HOUR)).toBe("Earlier this week");
    expect(label(6 * DAY)).toBe("Earlier this week");
    expect(label(7 * DAY)).toBe("Earlier this month");
    expect(label(30 * DAY)).toBe("Earlier this month");
    expect(label(31 * DAY)).toBe("Older");
  });
});

describe("SHELF_SORT_COMPARATORS", () => {
  const older = read({ lastReadAt: NOW - 2 * DAY, pct: 0.5, readingTime: 20 });
  const newer = read({ lastReadAt: NOW - HOUR, pct: 0.3, readingTime: 5 });
  const newest = read({ lastReadAt: NOW, pct: 0.3, readingTime: 5 });

  it("recent orders by last read, newest first", () => {
    expect([older, newer].sort(SHELF_SORT_COMPARATORS.recent)).toEqual([
      newer,
      older,
    ]);
  });

  it("progress orders by pct, ties broken by recency", () => {
    expect(
      [newer, older, newest].sort(SHELF_SORT_COMPARATORS.progress)
    ).toEqual([older, newest, newer]);
  });

  it("longest orders by reading time, ties broken by recency", () => {
    expect([newer, older, newest].sort(SHELF_SORT_COMPARATORS.longest)).toEqual(
      [older, newest, newer]
    );
  });
});

describe("computeShelfStats", () => {
  it("counts reads, the last week, and estimated hours", () => {
    const stats = computeShelfStats(
      [
        read({ lastReadAt: NOW - HOUR, pct: 1, readingTime: 30 }),
        read({ lastReadAt: NOW - 2 * DAY, pct: 0.5, readingTime: 60 }),
        read({ lastReadAt: NOW - 10 * DAY, pct: 1, readingTime: 30 }),
      ],
      NOW
    );
    expect(stats.notesRead).toBe(3);
    expect(stats.thisWeek).toBe(2);
    // 30×1 + 60×0.5 + 30×1 minutes = 1.5 hrs
    expect(stats.hours).toBe(1.5);
  });

  it("caps a read's contribution to hours at its full reading time", () => {
    const stats = computeShelfStats([read({ pct: 1.2, readingTime: 60 })], NOW);
    expect(stats.hours).toBe(1);
  });

  it("returns zeroes for an empty history", () => {
    expect(computeShelfStats([], NOW)).toEqual({
      notesRead: 0,
      thisWeek: 0,
      hours: 0,
    });
  });
});

describe("isInProgress", () => {
  it("treats reads below the done threshold as resumable", () => {
    expect(isInProgress(DONE_PCT - 0.01)).toBe(true);
    expect(isInProgress(DONE_PCT)).toBe(false);
    expect(isInProgress(1)).toBe(false);
  });
});

describe("isResumable", () => {
  it("accepts reads at the resume offer's ceiling and rejects reads past it", () => {
    expect(isResumable(RESUME_MAX_PCT)).toBe(true);
    expect(isResumable(0.9)).toBe(true);
    expect(isResumable(0.91)).toBe(false);
  });
});
