import { afterAll, afterEach, beforeAll, expect, test } from "bun:test";
import { cp, lstat, mkdir, mkdtemp, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import {
  ContentReleaseSchema,
  contentPathSchema,
} from "@howardism/article-contract/manifests/content-release";
import { planGarbageCollection } from "../content/gc";
import { readPublicationLedger } from "../content/ledger";
import { packCandidate } from "../content/pack";
import { contentPaths, REPO_ROOT } from "../content/paths";
import { pinRelease } from "../content/pin";
import { prepareContent, selectProfile } from "../content/prepare";
import { articleChanges, publishContent } from "../content/publish";
import {
  decodeObject,
  inventory,
  objectKey,
  packageRelease,
  releaseKey,
  sha256,
} from "../content/release";
import { retentionPlan } from "../content/retention";
import type { ObjectStore } from "../content/store";
import {
  checkAuthoringDirectory,
  exportBaseline,
  maintenanceLockPath,
  resolveAuthoringPath,
  withDirectoryLock,
} from "../content/workspace";
import { buildIndex } from "../search-index";
import { createTestContent } from "./content-test-fixture";

let fixtures: string;
const DIGEST_PATTERN = /^[a-f0-9]{64}$/u;
const MANIFEST_TIMESTAMP = "2025-05-14T18:16:20.000Z";
beforeAll(async () => {
  fixtures = await mkdtemp(resolve(tmpdir(), "content-shared-test-"));
  await createTestContent(fixtures);
});
afterAll(async () => {
  await rm(fixtures, { recursive: true, force: true });
});
const temps: string[] = [];
test("authoring rejects paths under the checkout through a symlink", async () => {
  const directory = await mkdtemp(resolve(tmpdir(), "authoring-path-"));
  temps.push(directory);
  const alias = resolve(directory, "checkout");
  await symlink(REPO_ROOT, alias);
  await expect(checkAuthoringDirectory(directory)).rejects.toThrow(
    "outside the application repository"
  );
  await symlink(resolve(directory, "missing"), resolve(directory, "dangling"));
  await expect(
    resolveAuthoringPath(resolve(directory, "dangling"))
  ).rejects.toThrow("Cannot resolve authoring path");
  await expect(
    resolveAuthoringPath(resolve(alias, "uncreated/manifest.json"))
  ).rejects.toThrow("outside the application repository");
  expect(await resolveAuthoringPath(resolve(directory, "external"))).toEndWith(
    "/external"
  );
});
afterEach(async () => {
  await Promise.all(
    temps.splice(0).map((path) => rm(path, { recursive: true, force: true }))
  );
});
async function temp(): Promise<string> {
  const path = await mkdtemp(resolve(tmpdir(), "content-release-test-"));
  temps.push(path);
  return path;
}
function memoryStore() {
  const objects = new Map<string, Uint8Array>();
  const reads: string[] = [];
  const writes: string[] = [];
  const store: ObjectStore = {
    get(key, maxBytes) {
      reads.push(key);
      const bytes = objects.get(key);
      if (!bytes || bytes.length > maxBytes) {
        throw new Error(`Missing/oversized: ${key}`);
      }
      return Promise.resolve(bytes);
    },
    head(key) {
      const bytes = objects.get(key);
      return Promise.resolve(
        bytes
          ? {
              bytes: bytes.length,
              sha256: sha256(bytes),
              modifiedAt: MANIFEST_TIMESTAMP,
            }
          : null
      );
    },
    putIfAbsent(key, bytes) {
      const existing = objects.get(key);
      if (existing && sha256(existing) !== sha256(bytes)) {
        throw new Error("Immutable conflict");
      }
      if (!existing) {
        writes.push(key);
        objects.set(key, bytes);
      }
      return Promise.resolve(undefined);
    },
  };
  return { store, objects, reads, writes };
}
async function seeded(source = fixtures) {
  const remote = memoryStore();
  const packaged = await packageRelease(source);
  for (const [digest, bytes] of packaged.objects) {
    remote.objects.set(objectKey(digest), bytes);
  }
  remote.objects.set(releaseKey(packaged.digest), packaged.bytes);
  const blogRoot = await temp();
  await Bun.write(
    resolve(blogRoot, "content.lock.json"),
    JSON.stringify({ schemaVersion: 1, releaseSha256: packaged.digest })
  );
  return { ...packaged, ...remote, blogRoot };
}

test("release packing is deterministic and restores every exact file", async () => {
  const first = await packageRelease(fixtures);
  const second = await packageRelease(fixtures);
  expect(first.digest).toBe(second.digest);
  expect(
    first.release.files.some(({ path }) => path === "data/journal.json")
  ).toBe(true);
  for (const file of first.release.files) {
    expect(
      decodeObject(
        file,
        first.objects.get(file.objectSha256) ?? new Uint8Array()
      )
    ).toEqual(
      new Uint8Array(await Bun.file(resolve(fixtures, file.path)).arrayBuffer())
    );
  }
});

test("legacy full release gets a verified empty journal and reuses the prepared tree", async () => {
  const source = await temp();
  await cp(fixtures, source, { recursive: true });
  await rm(resolve(source, "data/journal.json"));
  const remote = await seeded(source);
  const journal = Bun.file(resolve(remote.blogRoot, "src/data/journal.json"));
  await journal.write('{"featuredEssays":["stale"],"paths":[]}');
  const options = {
    profile: "full",
    scope: "production",
    blogRoot: remote.blogRoot,
    store: remote.store,
  } as const;
  await prepareContent(options);
  expect(await journal.json()).toEqual({ featuredEssays: [], paths: [] });
  remote.reads.length = 0;
  await prepareContent(options);
  expect(remote.reads).toEqual([]);
});

test("reject unsafe paths, duplicate destinations, false counts, sample and unsupported release schemas", async () => {
  for (const path of [
    "../secret",
    "/tmp/x",
    "content/articles/../x.mdx",
    "content/articles/a.mdx/evil",
    "content\\articles\\x.mdx",
    "data/credentials.json",
  ]) {
    expect(contentPathSchema.safeParse(path).success).toBe(false);
  }
  const { release } = await packageRelease(fixtures);
  for (const mutation of [
    { ...release, profile: "sample" },
    { ...release, schemaVersion: 2 },
    { ...release, files: [...release.files, release.files[0]] },
    { ...release, counts: { ...release.counts, assets: 0 } },
  ]) {
    expect(ContentReleaseSchema.safeParse(mutation).success).toBe(false);
  }
});

test("reject symlinks and corrupted stored or decoded content", async () => {
  const root = await temp();
  await cp(fixtures, root, { recursive: true });
  await symlink("/etc/passwd", resolve(root, "content/articles/evil.mdx"));
  await expect(inventory(root)).rejects.toThrow("Symlink");
  const { release, objects } = await packageRelease(fixtures);
  const [file] = release.files;
  expect(() => decodeObject(file, new Uint8Array([1, 2]))).toThrow(
    "Stored integrity"
  );
  expect(() =>
    decodeObject(
      { ...file, decodedSha256: "a".repeat(64) },
      objects.get(file.objectSha256) ?? new Uint8Array()
    )
  ).toThrow("Decoded integrity");
});

test("cold, warm and corrupted-cache preparation use exact pinned content without per-object HEAD", async () => {
  const remote = await seeded();
  await prepareContent({
    profile: "full",
    blogRoot: remote.blogRoot,
    store: {
      ...remote.store,
      head: () => {
        throw new Error("preparation must not HEAD");
      },
    },
  });
  const coldReads = remote.reads.filter((key) =>
    key.startsWith("objects/")
  ).length;
  expect(coldReads).toBe(remote.release.files.length);
  const state = await Bun.file(
    resolve(remote.blogRoot, ".content-state.json")
  ).text();
  await Bun.write(
    resolve(remote.blogRoot, "src/content/articles/obsolete.mdx"),
    "obsolete"
  );
  remote.reads.length = 0;
  await prepareContent({
    profile: "full",
    blogRoot: remote.blogRoot,
    store: remote.store,
  });
  expect(remote.reads).toEqual([releaseKey(remote.digest)]);
  expect(
    await Bun.file(resolve(remote.blogRoot, ".content-state.json")).text()
  ).toBe(state);
  expect(
    await Bun.file(
      resolve(remote.blogRoot, "src/content/articles/obsolete.mdx")
    ).exists()
  ).toBe(false);
  const cached = resolve(
    remote.blogRoot,
    ".next/cache/howardism-content",
    remote.release.files[0].objectSha256
  );
  await Bun.write(cached, "broken");
  const damagedFile = remote.release.files.at(0);
  if (!damagedFile) {
    throw new Error("Fixture release has no files");
  }
  const activeFile = resolve(remote.blogRoot, "src", damagedFile.path);
  const activeBytes = new Uint8Array(await Bun.file(activeFile).arrayBuffer());
  activeBytes[0] = (activeBytes[0] + 1) % 256;
  await Bun.write(activeFile, activeBytes);
  remote.reads.length = 0;
  await prepareContent({
    profile: "full",
    blogRoot: remote.blogRoot,
    store: remote.store,
  });
  expect(remote.reads.filter((key) => key.startsWith("objects/"))).toHaveLength(
    1
  );
  for (const file of remote.release.files) {
    expect(
      sha256(
        new Uint8Array(
          await Bun.file(
            resolve(remote.blogRoot, "src", file.path)
          ).arrayBuffer()
        )
      )
    ).toBe(file.decodedSha256);
  }
});

test("files sharing identical bytes are fetched once and counted once, cold or warm", async () => {
  const root = await temp();
  await cp(fixtures, root, { recursive: true });
  const [first, second] = (await inventory(root)).filter((path) =>
    path.startsWith("content/assets/")
  );
  await Bun.write(resolve(root, second), Bun.file(resolve(root, first)));
  const packaged = await packageRelease(root);
  const distinct = new Set(packaged.release.files.map((f) => f.objectSha256));
  expect(distinct.size).toBeLessThan(packaged.release.files.length);
  const remote = memoryStore();
  for (const [digest, bytes] of packaged.objects) {
    remote.objects.set(objectKey(digest), bytes);
  }
  remote.objects.set(releaseKey(packaged.digest), packaged.bytes);
  const blogRoot = await temp();
  await Bun.write(
    resolve(blogRoot, "content.lock.json"),
    JSON.stringify({ schemaVersion: 1, releaseSha256: packaged.digest })
  );
  const reports: {
    cacheHits: number;
    cacheMisses: number;
    decodeCalls: number;
    requiredObjects: number;
  }[] = [];
  for (let run = 0; run < 2; run += 1) {
    await prepareContent({
      profile: "full",
      blogRoot,
      store: remote.store,
      concurrency: 8,
      report: (report) => reports.push({ ...report }),
    });
    if (run === 0) {
      await rm(resolve(blogRoot, ".content-state.json"));
    }
  }
  expect(reports[0]).toMatchObject({
    requiredObjects: distinct.size,
    cacheMisses: distinct.size,
    cacheHits: 0,
  });
  expect(reports[1]).toMatchObject({
    requiredObjects: distinct.size,
    cacheMisses: 0,
    cacheHits: distinct.size,
  });
  expect(reports[0].decodeCalls).toBe(distinct.size);
  expect(reports[1].decodeCalls).toBe(distinct.size);
  expect(remote.reads.filter((key) => key.startsWith("objects/"))).toHaveLength(
    distinct.size
  );
  expect(await Bun.file(resolve(blogRoot, "src", second)).bytes()).toEqual(
    await Bun.file(resolve(root, first)).bytes()
  );
});

test("materialized tree digest matches the prior disk-read digest and detects same-size tampering", async () => {
  const remote = await seeded();
  await prepareContent({
    profile: "full",
    blogRoot: remote.blogRoot,
    store: remote.store,
  });
  const contentRoot = resolve(remote.blogRoot, "src");
  const paths = await inventory(contentRoot);
  const oldTree = await Promise.all(
    paths.map(async (path) => [
      path,
      sha256(
        new Uint8Array(await Bun.file(resolve(contentRoot, path)).arrayBuffer())
      ),
    ])
  );
  const state = await Bun.file(
    resolve(remote.blogRoot, ".content-state.json")
  ).json();
  expect(state.materializedTreeSha256).toBe(sha256(JSON.stringify(oldTree)));

  const article = remote.release.files.find((file) =>
    file.path.endsWith(".mdx")
  );
  if (!article) {
    throw new Error("Fixture release has no article");
  }
  const articlePath = resolve(contentRoot, article.path);
  const original = await Bun.file(articlePath).text();
  await Bun.write(
    articlePath,
    `${original.slice(0, -1)}${original.endsWith("x") ? "y" : "x"}`
  );
  remote.reads.length = 0;
  let decodeCalls = 0;
  await prepareContent({
    profile: "full",
    blogRoot: remote.blogRoot,
    store: remote.store,
    report: (metrics) => {
      ({ decodeCalls } = metrics);
    },
  });
  expect(decodeCalls).toBe(remote.release.files.length);
  expect(await Bun.file(articlePath).text()).toBe(original);
});

test("failed preparation leaves old active files and no ready state; no sample fallback", async () => {
  const remote = await seeded();
  await mkdir(resolve(remote.blogRoot, "src/content/articles"), {
    recursive: true,
  });
  await Bun.write(
    resolve(remote.blogRoot, "src/content/articles/old.mdx"),
    "old"
  );
  remote.objects.delete(objectKey(remote.release.files[0].objectSha256));
  await expect(
    prepareContent({
      profile: "full",
      blogRoot: remote.blogRoot,
      store: remote.store,
    })
  ).rejects.toThrow("Missing");
  expect(
    await Bun.file(
      resolve(remote.blogRoot, "src/content/articles/old.mdx")
    ).text()
  ).toBe("old");
  expect(
    await Bun.file(resolve(remote.blogRoot, ".content-state.json")).exists()
  ).toBe(false);
});

test("sample preparation is offline, purges inherited cache and holds the lock through consumers", async () => {
  const blogRoot = await temp();
  await Bun.write(
    resolve(blogRoot, ".next/cache/howardism-content/inherited"),
    "production"
  );
  await prepareContent(
    { profile: "sample", fixtureRoot: fixtures, blogRoot },
    async () => {
      expect(
        (await lstat(resolve(blogRoot, ".content-prepare-lock"))).isDirectory()
      ).toBe(true);
      await expect(
        prepareContent({ profile: "sample", fixtureRoot: fixtures, blogRoot })
      ).rejects.toThrow("locked");
    }
  );
  expect(
    await Bun.file(
      resolve(blogRoot, ".next/cache/howardism-content/inherited")
    ).exists()
  ).toBe(false);
  expect(
    (await Bun.file(resolve(blogRoot, ".content-state.json")).json()).profile
  ).toBe("sample");
});

test("publisher is idempotent and uploads the manifest last; failed publication creates no release", async () => {
  const root = await temp();
  await cp(fixtures, root, { recursive: true });
  await rm(resolve(root, "coverage.json"));
  const remote = memoryStore();
  const ledgerPath = resolve(await temp(), "ledger.json");
  const manifestWithoutTimestamp: ObjectStore = {
    ...remote.store,
    async head(key) {
      const metadata = await remote.store.head(key);
      if (metadata && key.startsWith("releases/")) {
        return { bytes: metadata.bytes, sha256: metadata.sha256 };
      }
      return metadata;
    },
  };
  await expect(
    publishContent({
      root,
      store: manifestWithoutTimestamp,
      initial: true,
      ledgerPath,
    })
  ).rejects.toThrow("LastModified");
  expect(await Bun.file(ledgerPath).exists()).toBe(false);
  const digest = await publishContent({
    root,
    store: remote.store,
    initial: true,
    ledgerPath,
  });
  expect(remote.writes.at(-1)).toBe(releaseKey(digest));
  const writes = remote.writes.length;
  expect(
    await publishContent({
      root,
      store: remote.store,
      baseDigest: digest,
      ledgerPath,
    })
  ).toBe(digest);
  expect(remote.writes.length).toBe(writes);
  expect(await readPublicationLedger(ledgerPath)).toEqual({
    current: null,
    gcApproved: false,
    releases: [
      {
        digest,
        publishedAt: MANIFEST_TIMESTAMP,
        candidate: true,
        rollback: false,
      },
    ],
  });
  const blogRoot = await temp();
  await pinRelease(digest, remote.store, blogRoot, ledgerPath);
  const pinned = await readPublicationLedger(ledgerPath);
  expect(pinned.current).toBe(digest);
  expect(pinned.releases[0].candidate).toBe(false);
  const plan = await planGarbageCollection({
    store: {
      ...remote.store,
      list: () =>
        Promise.resolve(
          [...remote.objects].map(([key, bytes]) => ({
            key,
            bytes: bytes.length,
            modifiedAt: MANIFEST_TIMESTAMP,
          }))
        ),
      delete: () => Promise.reject(new Error("Dry-run may not delete objects")),
    },
    ledgerPath,
    lockPath: resolve(blogRoot, "content.lock.json"),
  });
  expect(plan.retainedReleases).toEqual([digest]);
  expect(plan.candidates).toEqual([]);
  await publishContent({
    root,
    store: remote.store,
    baseDigest: digest,
    ledgerPath,
  });
  expect(await readPublicationLedger(ledgerPath)).toEqual(pinned);
  const failed = memoryStore();
  await expect(
    publishContent({
      root,
      initial: true,
      store: {
        ...failed.store,
        putIfAbsent: () => {
          throw new Error("upload failed");
        },
      },
    })
  ).rejects.toThrow("upload failed");
  expect(
    [...failed.objects.keys()].some((key) => key.startsWith("releases/"))
  ).toBe(false);
});

test("pin keeps rollback flags and timestamp precision and clears approval when current changes", async () => {
  const remote = await seeded();
  const ledgerPath = resolve(await temp(), "ledger.json");
  const lockPath = resolve(remote.blogRoot, "content.lock.json");
  const prior = "a".repeat(64);
  const publishedAt = "2025-05-14T18:16:20.123Z";
  const releases = [
    { digest: prior, publishedAt, candidate: false, rollback: true },
    { digest: remote.digest, publishedAt, candidate: true, rollback: true },
  ];
  await Bun.write(
    ledgerPath,
    JSON.stringify({ current: prior, releases, gcApproved: true })
  );
  await Bun.write(
    lockPath,
    JSON.stringify({ schemaVersion: 1, releaseSha256: prior })
  );
  const previousLedger = await Bun.file(ledgerPath).text();
  const previousLock = await Bun.file(lockPath).text();
  await expect(
    pinRelease(
      remote.digest,
      { ...remote.store, head: async () => null },
      remote.blogRoot,
      ledgerPath
    )
  ).rejects.toThrow("Missing R2 manifest");
  expect(await Bun.file(ledgerPath).text()).toBe(previousLedger);
  expect(await Bun.file(lockPath).text()).toBe(previousLock);
  await pinRelease(remote.digest, remote.store, remote.blogRoot, ledgerPath);
  expect(await readPublicationLedger(ledgerPath)).toEqual({
    current: remote.digest,
    releases: [releases[0], { ...releases[1], candidate: false }],
    gcApproved: false,
  });
  expect(await Bun.file(lockPath).json()).toEqual({
    schemaVersion: 1,
    releaseSha256: remote.digest,
  });
});

test("publisher trusts verified putIfAbsent evidence without a second HEAD", async () => {
  const root = await temp();
  await cp(fixtures, root, { recursive: true });
  await rm(resolve(root, "coverage.json"));
  const remote = memoryStore();
  const store: ObjectStore = {
    ...remote.store,
    head() {
      throw new Error("verified writes must not HEAD again");
    },
    async putIfAbsent(key, bytes) {
      await remote.store.putIfAbsent(key, bytes);
      return { bytes: bytes.length, sha256: sha256(bytes) };
    },
  };
  const digest = await publishContent({ root, store, initial: true });
  expect(digest).toMatch(DIGEST_PATTERN);
  expect(remote.objects.has(releaseKey(digest))).toBe(true);
  expect(remote.writes.at(-1)).toBe(releaseKey(digest));
});

test("profiles fail closed and authoring publication requires explicit roots and bases", async () => {
  expect(selectProfile({})).toBe("sample");
  expect(selectProfile({ VERCEL_ENV: "production" })).toBe("full");
  expect(() =>
    selectProfile({ VERCEL_ENV: "production", CONTENT_PROFILE: "sample" })
  ).toThrow("Production");
  expect(() =>
    selectProfile({ VERCEL_ENV: "preview", CONTENT_PROFILE: "full" })
  ).toThrow("preview");
  const { store } = memoryStore();
  await expect(
    publishContent({ root: REPO_ROOT, store, initial: true })
  ).rejects.toThrow("outside");
  await expect(publishContent({ root: await temp(), store })).rejects.toThrow(
    "base release"
  );
});

test("release diff and retention protect retained and rollback objects and grace-period uploads", async () => {
  const { release, digest } = await packageRelease(fixtures);
  const modified = {
    ...release,
    files: release.files.filter((f) => !f.path.startsWith("content/articles/")),
  };
  expect(articleChanges(release, modified).en.removed.length).toBe(
    release.counts.articlesByLocale.en
  );
  const key = objectKey(release.files[0].objectSha256);
  const orphan = objectKey("a".repeat(64));
  const young = objectKey("b".repeat(64));
  const plan = retentionPlan(
    [{ digest, release }],
    [
      { key, bytes: 1, modifiedAt: "2025-01-01" },
      { key: orphan, bytes: 2, modifiedAt: "2025-01-01" },
      { key: young, bytes: 3, modifiedAt: "2026-09-30" },
    ],
    new Date("2026-09-01")
  );
  expect(plan.candidates.map((o) => o.key)).toEqual([orphan]);
  expect(plan.reclaimableBytes).toBe(2);
});

test("redirected search indexes read only the supplied article directory", async () => {
  const root = await temp();
  await Bun.write(
    resolve(root, "only.mdx"),
    "---\ntitle: Isolated\ndescription: Isolated source\ntag: test\n---\nBody"
  );
  const index = await buildIndex(
    "2026-10-01",
    { generatedOn: "2026-10-01", backlinks: {}, related: {} },
    root
  );
  expect(index.entries.map((entry) => entry.slug)).toEqual(["only"]);
  expect(contentPaths(root).articles).toBe(resolve(root, "content/articles"));
});

test("corrupt pinned manifests fail before consuming input and cannot select another release", async () => {
  const remote = await seeded();
  remote.objects.set(releaseKey(remote.digest), new Uint8Array([1, 2, 3]));
  let consumed = false;
  await expect(
    prepareContent(
      { profile: "full", blogRoot: remote.blogRoot, store: remote.store },
      () => {
        consumed = true;
        return Promise.resolve();
      }
    )
  ).rejects.toThrow("checksum");
  expect(consumed).toBe(false);
});

test("sample/full transitions leave no stale content and respect cache budgets", async () => {
  const remote = await seeded();
  await prepareContent({
    profile: "full",
    blogRoot: remote.blogRoot,
    store: remote.store,
    cacheBudgetBytes: 0,
  });
  const cache = resolve(remote.blogRoot, ".next/cache/howardism-content");
  expect(
    await Bun.file(
      resolve(cache, remote.release.files[0].objectSha256)
    ).exists()
  ).toBe(false);
  await Bun.write(
    resolve(remote.blogRoot, "src/data/manual.json"),
    '{"keep":true}'
  );
  await prepareContent({
    profile: "sample",
    blogRoot: remote.blogRoot,
    fixtureRoot: fixtures,
  });
  expect(
    await Bun.file(resolve(remote.blogRoot, "src/data/manual.json")).json()
  ).toEqual({ keep: true });
  await prepareContent({
    profile: "full",
    blogRoot: remote.blogRoot,
    store: remote.store,
  });
  expect(
    (await Bun.file(resolve(remote.blogRoot, ".content-state.json")).json())
      .releaseSha256
  ).toBe(remote.digest);
});

test("an English change and a translation change fetch only their changed objects", async () => {
  const remote = await seeded();
  await prepareContent({
    profile: "full",
    blogRoot: remote.blogRoot,
    store: remote.store,
  });
  const root = await temp();
  await cp(fixtures, root, { recursive: true });
  for (const directory of ["articles", "articles-zh-TW"]) {
    const path = resolve(root, `content/${directory}/test-agent-security.mdx`);
    const source = await Bun.file(path).text();
    // A harmless transport-only trailing newline leaves translation surface hashes intact.
    await Bun.write(path, `${source}\n`);
    const changed = await packageRelease(root);
    for (const [digest, bytes] of changed.objects) {
      remote.objects.set(objectKey(digest), bytes);
    }
    remote.objects.set(releaseKey(changed.digest), changed.bytes);
    await Bun.write(
      resolve(remote.blogRoot, "content.lock.json"),
      JSON.stringify({ schemaVersion: 1, releaseSha256: changed.digest })
    );
    remote.reads.length = 0;
    await prepareContent({
      profile: "full",
      blogRoot: remote.blogRoot,
      store: remote.store,
    });
    expect(
      remote.reads.filter((key) => key.startsWith("objects/"))
    ).toHaveLength(1);
  }
});

test("both profiles reject a linked cache ancestor before changing external cache", async () => {
  const remote = await seeded();
  const outside = await temp();
  await Bun.write(resolve(outside, "cache/howardism-content/keep"), "private");
  await symlink(outside, resolve(remote.blogRoot, ".next"));
  for (const profile of ["sample", "full"] as const) {
    await expect(
      prepareContent({
        profile,
        blogRoot: remote.blogRoot,
        fixtureRoot: fixtures,
        store: remote.store,
      })
    ).rejects.toThrow("Unsafe content cache directory");
    expect(
      await Bun.file(resolve(outside, "cache/howardism-content/keep")).text()
    ).toBe("private");
  }
});

test("prepared sample provenance blocks export, packing and publication", async () => {
  const blogRoot = await temp();
  await prepareContent({ profile: "sample", blogRoot, fixtureRoot: fixtures });
  const root = resolve(blogRoot, "src");
  expect(await Bun.file(resolve(root, ".content-coverage.json")).exists()).toBe(
    true
  );
  const destination = resolve(await temp(), "candidate");
  const remote = memoryStore();
  await expect(exportBaseline(root, destination)).rejects.toThrow(
    "Sample content"
  );
  await expect(packCandidate(root, destination)).rejects.toThrow(
    "Sample content"
  );
  await expect(
    publishContent({ root, store: remote.store, initial: true })
  ).rejects.toThrow("Sample content");
  expect(remote.writes).toEqual([]);
  expect(await Bun.file(destination).exists()).toBe(false);
});

test("packed publication checks frozen digest under the shared maintenance lock before uploads", async () => {
  const root = await temp();
  await cp(fixtures, root, { recursive: true });
  await rm(resolve(root, "coverage.json"));
  const maintenanceRoot = await temp();
  const remote = memoryStore();
  await expect(
    publishContent({
      root,
      store: remote.store,
      initial: true,
      expectedDigest: "a".repeat(64),
    })
  ).rejects.toThrow("maintenance root");
  await expect(
    publishContent({
      root,
      store: remote.store,
      initial: true,
      expectedDigest: "a".repeat(64),
      maintenanceRoot,
    })
  ).rejects.toThrow("Packed candidate changed");
  expect(remote.writes).toEqual([]);
  const alias = resolve(await temp(), "alias");
  await symlink(maintenanceRoot, alias);
  const lock = await maintenanceLockPath(`${alias}/`);
  expect(lock).toBe(await maintenanceLockPath(maintenanceRoot));
  await withDirectoryLock(lock, async () => {
    await expect(
      publishContent({
        root,
        store: remote.store,
        initial: true,
        maintenanceRoot,
      })
    ).rejects.toThrow("locked");
  });
  expect(remote.writes).toEqual([]);
});
