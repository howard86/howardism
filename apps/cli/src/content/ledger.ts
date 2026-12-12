import { lstat, open, readFile, rename, rm } from "node:fs/promises";
import { basename, dirname, resolve } from "node:path";
import {
  ContentLockSchema,
  digestSchema,
} from "@howardism/article-contract/manifests/content-release";
import { z } from "zod";
import { gitText } from "./history-git";
import { REPO_ROOT } from "./paths";
import { releaseKey } from "./release";
import type { ObjectStore } from "./store";
import { canonicalPath, withDirectoryLock } from "./workspace";

export const CONTENT_LOCK_PATH = "apps/blog/content.lock.json";
const LEDGER_FILE = "howardism-content-publication-ledger.json";
const publishedAtSchema = z.iso.datetime();

const PublicationLedgerSchema = z
  .strictObject({
    current: digestSchema.nullable(),
    releases: z
      .array(
        z.strictObject({
          digest: digestSchema,
          publishedAt: publishedAtSchema,
          rollback: z.boolean().default(false),
          candidate: z.boolean().default(false),
        })
      )
      .min(1),
    gcApproved: z.boolean().default(false),
  })
  .refine(
    ({ current, releases }) =>
      current === null || releases.some(({ digest }) => digest === current),
    "Current release is absent from publication ledger"
  );
export type PublicationLedger = z.infer<typeof PublicationLedgerSchema>;

export async function resolveLedgerPath(
  override?: string,
  repo = REPO_ROOT
): Promise<string> {
  if (override !== undefined) {
    if (!override.trim()) {
      throw new Error("--ledger requires a file path");
    }
    return await canonicalPath(resolve(override));
  }
  const [main] = (
    await gitText(repo, ["worktree", "list", "--porcelain", "-z"])
  ).split("\0");
  if (!main.startsWith("worktree ")) {
    throw new Error(`Cannot determine the main Git checkout from ${repo}`);
  }
  return await canonicalPath(
    resolve(main.slice("worktree ".length), "..", LEDGER_FILE)
  );
}

export async function withLedgerLock<T>(
  path: string,
  operation: (path: string) => Promise<T>
): Promise<T> {
  const canonical = await canonicalPath(resolve(path));
  return await withDirectoryLock(`${canonical}.lock`, () =>
    operation(canonical)
  );
}

export async function readPublicationLedger(
  path: string
): Promise<PublicationLedger> {
  if (!(await lstat(path)).isFile()) {
    throw new Error(`Publication ledger must be a regular file: ${path}`);
  }
  return PublicationLedgerSchema.parse(
    JSON.parse(await readFile(path, "utf8"))
  );
}

export async function readLedgerForUpdate(
  path: string
): Promise<PublicationLedger> {
  try {
    return await readPublicationLedger(path);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      throw error;
    }
    return { current: null, releases: [], gcApproved: false };
  }
}

export async function readPinnedDigest(lockPath: string): Promise<string> {
  return ContentLockSchema.parse(await Bun.file(lockPath).json()).releaseSha256;
}

export async function findManifestPublishedAt(
  store: Pick<ObjectStore, "head">,
  digest: string
): Promise<string | null> {
  const metadata = await store.head(releaseKey(digestSchema.parse(digest)));
  if (metadata === null) {
    return null;
  }
  const modifiedAt = publishedAtSchema.safeParse(metadata.modifiedAt);
  if (!modifiedAt.success) {
    throw new Error(
      `Missing or invalid R2 manifest LastModified for release ${digest}`
    );
  }
  return modifiedAt.data;
}

export async function manifestPublishedAt(
  store: Pick<ObjectStore, "head">,
  digest: string
): Promise<string> {
  const publishedAt = await findManifestPublishedAt(store, digest);
  if (publishedAt === null) {
    throw new Error(`Missing R2 manifest for release ${digest}`);
  }
  return publishedAt;
}

export function recordPublication(
  ledger: PublicationLedger,
  digest: string,
  publishedAt: string,
  candidate: boolean
): void {
  const existing = ledger.releases.filter(
    (release) => release.digest === digest
  );
  if (existing.length === 0) {
    ledger.releases.push({
      digest,
      publishedAt,
      candidate,
      rollback: false,
    });
    return;
  }
  const observed = Date.parse(publishedAt);
  for (const release of existing) {
    const previous = Date.parse(release.publishedAt);
    if (
      observed !== previous &&
      Math.floor(previous / 1000) * 1000 !== observed
    ) {
      release.publishedAt = publishedAt;
    }
  }
}

export function setCurrentRelease(
  ledger: PublicationLedger,
  digest: string
): void {
  if (ledger.current !== digest) {
    ledger.gcApproved = false;
  }
  ledger.current = digest;
  for (const release of ledger.releases) {
    if (release.digest === digest) {
      release.candidate = false;
    }
  }
}

export function protectedDigests(
  ledger: PublicationLedger,
  now: Date
): string[] {
  const ordered = [...ledger.releases].sort(
    (a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt)
  );
  const cutoff = now.getTime() - 90 * 24 * 60 * 60 * 1000;
  const protectedSet = new Set<string>();
  if (ledger.current) {
    protectedSet.add(ledger.current);
  }
  const previous = new Set<string>();
  for (const release of ordered) {
    if (
      release.digest !== ledger.current &&
      !release.candidate &&
      previous.size < 10
    ) {
      previous.add(release.digest);
      protectedSet.add(release.digest);
    }
    if (
      Date.parse(release.publishedAt) >= cutoff ||
      release.rollback ||
      release.candidate
    ) {
      protectedSet.add(release.digest);
    }
  }
  return [...protectedSet].sort();
}

export async function writeAtomic(
  path: string,
  bytes: string,
  mode = 0o600,
  beforeRename?: () => Promise<void>
): Promise<void> {
  const temp = resolve(
    dirname(path),
    `.${basename(path)}-${crypto.randomUUID()}.tmp`
  );
  const file = await open(temp, "wx", mode);
  try {
    try {
      await file.writeFile(bytes);
    } finally {
      await file.close();
    }
    await beforeRename?.();
    await rename(temp, path);
  } finally {
    await rm(temp, { force: true });
  }
}

export async function writePublicationLedger(
  path: string,
  ledger: PublicationLedger
): Promise<void> {
  const parsed = PublicationLedgerSchema.parse(ledger);
  const bytes = `${JSON.stringify(parsed, null, 2)}\n`;
  if (
    (await Bun.file(path).exists()) &&
    (await Bun.file(path).text()) === bytes
  ) {
    return;
  }
  await writeAtomic(path, bytes);
}
