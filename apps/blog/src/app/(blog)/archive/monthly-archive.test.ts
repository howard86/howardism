import { describe, expect, it } from "bun:test";
import type { ReleaseEntry } from "@howardism/article-contract/manifests/release-history";

import { buildMonthlyArchive, formatArchiveMonth } from "./monthly-archive";

function release(
  date: string,
  added: string[],
  revised: string[]
): ReleaseEntry {
  return { date, new: added, no: 1, resolved: [], revised, sourcesGained: {} };
}

describe("monthly archive", () => {
  it("groups only public articles by month, prioritizing new over revised within a month", () => {
    const releases = [
      release("2025-12-21", ["alpha"], []),
      release("2026-01-05", ["beta", "private"], ["alpha", "removed"]),
      release("2026-01-25", [], ["beta", "alpha"]),
      release("2026-02-01", ["private"], []),
      release("2026-03-01", [], ["alpha"]),
    ];

    expect(buildMonthlyArchive(releases, new Set(["alpha", "beta"]))).toEqual([
      { month: "2026-03", added: [], revised: ["alpha"] },
      { month: "2026-01", added: ["beta"], revised: ["alpha"] },
      { month: "2025-12", added: ["alpha"], revised: [] },
    ]);
  });

  it("supports an empty history and formats month labels consistently", () => {
    expect(buildMonthlyArchive([], new Set())).toEqual([]);
    expect(formatArchiveMonth("2026-01")).toBe("January 2026");
  });
});
