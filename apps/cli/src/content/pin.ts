import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { ContentLockSchema } from "@howardism/article-contract/manifests/content-release";
import {
  manifestPublishedAt,
  readLedgerForUpdate,
  recordPublication,
  setCurrentRelease,
  withLedgerLock,
  writeAtomic,
  writePublicationLedger,
} from "./ledger";
import { BLOG_ROOT } from "./paths";
import { prepareContent } from "./prepare";
import type { ObjectStore } from "./store";
import { withDirectoryLock } from "./workspace";

/** Verify every referenced object and application contract before changing the pin. */
export async function pinRelease(
  digest: string,
  store: ObjectStore,
  blogRoot = BLOG_ROOT,
  ledgerPath?: string
): Promise<void> {
  const lock = ContentLockSchema.parse({
    schemaVersion: 1,
    releaseSha256: digest,
  });
  const scratch = await mkdtemp(resolve(tmpdir(), "howardism-pin-"));
  try {
    await Bun.write(
      resolve(scratch, "content.lock.json"),
      `${JSON.stringify(lock)}\n`
    );
    const pin = async (path?: string) => {
      const ledger = path ? await readLedgerForUpdate(path) : undefined;
      await prepareContent({ blogRoot: scratch, profile: "full", store });
      await withDirectoryLock(
        resolve(blogRoot, ".content-prepare-lock"),
        async () => {
          await writeAtomic(
            resolve(blogRoot, "content.lock.json"),
            `${JSON.stringify(lock, null, 2)}\n`,
            0o644,
            async () => {
              if (ledger && path) {
                recordPublication(
                  ledger,
                  digest,
                  await manifestPublishedAt(store, digest),
                  false
                );
                setCurrentRelease(ledger, digest);
                await writePublicationLedger(path, ledger);
              }
            }
          );
        }
      );
    };
    if (ledgerPath) {
      await withLedgerLock(ledgerPath, pin);
    } else {
      await pin();
    }
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}
