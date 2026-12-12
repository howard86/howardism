import { resolve } from "node:path";
import { ContentLockSchema } from "@howardism/article-contract/manifests/content-release";
import { runWithConcurrency } from "../concurrency";
import { gitText } from "./history-git";
import {
  CONTENT_LOCK_PATH,
  findManifestPublishedAt,
  protectedDigests,
  readLedgerForUpdate,
  readPinnedDigest,
  recordPublication,
  setCurrentRelease,
  withLedgerLock,
  writePublicationLedger,
} from "./ledger";
import type { ObjectStore } from "./store";

export async function backfillPublicationLedger(
  options: {
    repo: string;
    ledgerPath: string;
    store: Pick<ObjectStore, "head">;
  },
  readGit = gitText
): Promise<{ current: string; releases: number }> {
  const { repo, ledgerPath, store } = options;
  const lockPath = resolve(repo, CONTENT_LOCK_PATH);
  return await withLedgerLock(ledgerPath, async (path) => {
    const ledger = await readLedgerForUpdate(path);
    if (
      (await readGit(repo, ["rev-parse", "--is-shallow-repository"])).trim() !==
      "false"
    ) {
      throw new Error(
        "Publication ledger backfill requires a complete Git history"
      );
    }
    const current = await readPinnedDigest(lockPath);
    const listing = await readGit(repo, [
      "rev-list",
      "--objects",
      "--full-history",
      "HEAD",
      "--",
      CONTENT_LOCK_PATH,
    ]);
    const blobs = listing
      .split("\n")
      .filter((line) => line.endsWith(` ${CONTENT_LOCK_PATH}`));
    const historical = await runWithConcurrency(blobs, 8, async (line) => {
      const [oid] = line.split(" ");
      const bytes = await readGit(repo, ["cat-file", "blob", oid]);
      return ContentLockSchema.parse(JSON.parse(bytes)).releaseSha256;
    });
    const known = new Set(ledger.releases.map(({ digest }) => digest));
    const releases = await runWithConcurrency(
      [...new Set([current, ...historical])],
      8,
      async (digest) => {
        const publishedAt = await findManifestPublishedAt(store, digest);
        if (
          publishedAt === null &&
          (digest === current || !known.has(digest))
        ) {
          throw new Error(`Missing R2 manifest for release ${digest}`);
        }
        return { digest, publishedAt };
      }
    );
    if (current !== (await readPinnedDigest(lockPath))) {
      throw new Error(
        "Content lock changed during publication ledger backfill"
      );
    }
    for (const { digest, publishedAt } of releases) {
      if (publishedAt !== null) {
        recordPublication(ledger, digest, publishedAt, false);
      }
    }
    setCurrentRelease(ledger, current);
    // Missing manifests may only be skipped when they stay retired in the
    // ledger as it will be written; otherwise GC would need to load them.
    const retained = new Set(protectedDigests(ledger, new Date()));
    for (const { digest, publishedAt } of releases) {
      if (publishedAt === null && retained.has(digest)) {
        throw new Error(`Missing R2 manifest for release ${digest}`);
      }
    }
    await writePublicationLedger(path, ledger);
    return { current, releases: ledger.releases.length };
  });
}
