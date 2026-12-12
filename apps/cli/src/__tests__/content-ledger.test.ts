import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import {
  CONTENT_LOCK_PATH,
  readPublicationLedger,
  resolveLedgerPath,
  withLedgerLock,
} from "../content/ledger";
import { backfillPublicationLedger } from "../content/ledger-backfill";
import { releaseKey } from "../content/release";

test("backfill skips known retired manifests and fails on unknown missing manifests", async () => {
  const repo = await mkdtemp(resolve(tmpdir(), "content-ledger-test-"));
  try {
    const lockPath = resolve(repo, CONTENT_LOCK_PATH);
    const ledgerPath = resolve(repo, "ledger.json");
    const current = "a".repeat(64);
    const previous = "b".repeat(64);
    const candidate = "c".repeat(64);
    const retired = "d".repeat(64);
    const unknown = "e".repeat(64);
    const date = "2025-05-14T18:16:20.000Z";
    const precise = "2025-05-14T18:16:20.123Z";
    const retiredRow = {
      digest: retired,
      publishedAt: "2024-01-01T00:00:00.000Z",
      candidate: false,
      rollback: false,
    };
    const previousPins = Array.from({ length: 10 }, (_, index) => ({
      digest: index.toString(16).padStart(64, "0"),
      publishedAt: date,
      candidate: false,
      rollback: false,
    }));
    const lockJson = (releaseSha256: string) =>
      JSON.stringify({ schemaVersion: 1, releaseSha256 });
    await Bun.write(lockPath, lockJson(current));
    await Bun.write(
      ledgerPath,
      JSON.stringify({
        current: previous,
        gcApproved: true,
        releases: [
          { digest: previous, publishedAt: precise, rollback: true },
          { digest: candidate, publishedAt: date, candidate: true },
          retiredRow,
          ...previousPins,
        ],
      })
    );
    let missingPin = unknown;
    const readGit = (_repo: string, args: string[]) => {
      if (args[0] === "rev-parse") {
        return Promise.resolve("false\n");
      }
      if (args[0] === "rev-list") {
        expect(args).toEqual([
          "rev-list",
          "--objects",
          "--full-history",
          "HEAD",
          "--",
          CONTENT_LOCK_PATH,
        ]);
        return Promise.resolve(
          [previous, current, previous, retired, missingPin]
            .map((digest) => `${digest} ${CONTENT_LOCK_PATH}`)
            .join("\n")
        );
      }
      expect(args.slice(0, 2)).toEqual(["cat-file", "blob"]);
      return Promise.resolve(lockJson(args[2]));
    };
    const before = await Bun.file(ledgerPath).text();
    const reads: string[] = [];
    const options = {
      repo,
      ledgerPath,
      store: {
        head(key: string) {
          reads.push(key);
          if (key === releaseKey(unknown) || key === releaseKey(retired)) {
            return Promise.resolve(null);
          }
          return Promise.resolve({ bytes: 5, sha256: "", modifiedAt: date });
        },
      },
    };
    await expect(backfillPublicationLedger(options, readGit)).rejects.toThrow(
      unknown
    );
    expect(await Bun.file(ledgerPath).text()).toBe(before);
    missingPin = retired;
    reads.length = 0;
    await expect(backfillPublicationLedger(options, readGit)).resolves.toEqual({
      current,
      releases: 14,
    });
    expect(reads.sort()).toEqual([
      releaseKey(current),
      releaseKey(previous),
      releaseKey(retired),
    ]);
    expect(await readPublicationLedger(ledgerPath)).toEqual({
      current,
      gcApproved: false,
      releases: [
        {
          digest: previous,
          publishedAt: precise,
          candidate: false,
          rollback: true,
        },
        {
          digest: candidate,
          publishedAt: date,
          candidate: true,
          rollback: false,
        },
        retiredRow,
        ...previousPins,
        {
          digest: current,
          publishedAt: date,
          candidate: false,
          rollback: false,
        },
      ],
    });
    const approved = {
      ...(await readPublicationLedger(ledgerPath)),
      gcApproved: true,
    };
    const merged = `${JSON.stringify(approved, null, 2)}\n`;
    await Bun.write(ledgerPath, merged);
    await backfillPublicationLedger(options, readGit);
    expect(await Bun.file(ledgerPath).text()).toBe(merged);
    await withLedgerLock(ledgerPath, async () => {
      await expect(backfillPublicationLedger(options, readGit)).rejects.toThrow(
        "locked"
      );
    });
  } finally {
    await rm(repo, { recursive: true, force: true });
  }
});

test("backfill rejects missing manifests that the new current release protects", async () => {
  const repo = await mkdtemp(resolve(tmpdir(), "content-ledger-test-"));
  try {
    const lockPath = resolve(repo, CONTENT_LOCK_PATH);
    const ledgerPath = resolve(repo, "ledger.json");
    const oldCurrent = "f".repeat(64);
    const previous = Array.from({ length: 11 }, (_, index) => ({
      digest: (index + 1).toString(16).padStart(64, "0"),
      publishedAt: new Date(Date.UTC(2024, 0, 20 - index)).toISOString(),
      candidate: false,
      rollback: false,
    }));
    const [newCurrent] = previous;
    const eleventh = previous.at(-1);
    if (eleventh === undefined) {
      throw new Error("missing eleventh release");
    }
    const lockJson = (releaseSha256: string) =>
      JSON.stringify({ schemaVersion: 1, releaseSha256 });
    await Bun.write(lockPath, lockJson(newCurrent.digest));
    await Bun.write(
      ledgerPath,
      JSON.stringify({
        current: oldCurrent,
        gcApproved: true,
        releases: [
          {
            digest: oldCurrent,
            publishedAt: "2023-01-01T00:00:00.000Z",
            candidate: false,
            rollback: false,
          },
          ...previous,
        ],
      })
    );
    const readGit = (_repo: string, args: string[]) => {
      if (args[0] === "rev-parse") {
        return Promise.resolve("false\n");
      }
      if (args[0] === "rev-list") {
        return Promise.resolve(
          [newCurrent.digest, eleventh.digest]
            .map((digest) => `${digest} ${CONTENT_LOCK_PATH}`)
            .join("\n")
        );
      }
      return Promise.resolve(lockJson(args[2]));
    };
    const before = await Bun.file(ledgerPath).text();
    await expect(
      backfillPublicationLedger(
        {
          repo,
          ledgerPath,
          store: {
            head(key: string) {
              if (key === releaseKey(eleventh.digest)) {
                return Promise.resolve(null);
              }
              return Promise.resolve({
                bytes: 5,
                sha256: "",
                modifiedAt: newCurrent.publishedAt,
              });
            },
          },
        },
        readGit
      )
    ).rejects.toThrow(eleventh.digest);
    expect(await Bun.file(ledgerPath).text()).toBe(before);
  } finally {
    await rm(repo, { recursive: true, force: true });
  }
});

test("ledger path override is resolved without consulting Git", async () => {
  const path = resolve(tmpdir(), "custom-ledger.json");
  expect(await resolveLedgerPath(path, "/nonexistent")).toBe(
    resolve(
      await resolveLedgerPath(tmpdir(), "/nonexistent"),
      "custom-ledger.json"
    )
  );
});
