import { describe, expect, it } from "bun:test";

import { runWithConcurrency } from "../concurrency.ts";

const ITEM_COUNT = 40;
const CONCURRENCY = 8;

describe("images-to-webp transcode concurrency (O6)", () => {
  it("runs up to CONCURRENCY items at once and keeps results in input order", async () => {
    let inFlight = 0;
    let maxInFlight = 0;

    const items = Array.from({ length: ITEM_COUNT }, (_, i) => i);
    const results = await runWithConcurrency(items, CONCURRENCY, async (i) => {
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      await Bun.sleep(1); // yield, like an async transcode would
      inFlight -= 1;
      return { pngBytes: i + 1, webpBytes: i };
    });

    expect(maxInFlight).toBe(CONCURRENCY);

    // Order-preserving aggregation: totals line up with the input order
    // regardless of which worker finished a given item first.
    expect(results.map((r) => r.pngBytes)).toEqual(items.map((i) => i + 1));
    const pngTotal = results.reduce((sum, r) => sum + r.pngBytes, 0);
    expect(pngTotal).toBe(items.reduce((sum, i) => sum + i + 1, 0));
  });
});
