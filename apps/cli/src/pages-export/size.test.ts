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

test("allows both limits exactly and reports each exceeded limit", () => {
  expect(exportBudgetViolations({ bytes: 900_000_000, files: 60_000 })).toEqual(
    []
  );
  expect(exportBudgetViolations({ bytes: 900_000_001, files: 60_000 })).toEqual(
    ["900000001 bytes exceeds 900000000 bytes"]
  );
  expect(exportBudgetViolations({ bytes: 900_000_000, files: 60_001 })).toEqual(
    ["60001 files exceeds 60000 files"]
  );
  expect(
    exportBudgetViolations({ bytes: 900_000_001, files: 60_001 })
  ).toHaveLength(2);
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

test("budget CLI fails with exact raw bytes when over the limit", async () => {
  const out = await mkdtemp(join(tmpdir(), "pages-budget-"));
  try {
    const payload = join(out, "payload");
    await writeFile(payload, "");
    await truncate(payload, 900_000_001);
    const command = Bun.spawn(
      [process.execPath, join(import.meta.dir, "size.ts"), "budget", out],
      { stderr: "pipe", stdout: "pipe" }
    );
    const [exit, stdout, stderr] = await Promise.all([
      command.exited,
      new Response(command.stdout).text(),
      new Response(command.stderr).text(),
    ]);
    expect(exit).toBe(1);
    expect(stdout).toContain("1 files, 900000001 bytes");
    expect(stderr).toContain("900000001 bytes exceeds 900000000 bytes");
  } finally {
    await rm(out, { recursive: true, force: true });
  }
});
