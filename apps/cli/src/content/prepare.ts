/** biome-ignore-all lint/performance/noAwaitInLoops: Filesystem operations are deliberately serialized to bound memory and preserve snapshot/replacement order. */
import { lstat, mkdir, mkdtemp, readdir, rename, rm } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import type {
  ContentFile,
  ContentRelease,
} from "@howardism/article-contract/manifests/content-release";
import {
  CONTENT_MANIFESTS,
  ContentLockSchema,
  OPTIONAL_CONTENT_MANIFESTS,
} from "@howardism/article-contract/manifests/content-release";
import { EMPTY_RELEASE_HISTORY } from "@howardism/article-contract/manifests/release-history";
import type { SampleRelease } from "@howardism/article-contract/manifests/sample-release";
import {
  SAMPLE_LOCK_FILE,
  SampleLockSchema,
} from "@howardism/article-contract/manifests/sample-release";
import { runWithConcurrency } from "../concurrency";
import { EMPTY_JOURNAL, JOURNAL_MANIFEST } from "./journal";
import { BLOG_ROOT, contentPaths, RETIRED_ARTICLES_FILE } from "./paths";
import type { RetiredArticle } from "./production-scope";
import { projectProductionScope } from "./production-scope";
import { loadRelease } from "./publish";
import { decodeObject, inventory, objectKey, sha256 } from "./release";
import { publicFixtureStore } from "./sample-public";
import { loadSampleRelease, sampleObjectKey } from "./sample-release";
import type { ObjectStore, ReadObjectStore } from "./store";
import { validateSnapshot } from "./validate";
import { withDirectoryLock } from "./workspace";

const INTEGRITY_FAILURE = /integrity|checksum|size limit/u;

export function selectProfile(env = process.env): "full" | "sample" {
  if (
    env.VERCEL_ENV &&
    !["production", "preview", "development"].includes(env.VERCEL_ENV) &&
    !env.CONTENT_PROFILE
  ) {
    throw new Error("Unknown deployment context requires CONTENT_PROFILE");
  }
  const selected =
    env.CONTENT_PROFILE ??
    (env.VERCEL_ENV === "production" ? "full" : "sample");
  if (selected !== "full" && selected !== "sample") {
    throw new Error("CONTENT_PROFILE must be full or sample");
  }
  if (env.VERCEL_ENV === "production" && selected !== "full") {
    throw new Error("Production rejects sample content");
  }
  if (env.VERCEL_ENV === "preview" && selected !== "sample") {
    throw new Error(
      "Ordinary Vercel previews require sample content; use a trusted integration environment for full builds"
    );
  }
  return selected;
}

/**
 * `production` projects the full release down to what the canonical Pages
 * export may show (see `projectProductionScope`); every other build keeps it all.
 */
export type ContentScope = "all" | "production";

export function selectScope(env = process.env): ContentScope {
  return env.DEPLOY_TARGET === "pages" ? "production" : "all";
}

/** Only a full release is projected, so a sample tree is always recorded as `all`. */
export function preparedScope(
  profile: "full" | "sample",
  scope: ContentScope = "all"
): ContentScope {
  return profile === "full" ? scope : "all";
}

async function assertSafeCachePath(
  blogRoot: string,
  cache: string
): Promise<void> {
  for (let path = cache; path !== blogRoot; path = dirname(path)) {
    try {
      const stat = await lstat(path);
      if (!stat.isDirectory() || stat.isSymbolicLink()) {
        throw new Error(`Unsafe content cache directory: ${path}`);
      }
    } catch (error) {
      if (
        !(
          error &&
          typeof error === "object" &&
          "code" in error &&
          error.code === "ENOENT"
        )
      ) {
        throw error;
      }
    }
  }
}

async function ensureDirectory(path: string): Promise<void> {
  await mkdir(path, { recursive: true });
  const stat = await lstat(path);
  if (!stat.isDirectory() || stat.isSymbolicLink()) {
    throw new Error(`Unsafe materialization directory: ${path}`);
  }
}

async function cachedObject(
  cache: string,
  file: ContentFile,
  store: ReadObjectStore,
  metrics: PreparationMetrics,
  keyForDigest: (digest: string) => string
): Promise<{ bytes: Uint8Array; decoded: Uint8Array }> {
  const path = resolve(cache, file.objectSha256);
  try {
    const stat = await lstat(path);
    if (!stat.isFile() || stat.isSymbolicLink()) {
      throw new Error("Unsafe cache entry");
    }
    if (stat.size === file.storedBytes) {
      const bytes = new Uint8Array(await Bun.file(path).arrayBuffer());
      const decoded = decodeObject(file, bytes);
      metrics.decodeCalls += 1;
      metrics.cacheHits += 1;
      return { bytes, decoded };
    }
  } catch (error) {
    if (error instanceof Error && INTEGRITY_FAILURE.test(error.message)) {
      metrics.verificationFailures += 1;
    }
    // Missing or corrupt regular cached objects are replaced from the pinned release.
    if (error instanceof Error && error.message === "Unsafe cache entry") {
      throw error;
    }
  }
  metrics.cacheMisses += 1;
  const bytes = await store.get(
    keyForDigest(file.objectSha256),
    file.storedBytes
  );
  const decoded = decodeObject(file, bytes);
  metrics.decodeCalls += 1;
  metrics.downloadedBytes += bytes.length;
  const temp = `${path}.${crypto.randomUUID()}.tmp`;
  try {
    await Bun.write(temp, bytes);
    await rename(temp, path);
  } finally {
    await rm(temp, { force: true });
  }
  return { bytes, decoded };
}

/** Files with identical bytes (e.g. reused hero art) share one object: fetch and count it once. */
function objectLoader(
  files: ContentFile[],
  cache: string,
  store: ReadObjectStore,
  metrics: PreparationMetrics,
  keyForDigest: (digest: string) => string
): (file: ContentFile) => Promise<{ bytes: Uint8Array; decoded: Uint8Array }> {
  const uses = new Map<string, number>();
  for (const file of files) {
    uses.set(file.objectSha256, (uses.get(file.objectSha256) ?? 0) + 1);
  }
  metrics.requiredObjects = uses.size;
  const shared = new Map<
    string,
    Promise<{ bytes: Uint8Array; decoded: Uint8Array }>
  >();
  return (file) => {
    if ((uses.get(file.objectSha256) ?? 0) < 2) {
      return cachedObject(cache, file, store, metrics, keyForDigest);
    }
    let object = shared.get(file.objectSha256);
    if (!object) {
      object = cachedObject(cache, file, store, metrics, keyForDigest);
      shared.set(file.objectSha256, object);
    }
    return object;
  };
}

async function evictCache(
  cache: string,
  used: Set<string>,
  budget: number
): Promise<void> {
  const entries = await Promise.all(
    (await readdir(cache)).map(async (name) => ({
      name,
      stat: await lstat(resolve(cache, name)),
    }))
  );
  let total = entries.reduce((bytes, entry) => bytes + entry.stat.size, 0);
  // Unused objects go first; a too-large active corpus may evict used objects after materialization.
  entries.sort(
    (a, b) =>
      Number(used.has(a.name)) - Number(used.has(b.name)) ||
      a.stat.mtimeMs - b.stat.mtimeMs
  );
  for (const entry of entries) {
    if (total <= budget) {
      break;
    }
    if (!entry.stat.isFile() || entry.stat.isSymbolicLink()) {
      throw new Error("Unsafe object cache entry");
    }
    await rm(resolve(cache, entry.name));
    total -= entry.stat.size;
  }
}

export interface PreparationMetrics {
  cacheHits: number;
  cacheMisses: number;
  decodeCalls: number;
  downloadedBytes: number;
  elapsedMs: number;
  profile: "full" | "sample";
  requiredObjects: number;
  retries: number;
  verificationFailures: number;
}

export interface PrepareOptions {
  blogRoot?: string;
  cacheBudgetBytes?: number;
  concurrency?: number;
  fixtureRoot?: string;
  profile: "full" | "sample";
  report?: (metrics: PreparationMetrics) => void;
  sampleStore?: ReadObjectStore;
  /** Defaults to `all`; `production` applies only to the full profile. */
  scope?: ContentScope;
  store?: ObjectStore;
}

/** Hold the lock through the consumer so a second preparation cannot replace its input. */
export async function prepareContent<T = void>(
  options: PrepareOptions,
  consumer?: () => Promise<T>
): Promise<T | undefined> {
  const started = performance.now();
  const metrics: PreparationMetrics = {
    profile: options.profile,
    requiredObjects: 0,
    cacheHits: 0,
    cacheMisses: 0,
    downloadedBytes: 0,
    decodeCalls: 0,
    elapsedMs: 0,
    verificationFailures: 0,
    retries: 0,
  };
  const blogRoot = resolve(options.blogRoot ?? BLOG_ROOT);
  const scope = preparedScope(options.profile, options.scope);
  const active = contentPaths(resolve(blogRoot, "src"));
  const cache = resolve(blogRoot, ".next/cache/howardism-content");
  const sampleCache = resolve(blogRoot, ".next/cache/howardism-fixtures");
  const concurrency = options.concurrency ?? 16;
  const budget = options.cacheBudgetBytes ?? 512 * 1024 * 1024;
  if (
    !Number.isSafeInteger(concurrency) ||
    concurrency < 1 ||
    concurrency > 32 ||
    !Number.isSafeInteger(budget) ||
    budget < 0
  ) {
    throw new Error("Invalid content concurrency/cache budget");
  }
  await ensureDirectory(blogRoot);
  await assertSafeCachePath(blogRoot, cache);
  await assertSafeCachePath(blogRoot, sampleCache);
  return await withDirectoryLock(
    resolve(blogRoot, ".content-prepare-lock"),
    async () => {
      const reuse = await reuseMaterializedState(
        blogRoot,
        active.root,
        options,
        metrics,
        started,
        consumer
      );
      if (reuse.reused) {
        return reuse.result;
      }
      const { lock } = reuse;
      await rm(resolve(blogRoot, ".content-state.json"), { force: true });
      const temp = await mkdtemp(resolve(blogRoot, ".content-candidate-"));
      const candidate = contentPaths(temp);
      let release: ContentRelease | undefined;
      let sampleRelease: SampleRelease | undefined;
      let releaseSha256: string | undefined;
      let materializedHashes = new Map<string, string>();
      let reported = false;
      let retired: RetiredArticle[] = [];
      try {
        await ensureDirectory(candidate.articles);
        await ensureDirectory(candidate.translated);
        await ensureDirectory(candidate.assets);
        await ensureDirectory(candidate.data);
        const materialized = await materializeCandidate({
          options,
          blogRoot,
          activeRoot: active.root,
          temp,
          cache,
          sampleCache,
          concurrency,
          metrics,
          lock,
        });
        ({
          release,
          sampleRelease,
          releaseSha256,
          hashes: materializedHashes,
        } = materialized);
        await fillMissingOptionalManifests(temp, materializedHashes);
        // Validate the source before discarding any MDX or rewriting its manifest.
        await validateSnapshot(temp, options.profile);
        if (scope === "production") {
          retired = await projectCandidate(temp, materializedHashes);
          await validateSnapshot(temp, options.profile, true);
        }
        const treePaths = [
          ...(await inventory(temp)),
          ...(options.profile === "sample" ? ["coverage.json"] : []),
        ];
        const tree = treePaths.map((path) => [
          path,
          materializedHashes.get(path),
        ]);
        if (tree.some(([, digest]) => !digest)) {
          throw new Error("Missing verified content digest");
        }
        await ensureDirectory(active.root);
        await replaceActiveDirectories(active.root, temp);
        if (options.profile === "sample") {
          await rename(
            resolve(temp, "coverage.json"),
            resolve(active.root, ".content-coverage.json")
          );
        } else {
          await rm(resolve(active.root, ".content-coverage.json"), {
            force: true,
          });
        }
        if (release) {
          await evictCache(
            cache,
            new Set(release.files.map((file) => file.objectSha256)),
            budget
          );
        }
        if (sampleRelease) {
          await evictCache(
            sampleCache,
            new Set(sampleRelease.files.map((file) => file.objectSha256)),
            budget
          );
        }
        const retiredSha256 = await writeRetiredList(
          blogRoot,
          temp,
          scope,
          retired
        );
        await Bun.write(
          resolve(blogRoot, ".content-state.json"),
          `${JSON.stringify({ schemaVersion: 1, profile: options.profile, scope, ...(releaseSha256 ? { releaseSha256 } : {}), retiredSha256, materializedTreeSha256: sha256(JSON.stringify(tree)), materializedFiles: await fileSizes(active.root, options.profile) })}\n`
        );
        metrics.elapsedMs = Math.round(performance.now() - started);
        reportPreparation(options, metrics, releaseSha256);
        reported = true;
        return await consumer?.();
      } catch (error) {
        if (error instanceof Error && INTEGRITY_FAILURE.test(error.message)) {
          metrics.verificationFailures += 1;
        }
        throw error;
      } finally {
        if (!reported) {
          metrics.elapsedMs = Math.round(performance.now() - started);
          reportPreparation(options, metrics, releaseSha256);
        }
        await rm(temp, { recursive: true, force: true });
      }
    }
  );
}

async function materializeCandidate(input: {
  options: PrepareOptions;
  blogRoot: string;
  activeRoot: string;
  temp: string;
  cache: string;
  sampleCache: string;
  concurrency: number;
  metrics: PreparationMetrics;
  lock: { releaseSha256: string } | undefined;
}): Promise<{
  release?: ContentRelease;
  sampleRelease?: SampleRelease;
  releaseSha256?: string;
  hashes: Map<string, string>;
}> {
  const {
    options,
    blogRoot,
    activeRoot,
    temp,
    cache,
    sampleCache,
    concurrency,
    metrics,
    lock,
  } = input;
  if (options.profile === "full") {
    if (!lock) {
      throw new Error("Full preparation requires a content lock");
    }
    if (!options.store) {
      throw new Error("Full preparation requires an R2 object store");
    }
    const { releaseSha256 } = lock;
    const release = await loadRelease(options.store, releaseSha256);
    await ensureDirectory(resolve(blogRoot, ".next"));
    await ensureDirectory(resolve(blogRoot, ".next/cache"));
    await ensureDirectory(cache);
    const load = objectLoader(
      release.files,
      cache,
      options.store,
      metrics,
      objectKey
    );
    const hashes = new Map<string, string>();
    await runWithConcurrency(release.files, concurrency, async (file) => {
      const object = await load(file);
      hashes.set(file.path, file.decodedSha256);
      await Bun.write(resolve(temp, file.path), object.decoded);
    });
    return { release, releaseSha256, hashes };
  }
  const sampleInput = await prepareSampleInput({
    options,
    blogRoot,
    activeRoot,
    temp,
    cache,
    sampleCache,
    concurrency,
    metrics,
  });
  return sampleInput;
}

async function reuseMaterializedState<T>(
  blogRoot: string,
  activeRoot: string,
  options: PrepareOptions,
  metrics: PreparationMetrics,
  started: number,
  consumer?: () => Promise<T>
): Promise<{
  lock: { releaseSha256: string } | undefined;
  result: T | undefined;
  reused: boolean;
}> {
  if (options.profile === "sample" && options.fixtureRoot) {
    return { lock: undefined, result: undefined, reused: false };
  }
  const lock =
    options.profile === "full"
      ? ContentLockSchema.parse(
          await Bun.file(resolve(blogRoot, "content.lock.json")).json()
        )
      : await readSampleLock(blogRoot);
  if (
    !(
      lock &&
      (await isMaterializedStateIntact(
        blogRoot,
        activeRoot,
        options.profile,
        preparedScope(options.profile, options.scope),
        lock.releaseSha256
      ))
    )
  ) {
    return { lock, result: undefined, reused: false };
  }
  metrics.elapsedMs = Math.round(performance.now() - started);
  reportPreparation(options, metrics, lock.releaseSha256);
  return { lock, result: await consumer?.(), reused: true };
}

/**
 * A release pinned before an optional manifest existed omits it. Materialize
 * the empty default so the active tree always carries every manifest, and
 * record its digest so the materialized-tree check stays consistent.
 */
async function fillMissingOptionalManifests(
  temp: string,
  hashes: Map<string, string>
): Promise<void> {
  const defaults = new Map<string, unknown>([
    ["release-history.json", EMPTY_RELEASE_HISTORY],
    [JOURNAL_MANIFEST, EMPTY_JOURNAL],
  ]);
  for (const name of OPTIONAL_CONTENT_MANIFESTS) {
    const path = `data/${name}`;
    const target = resolve(temp, path);
    if (await Bun.file(target).exists()) {
      continue;
    }
    if (!defaults.has(name)) {
      throw new Error(`Missing default for optional content manifest: ${name}`);
    }
    const bytes = new TextEncoder().encode(
      `${JSON.stringify(defaults.get(name), null, 2)}\n`
    );
    await Bun.write(target, bytes);
    hashes.set(path, sha256(bytes));
  }
}

async function replaceActiveDirectories(
  activeRoot: string,
  temp: string
): Promise<void> {
  const content = resolve(activeRoot, "content");
  const data = resolve(activeRoot, "data");
  for (const directory of [content, data]) {
    await checkDestination(directory, "directory");
  }
  for (const name of CONTENT_MANIFESTS) {
    await checkDestination(resolve(data, name), "file");
  }
  await rm(content, { recursive: true, force: true });
  await rename(resolve(temp, "content"), content);
  await ensureDirectory(data);
  // Keep unrelated hand-maintained data files. The preparation lock covers every replacement.
  for (const name of CONTENT_MANIFESTS) {
    await rename(resolve(temp, "data", name), resolve(data, name));
  }
}

async function fileSizes(
  root: string,
  profile: "full" | "sample"
): Promise<[string, number][]> {
  const paths = [
    ...(await activeGeneratedFiles(root)),
    ...(profile === "sample" ? [".content-coverage.json"] : []),
  ].sort();
  return await Promise.all(
    paths.map(async (path) => {
      const target =
        path === ".content-coverage.json"
          ? resolve(root, path)
          : resolve(root, path);
      const info = await lstat(target);
      if (!info.isFile() || info.isSymbolicLink()) {
        throw new Error(`Unsafe materialized file: ${path}`);
      }
      return [path, info.size] as [string, number];
    })
  );
}

async function isMaterializedStateIntact(
  blogRoot: string,
  activeRoot: string,
  profile: "full" | "sample",
  scope: ContentScope,
  releaseSha256?: string
): Promise<boolean> {
  try {
    const state = await Bun.file(
      resolve(blogRoot, ".content-state.json")
    ).json();
    if (
      state.schemaVersion !== 1 ||
      state.profile !== profile ||
      // A state written before scope existed was never projected.
      (state.scope ?? "all") !== scope ||
      state.releaseSha256 !== releaseSha256 ||
      !Array.isArray(state.materializedFiles)
    ) {
      return false;
    }
    const retiredPath = resolve(blogRoot, RETIRED_ARTICLES_FILE);
    if (
      scope === "production"
        ? state.retiredSha256 !== sha256(await Bun.file(retiredPath).text())
        : await Bun.file(retiredPath).exists()
    ) {
      return false;
    }
    const expected = state.materializedFiles as [string, number][];
    const actual = [
      ...(await activeGeneratedFiles(activeRoot)),
      ...(profile === "sample" ? [".content-coverage.json"] : []),
    ].sort();
    if (
      JSON.stringify(actual) !==
      JSON.stringify(expected.map(([path]) => path).sort())
    ) {
      return false;
    }
    for (const [path, size] of expected) {
      const target = resolve(activeRoot, path);
      const info = await lstat(target);
      if (!info.isFile() || info.isSymbolicLink() || info.size !== size) {
        return false;
      }
    }
    if (
      profile === "full" &&
      (await Bun.file(resolve(activeRoot, ".content-coverage.json")).exists())
    ) {
      return false;
    }
    const treePaths = [
      ...(await activeGeneratedFiles(activeRoot)),
      ...(profile === "sample" ? ["coverage.json"] : []),
    ];
    const tree = await runWithConcurrency(treePaths, 16, async (path) => {
      const sourcePath =
        path === "coverage.json" ? ".content-coverage.json" : path;
      return [
        path,
        sha256(
          new Uint8Array(
            await Bun.file(resolve(activeRoot, sourcePath)).arrayBuffer()
          )
        ),
      ] as [string, string];
    });
    return state.materializedTreeSha256 === sha256(JSON.stringify(tree));
  } catch {
    return false;
  }
}

async function activeGeneratedFiles(root: string): Promise<string[]> {
  const content = await inventory(root, "content");
  return [
    ...content,
    ...CONTENT_MANIFESTS.map((name) => `data/${name}`),
  ].sort();
}

async function prepareSampleInput(input: {
  options: PrepareOptions;
  blogRoot: string;
  activeRoot: string;
  temp: string;
  cache: string;
  sampleCache: string;
  concurrency: number;
  metrics: PreparationMetrics;
}): Promise<{
  sampleRelease?: SampleRelease;
  releaseSha256?: string;
  hashes: Map<string, string>;
}> {
  const {
    options,
    blogRoot,
    activeRoot,
    temp,
    cache,
    sampleCache,
    concurrency,
    metrics,
  } = input;
  // Remove inherited full objects before any sample network operation.
  await assertSafeCachePath(blogRoot, cache);
  await rm(cache, { recursive: true, force: true });
  const sampleLock = await readSampleLock(blogRoot);
  let sampleRelease: SampleRelease | undefined;
  let releaseSha256: string | undefined;
  if (sampleLock) {
    if (options.fixtureRoot) {
      throw new Error("Pinned sample preparation rejects local fixture roots");
    }
    ({ releaseSha256 } = sampleLock);
    const store =
      options.sampleStore ?? publicFixtureStore(sampleLock.publicBaseUrl);
    sampleRelease = await loadSampleRelease(store, releaseSha256);
    await ensureDirectory(resolve(blogRoot, ".next"));
    await ensureDirectory(resolve(blogRoot, ".next/cache"));
    await ensureDirectory(sampleCache);
    const load = objectLoader(
      sampleRelease.files,
      sampleCache,
      store,
      metrics,
      sampleObjectKey
    );
    const hashes = new Map<string, string>();
    await runWithConcurrency(sampleRelease.files, concurrency, async (file) => {
      const bytes = await load(file);
      hashes.set(file.path, file.decodedSha256);
      await Bun.write(resolve(temp, file.path), bytes.decoded);
    });
    return { sampleRelease, releaseSha256, hashes };
  }
  if (!options.fixtureRoot) {
    throw new Error(
      "Sample preparation requires content.sample.lock.json; explicit fixtureRoot is for offline tests only"
    );
  }
  const hashes = await copyFixtures(options.fixtureRoot, activeRoot, temp);
  return { hashes };
}

async function readSampleLock(blogRoot: string) {
  const path = resolve(blogRoot, SAMPLE_LOCK_FILE);
  try {
    const info = await lstat(path);
    if (!info.isFile() || info.isSymbolicLink()) {
      throw new Error("Unsafe sample lock file");
    }
  } catch (error) {
    if (
      error &&
      typeof error === "object" &&
      "code" in error &&
      error.code === "ENOENT"
    ) {
      return;
    }
    throw error;
  }
  return SampleLockSchema.parse(await Bun.file(path).json());
}

async function copyFixtures(
  fixtureRoot: string,
  activeRoot: string,
  temp: string
): Promise<Map<string, string>> {
  const hashes = new Map<string, string>();
  const source = resolve(fixtureRoot);
  if (source === activeRoot) {
    throw new Error("Fixtures and active content must be separate");
  }
  for (const path of await inventory(source)) {
    const bytes = new Uint8Array(
      await Bun.file(resolve(source, path)).arrayBuffer()
    );
    hashes.set(path, sha256(bytes));
    await Bun.write(resolve(temp, path), bytes);
  }
  const coverage = new Uint8Array(
    await Bun.file(resolve(source, "coverage.json")).arrayBuffer()
  );
  hashes.set("coverage.json", sha256(coverage));
  await Bun.write(resolve(temp, "coverage.json"), coverage);
  return hashes;
}

/** Write the redirect input before recording a reusable prepared state. */
async function writeRetiredList(
  blogRoot: string,
  candidateRoot: string,
  scope: ContentScope,
  retired: readonly RetiredArticle[]
): Promise<string | undefined> {
  const path = resolve(blogRoot, RETIRED_ARTICLES_FILE);
  if (scope === "production") {
    const text = `${JSON.stringify({ schemaVersion: 1, articles: retired }, null, 2)}\n`;
    const candidate = resolve(candidateRoot, RETIRED_ARTICLES_FILE);
    await Bun.write(candidate, text);
    await rename(candidate, path);
    return sha256(text);
  }
  await rm(path, { force: true });
}

/** Keep the recorded digests exact after rewriting or removing files. */
async function projectCandidate(
  temp: string,
  hashes: Map<string, string>
): Promise<RetiredArticle[]> {
  const { counts, digests, removed, retired } =
    await projectProductionScope(temp);
  for (const path of removed) {
    hashes.delete(path);
  }
  for (const [path, digest] of digests) {
    hashes.set(path, digest);
  }
  process.stderr.write(
    `Production content scope: ${counts.public} public, ${counts.unlisted} unlisted (built, not searchable), ${counts.local} local removed (${removed.length} files)\n`
  );
  return retired;
}

function reportPreparation(
  options: PrepareOptions,
  metrics: PreparationMetrics,
  releaseSha256: string | undefined
): void {
  metrics.retries =
    options.store?.metrics?.retries ??
    options.sampleStore?.metrics?.retries ??
    0;
  if (options.report) {
    options.report(metrics);
  } else {
    process.stdout.write(
      `${JSON.stringify({ contentPreparation: metrics, ...(releaseSha256 ? { releaseSha256 } : {}) })}\n`
    );
  }
}

async function checkDestination(
  path: string,
  kind: "file" | "directory"
): Promise<void> {
  try {
    const info = await lstat(path);
    if (kind === "file" ? !info.isFile() : !info.isDirectory()) {
      throw new Error(`Unsafe active destination: ${path}`);
    }
  } catch (error) {
    if (
      !(
        error &&
        typeof error === "object" &&
        "code" in error &&
        error.code === "ENOENT"
      )
    ) {
      throw error;
    }
  }
}
