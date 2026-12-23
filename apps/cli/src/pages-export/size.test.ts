import { expect, test } from "bun:test";
import {
  mkdir,
  mkdtemp,
  rm,
  symlink,
  truncate,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { exportBudgetViolations, measureExport } from "./size";

test("warns over the chosen size and fails only near GitHub's cap", () => {
  const levels = (bytes: number, files: number) =>
    exportBudgetViolations({ bytes, files }).map(({ level }) => level);

  expect(levels(700_000_000, 7500)).toEqual([]);
  expect(levels(700_000_001, 7500)).toEqual(["warn"]);
  expect(levels(950_000_000, 7500)).toEqual(["warn"]);
  expect(levels(950_000_001, 7500)).toEqual(["fail"]);
  expect(levels(700_000_000, 7501)).toEqual(["warn"]);
  expect(levels(950_000_001, 7501)).toEqual(["fail", "warn"]);
});

test("measures actual file sizes, including hidden deployment files", async () => {
  const out = await mkdtemp(join(tmpdir(), "pages-budget-"));
  try {
    const hiddenDir = join(out, ".well-known");
    await mkdir(hiddenDir);
    const feed = "<lastBuildDate>2026-12-13</lastBuildDate>";
    await Promise.all([
      writeFile(join(out, "feed.xml"), feed),
      writeFile(join(hiddenDir, "marker.json"), "{}"),
    ]);
    expect(await measureExport(out)).toEqual({
      bytes: feed.length + 2,
      files: 2,
    });

    await symlink(join(out, "feed.xml"), join(out, "linked.xml"));
    await expect(measureExport(out)).rejects.toThrow(
      "Unsupported export entry"
    );
  } finally {
    await rm(out, { recursive: true, force: true });
  }
});

const runBudget = async (bytes: number) => {
  const out = await mkdtemp(join(tmpdir(), "pages-budget-"));
  try {
    const payload = join(out, "payload");
    await writeFile(payload, "");
    await truncate(payload, bytes);
    const command = Bun.spawn(
      [process.execPath, join(import.meta.dir, "size.ts"), "budget", out],
      { stderr: "pipe", stdout: "pipe" }
    );
    const [exit, stdout, stderr] = await Promise.all([
      command.exited,
      new Response(command.stdout).text(),
      new Response(command.stderr).text(),
    ]);
    return { exit, stdout, stderr };
  } finally {
    await rm(out, { recursive: true, force: true });
  }
};

test("budget CLI warns and passes over the chosen size", async () => {
  const { exit, stdout } = await runBudget(700_000_001);
  expect(exit).toBe(0);
  expect(stdout).toContain("1 files, 700000001 bytes");
  expect(stdout).toContain(
    "::warning title=Export size budget::700000001 bytes exceeds 700000000 bytes"
  );
});

test("budget CLI fails with exact raw bytes near GitHub's cap", async () => {
  const { exit, stderr } = await runBudget(950_000_001);
  expect(exit).toBe(1);
  expect(stderr).toContain("950000001 bytes exceeds 950000000 bytes");
});
