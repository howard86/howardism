import { mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import { digestSchema } from "@howardism/article-contract/manifests/content-release";
import type { PublicationLedger } from "./ledger";
import {
  protectedDigests,
  readPinnedDigest,
  readPublicationLedger,
  withLedgerLock,
  writeAtomic,
} from "./ledger";
import { loadRelease } from "./publish";
import { releaseKey, sha256 } from "./release";
import { RELEASE_MANIFEST_KEY, retentionPlan } from "./retention";
import type { MaintenanceStore } from "./store";
import {
  canonicalPath,
  maintenanceLockPath,
  withDirectoryLock,
} from "./workspace";

const GRACE_MS = 7 * 24 * 60 * 60 * 1000;

async function checkedInventory(
  store: MaintenanceStore,
  ledger: PublicationLedger
) {
  const known = new Map<string, number>();
  for (const { digest, publishedAt } of ledger.releases) {
    const key = releaseKey(digest);
    const second = Math.floor(Date.parse(publishedAt) / 1000);
    known.set(
      key,
      Math.max(second, known.get(key) ?? Number.NEGATIVE_INFINITY)
    );
  }
  const inventory = await store.list();
  for (const { key, modifiedAt } of inventory) {
    if (!RELEASE_MANIFEST_KEY.test(key)) {
      continue;
    }
    const recorded = known.get(key);
    if (recorded === undefined) {
      throw new Error(
        `R2 release manifest is absent from the publication ledger: ${key}`
      );
    }
    const observed = Math.floor(Date.parse(modifiedAt) / 1000);
    if (!Number.isFinite(observed) || observed > recorded) {
      throw new Error(
        `R2 release manifest timestamp is ahead of the publication ledger or invalid: ${key}`
      );
    }
  }
  return inventory;
}

function loadProtectedReleases(
  store: MaintenanceStore,
  ledger: PublicationLedger,
  now: Date
) {
  return Promise.all(
    protectedDigests(ledger, now).map(async (digest) => ({
      digest,
      release: await loadRelease(store, digest),
    }))
  );
}

async function checkedLedger(
  path: string,
  lockPath: string
): Promise<PublicationLedger> {
  const ledger = await readPublicationLedger(path);
  const pinned = await readPinnedDigest(lockPath);
  if (ledger.current !== pinned) {
    throw new Error(
      `Publication ledger current (${ledger.current ?? "unset"}) does not match the content lock (${pinned}) at ${lockPath}`
    );
  }
  return ledger;
}

async function assertLedgerUnchanged(
  path: string,
  lockPath: string,
  expectedSha256: string
): Promise<void> {
  const latest = await checkedLedger(path, lockPath);
  if (sha256(JSON.stringify(latest)) !== expectedSha256) {
    throw new Error("Publication ledger changed during GC");
  }
}

interface GarbageCollectionSource {
  ledgerPath: string;
  lockPath: string;
  store: MaintenanceStore;
}

export async function planGarbageCollection(
  options: GarbageCollectionSource & { planPath?: string; now?: Date }
) {
  return await withLedgerLock(options.ledgerPath, async (path) => {
    const ledger = await checkedLedger(path, options.lockPath);
    const now = options.now ?? new Date();
    const graceBefore = new Date(now.getTime() - GRACE_MS);
    const releases = await loadProtectedReleases(options.store, ledger, now);
    const plan = {
      schemaVersion: 1 as const,
      ledgerSha256: sha256(JSON.stringify(ledger)),
      graceBefore: graceBefore.toISOString(),
      ...retentionPlan(
        releases,
        await checkedInventory(options.store, ledger),
        graceBefore
      ),
    };
    await assertLedgerUnchanged(path, options.lockPath, plan.ledgerSha256);
    if (options.planPath) {
      const output = await canonicalPath(options.planPath);
      if (
        output === path ||
        output === (await canonicalPath(options.lockPath))
      ) {
        throw new Error(
          "GC plan path must differ from the publication ledger and content lock"
        );
      }
      await mkdir(dirname(output), { recursive: true });
      await writeAtomic(output, `${JSON.stringify(plan, null, 2)}\n`);
    }
    return plan;
  });
}

async function readReviewedPlan(
  path: string,
  approvedSha256: string,
  ledger: PublicationLedger
) {
  const bytes = await Bun.file(path).text();
  if (sha256(bytes) !== digestSchema.parse(approvedSha256)) {
    throw new Error("GC approval digest does not match the reviewed plan");
  }
  const reviewed = JSON.parse(bytes);
  if (
    reviewed?.schemaVersion !== 1 ||
    reviewed.ledgerSha256 !== sha256(JSON.stringify(ledger))
  ) {
    throw new Error("GC plan is stale");
  }
  const cutoff = Date.parse(reviewed.graceBefore);
  if (!Number.isFinite(cutoff) || cutoff > Date.now() - GRACE_MS) {
    throw new Error("GC grace cutoff is invalid");
  }
  return { reviewed, cutoff: new Date(cutoff) };
}

export async function applyGarbageCollection(
  options: GarbageCollectionSource & {
    planPath: string;
    approvedPlanSha256: string;
    maintenanceRoot: string;
    publicationFrozen: boolean;
  }
): Promise<void> {
  if (!options.publicationFrozen) {
    throw new Error(
      "GC requires an explicit publication freeze on every publisher host"
    );
  }
  await withDirectoryLock(
    await maintenanceLockPath(options.maintenanceRoot),
    async () =>
      await withLedgerLock(options.ledgerPath, async (path) => {
        const ledger = await checkedLedger(path, options.lockPath);
        if (!ledger.gcApproved) {
          throw new Error(
            "G6 retention activation is not approved in the publication ledger"
          );
        }
        const { reviewed, cutoff } = await readReviewedPlan(
          options.planPath,
          options.approvedPlanSha256,
          ledger
        );
        const releases = await loadProtectedReleases(
          options.store,
          ledger,
          new Date()
        );
        const fresh = retentionPlan(
          releases,
          await checkedInventory(options.store, ledger),
          cutoff
        );
        if (
          JSON.stringify(fresh.retainedReleases) !==
            JSON.stringify(reviewed.retainedReleases) ||
          JSON.stringify(fresh.candidates) !==
            JSON.stringify(reviewed.candidates)
        ) {
          throw new Error(
            "GC inventory or protected releases changed; regenerate and review the plan"
          );
        }
        const deleteChecked = async (key: string) => {
          await assertLedgerUnchanged(
            path,
            options.lockPath,
            reviewed.ledgerSha256
          );
          await options.store.delete(key);
        };
        for (const object of fresh.candidates) {
          // biome-ignore lint/performance/noAwaitInLoops: Keep deletion ordered and stop immediately on a provider failure.
          await deleteChecked(object.key);
        }
        process.stdout.write(
          `${JSON.stringify({ deletedObjects: fresh.candidates.length, deletedBytes: fresh.reclaimableBytes })}\n`
        );
      })
  );
}
