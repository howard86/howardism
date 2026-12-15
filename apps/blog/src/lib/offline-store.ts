import {
  DOMAIN_PAGE_BY_MOC,
  MOC_BY_DOMAIN_PAGE,
} from "@howardism/article-contract";
import type {
  BundleExtras,
  OfflineFile,
  SignedManifest,
} from "@howardism/article-contract/offline";
import { sha256, verifyManifest } from "@howardism/article-contract/offline";
import { offlineKeys } from "./offline-keys";
import { readBundle, writeBundle } from "./offline-store-json";

const cacheName = "howardism-offline-reader-v1";
// Readers share this lock only with publication, while writers stage bytes
// under the cache lock and prune old objects after publication.
const routesLock = `${cacheName}-routes`;
const metadataPath = "/offline/.reader/state";
const objectPath = "/offline/.reader/objects/";
const articlePath =
  /^\/(?:(?<locale>zh-TW)\/)?articles\/(?<slug>[a-z0-9][a-z0-9-]*)\/(?:index\.(?:html|txt)|__next\.[^/]+\.txt)$/u;
const domainPath =
  /^(?<base>\/articles\/domain\/[a-z0-9-]+)\/(?:index\.(?:html|txt)|__next\.[^/]+\.txt)$/u;
const sharedPath = /^\/(?:_next\/static|assets)\/.+$/u;
const unsafeSegment = /[\\/?#%\p{Cc}\p{White_Space}]|\.mdx$/iu;
const hashPattern = /^[a-f0-9]{64}$/u;
const keepAllBatchSize = 16;
const networkTimeoutMs = 30_000;

interface Catalog {
  articles: Map<string, OfflineFile[]>;
  assets: Map<string, OfflineFile[]>;
  files: OfflineFile[];
  globals: OfflineFile[];
  publicKey: string;
  scope: string;
  signed: SignedManifest;
  site: boolean;
  time: number;
}

interface Article {
  archived: boolean;
  source: string;
}

interface Policy {
  // Slugs the reader removed while keep-all was on; sync must not re-add them.
  excluded: string[];
  // Set once the reader picks a side, so a later save never overrides it.
  explicit: boolean;
  keepAll: boolean;
}

interface State {
  articles: Record<string, Article>;
  live?: string | null;
  // The newest known site catalog can come from an import or a live fetch.
  online: string | null;
  // The worker cannot read localStorage, so the setting lives in this state.
  policy?: Policy;
  recovery?: string[];
  sources: Record<string, SignedManifest>;
}

export interface OfflineProgress {
  done: number;
  total: number;
}

interface TransferOptions {
  onProgress?: (progress: OfflineProgress) => void;
}

export interface SyncReport {
  paused: boolean;
  updated: number;
}

interface SaveResult {
  keepAllEnabled?: true;
}

interface Routes {
  bySource: Map<string, Map<string, string>>;
  conflicts: Set<string>;
  latest: Map<string, string>;
}

interface VerifiedState {
  catalogs: Map<string, Catalog>;
  policy: Policy;
  recovery: string[];
  routes: Routes;
  state: State;
}

const progressIntervalMs = 250;
const empty: VerifiedState = {
  catalogs: new Map(),
  policy: { excluded: [], explicit: false, keepAll: false },
  recovery: [],
  routes: routesFor([]),
  state: { articles: {}, online: null, sources: {} },
};
const indexed = new WeakMap<SignedManifest, { key: string; value: Catalog }>();
let snapshot:
  | { keys: string; revision: string; verified: VerifiedState }
  | undefined;

const mimeTypes: Record<string, string> = {
  avif: "image/avif",
  css: "text/css; charset=utf-8",
  gif: "image/gif",
  html: "text/html; charset=utf-8",
  ico: "image/x-icon",
  jpeg: "image/jpeg",
  jpg: "image/jpeg",
  js: "text/javascript; charset=utf-8",
  json: "application/json",
  mjs: "text/javascript; charset=utf-8",
  png: "image/png",
  svg: "image/svg+xml",
  txt: "text/plain; charset=utf-8",
  webp: "image/webp",
  woff: "font/woff",
  woff2: "font/woff2",
};

function url(path: string) {
  return `${globalThis.location.origin}${path}`;
}

function isOfflinePath(path: string, owner = articleOwner(path)): boolean {
  if (!(owner || sharedPath.test(path))) {
    return false;
  }
  return path
    .slice(1)
    .split("/")
    .every((segment) => {
      try {
        const decoded = decodeURIComponent(segment);
        return !!(
          decoded &&
          decoded !== "." &&
          decoded !== ".." &&
          !unsafeSegment.test(decoded)
        );
      } catch {
        return false;
      }
    });
}

function articleOwner(
  path: string
): { slug: string; locale: string } | undefined {
  const match = articlePath.exec(path)?.groups;
  if (match) {
    return { slug: match.slug, locale: match.locale ?? "en" };
  }
  const domain = domainPath.exec(path)?.groups;
  const slug = domain && MOC_BY_DOMAIN_PAGE.get(domain.base);
  if (slug) {
    return { slug, locale: "en" };
  }
}

function groupFile(
  groups: Map<string, OfflineFile[]>,
  key: string,
  file: OfflineFile
) {
  const group = groups.get(key);
  if (group) {
    group.push(file);
  } else {
    groups.set(key, [file]);
  }
}

function addFile(result: Catalog, file: OfflineFile) {
  const match = articleOwner(file.path);
  if (!isOfflinePath(file.path, match)) {
    throw new Error(`Invalid offline path: ${file.path}`);
  }
  if (match && file.slug === match.slug && file.locale === match.locale) {
    groupFile(result.articles, file.slug, file);
    return;
  }
  if (match || file.slug !== null || file.locale !== null) {
    throw new Error(`Invalid offline ownership: ${file.path}`);
  }
  if (file.slugs) {
    for (const slug of file.slugs) {
      groupFile(result.assets, slug, file);
    }
  } else {
    result.globals.push(file);
  }
}

async function catalog(signed: SignedManifest): Promise<Catalog> {
  const existing = indexed.get(signed);
  if (
    existing &&
    Object.hasOwn(offlineKeys, existing.key) &&
    offlineKeys[existing.key] === existing.value.publicKey
  ) {
    return existing.value;
  }
  const manifest = await verifyManifest(signed, offlineKeys);
  const result: Catalog = {
    articles: new Map(),
    assets: new Map(),
    files: manifest.files,
    globals: [],
    publicKey: offlineKeys[manifest.kid],
    scope: manifest.scope,
    signed,
    site: manifest.scope === "site",
    time: Date.parse(manifest.createdAt),
  };
  for (const file of manifest.files) {
    addFile(result, file);
  }
  indexed.set(signed, { key: manifest.kid, value: result });
  return result;
}

function compare(left: Catalog, right: Catalog) {
  return left.time - right.time || Number(left.site) - Number(right.site);
}

function sameFiles(previous: OfflineFile[] | undefined, next: OfflineFile[]) {
  if (previous?.length !== next.length) {
    return false;
  }
  const hashes = new Map(
    previous.map(({ path, sha256: hash }) => [path, hash])
  );
  return next.every(({ path, sha256: hash }) => hashes.get(path) === hash);
}

function changedArticle(
  slug: string,
  previous: Catalog | undefined,
  source: Catalog
) {
  return !(
    sameFiles(previous?.articles.get(slug), source.articles.get(slug) ?? []) &&
    sameFiles(previous?.assets.get(slug) ?? [], source.assets.get(slug) ?? [])
  );
}

async function readState(cache: Cache): Promise<VerifiedState> {
  const response = await cache.match(url(metadataPath));
  const revision = response?.headers.get("ETag");
  if (!(response && revision)) {
    return empty;
  }
  const keys = JSON.stringify(offlineKeys);
  if (snapshot?.revision === revision && snapshot.keys === keys) {
    await response.body?.cancel();
    return snapshot.verified;
  }
  const state: State = await response.json();
  const verified = await validateState(state);
  snapshot = { keys, revision, verified };
  return verified;
}

function selectedFiles(source: Catalog, slugs: Iterable<string>) {
  const files = new Set(source.globals);
  for (const slug of slugs) {
    for (const file of source.articles.get(slug) ?? []) {
      files.add(file);
    }
    for (const file of source.assets.get(slug) ?? []) {
      files.add(file);
    }
  }
  return files;
}

function sourceGroups(articles: Map<string, Article>) {
  const groups = new Map<string, string[]>();
  for (const [slug, { source }] of articles) {
    const group = groups.get(source);
    if (group) {
      group.push(slug);
    } else {
      groups.set(source, [slug]);
    }
  }
  return groups;
}

function selection(
  articles: Map<string, Article>,
  catalogs: Map<string, Catalog>
) {
  const groups: { files: Set<OfflineFile>; source: Catalog }[] = [];
  for (const [id, slugs] of sourceGroups(articles)) {
    const source = catalogs.get(id);
    if (source) {
      groups.push({ files: selectedFiles(source, slugs), source });
    }
  }
  return groups;
}

function routesFor(groups: ReturnType<typeof selection>) {
  const latest = new Map<string, string>();
  const bySource = new Map<string, Map<string, string>>();
  const conflicts = new Set<string>();
  for (const { files, source } of groups.sort((left, right) =>
    compare(left.source, right.source)
  )) {
    const routes = new Map<string, string>();
    for (const file of files) {
      const previous = latest.get(file.path);
      if (previous && previous !== file.sha256) {
        conflicts.add(file.path);
      }
      routes.set(file.path, file.sha256);
      latest.set(file.path, file.sha256);
    }
    bySource.set(source.signed.signature, routes);
  }
  return { bySource, conflicts, latest };
}

function validatePolicy(policy: unknown): Policy {
  const value = (
    typeof policy === "object" && policy !== null ? policy : {}
  ) as Partial<Record<keyof Policy, unknown>>;
  return {
    excluded: Array.isArray(value.excluded)
      ? [...new Set(value.excluded.filter((slug) => typeof slug === "string"))]
      : [],
    explicit: value.explicit === true,
    keepAll: value.keepAll === true,
  };
}

async function validateState(state: State): Promise<VerifiedState> {
  const results = await Promise.allSettled(
    Object.values(state.sources).map((signed) => catalog(signed))
  );
  const catalogs = new Map<string, Catalog>();
  for (const result of results) {
    if (result.status === "fulfilled") {
      catalogs.set(result.value.signed.signature, result.value);
    }
  }
  const articles = new Map(
    Object.entries(state.articles).filter(([slug, article]) =>
      catalogs.get(article.source)?.articles.has(slug)
    )
  );
  const online =
    state.online && catalogs.get(state.online)?.site ? state.online : null;
  const live = state.live && catalogs.get(state.live)?.site ? state.live : null;
  const policy = validatePolicy(state.policy);
  return {
    catalogs,
    policy,
    recovery: [
      ...new Set([...(state.recovery ?? []), ...Object.keys(state.articles)]),
    ].filter((slug) => !articles.has(slug)),
    routes: routesFor(selection(articles, catalogs)),
    state: {
      ...state,
      articles: Object.fromEntries(articles),
      live,
      online,
      policy,
    },
  };
}

class Store {
  readonly articles: Map<string, Article>;
  readonly cache: Cache;
  readonly catalogs: Map<string, Catalog>;
  readonly policy: Policy;
  readonly recovery: string[];
  readonly written = new Set<string>();
  live: string | null;
  online: string | null;

  constructor(cache: Cache, original: VerifiedState) {
    this.cache = cache;
    this.articles = new Map(Object.entries(original.state.articles));
    this.catalogs = new Map(original.catalogs);
    this.policy = {
      ...original.policy,
      excluded: [...original.policy.excluded],
    };
    this.recovery = original.recovery;
    this.live = original.state.live ?? null;
    this.online = original.state.online;
  }

  source(id: string) {
    return this.catalogs.get(id);
  }

  site() {
    return this.online ? this.source(this.online) : undefined;
  }

  remember(source: Catalog) {
    const id = source.signed.signature;
    this.catalogs.set(id, source);
    return id;
  }

  selected() {
    return selection(this.articles, this.catalogs);
  }

  async commit() {
    const groups = this.selected();
    const routes = routesFor(groups);
    const sources = new Map<string, SignedManifest>();
    for (const id of [this.online, this.live]) {
      const source = id && this.source(id);
      if (source) {
        sources.set(source.signed.signature, source.signed);
      }
    }
    for (const { source } of groups) {
      sources.set(source.signed.signature, source.signed);
    }
    const recovery = this.recovery.filter((slug) => !this.articles.has(slug));
    const state: State = {
      articles: Object.fromEntries(this.articles),
      live: this.live,
      online: this.online,
      policy: this.policy,
      recovery,
      sources: Object.fromEntries(sources),
    };
    const revision = crypto.randomUUID();
    const metadata = new Response(JSON.stringify(state), {
      headers: { ETag: revision },
    });
    await navigator.locks.request(routesLock, () =>
      this.cache.put(url(metadataPath), metadata)
    );
    const catalogs = new Map(
      [...sources.keys()].flatMap((id) => {
        const source = this.catalogs.get(id);
        return source ? [[id, source] as const] : [];
      })
    );
    snapshot = {
      keys: JSON.stringify(offlineKeys),
      revision,
      verified: {
        catalogs,
        policy: this.policy,
        recovery,
        routes,
        state,
      },
    };
    this.written.clear();
    const prefix = url(objectPath);
    const live = new Set<string>();
    for (const paths of routes.bySource.values()) {
      for (const hash of paths.values()) {
        live.add(hash);
      }
    }
    const keys = await this.cache.keys();
    const unreachable = keys
      .map((request) => request.url)
      .filter(
        (key) => key.startsWith(prefix) && !live.has(key.slice(prefix.length))
      );
    await deleteObjects(this.cache, unreachable);
  }

  async put(hash: string, bytes: Uint8Array<ArrayBuffer>) {
    const key = url(objectPath + hash);
    await this.cache.put(key, new Response(bytes));
    this.written.add(key);
  }

  async rollback() {
    await deleteObjects(this.cache, [...this.written]);
  }

  async applyOnline(
    source: Catalog,
    slugs: Iterable<string>,
    refreshing: boolean,
    options: TransferOptions = {}
  ) {
    const selected: string[] = [];
    let updated = 0;
    for (const slug of slugs) {
      const current = this.articles.get(slug);
      const previous = current && this.source(current.source);
      if (previous && compare(source, previous) < 0) {
        continue;
      }
      const files = source.articles.get(slug);
      if (files) {
        selected.push(slug);
        updated += Number(changedArticle(slug, previous, source));
        this.articles.set(slug, {
          archived: false,
          source: this.remember(source),
        });
      } else if (!(refreshing || current)) {
        throw new Error(`Offline article is unavailable: ${slug}`);
      }
    }
    if (selected.length) {
      await downloadFiles(this, selectedFiles(source, selected), options);
    }
    const site = this.site();
    if (site) {
      reconcileArchived(this, site);
    }
    await this.commit();
    return updated;
  }
}

function locked<Result>(
  run: (store: Store) => Promise<Result>
): Promise<Result> {
  return navigator.locks.request(cacheName, async () => {
    const cache = await caches.open(cacheName);
    const store = new Store(cache, await readState(cache));
    try {
      return await run(store);
    } catch (error) {
      await store.rollback();
      throw error;
    }
  });
}

function fetchSite(store: Store, required: true): Promise<Catalog>;
function fetchSite(store: Store, required: false): Promise<Catalog | undefined>;
async function fetchSite(store: Store, required: boolean) {
  const response = await fetch(
    url(`/offline/index.json?v=${crypto.randomUUID()}`),
    {
      cache: "no-store",
      signal: AbortSignal.timeout(networkTimeoutMs),
    }
  ).catch((error: unknown) => {
    if (required) {
      throw error;
    }
  });
  if (!response?.ok) {
    if (required) {
      throw new Error(`Offline index request failed: ${response?.status}`);
    }
    return store.live ? store.source(store.live) : undefined;
  }
  const source = await catalog(await response.json());
  if (!source.site) {
    throw new Error("Offline index must have site scope");
  }
  store.live = store.remember(source);
  const latest = store.site();
  if (!latest || compare(source, latest) > 0) {
    store.online = store.live;
  }
  return source;
}

async function deleteObjects(cache: Cache, paths: string[]) {
  function* batches() {
    for (let offset = 0; offset < paths.length; offset += 32) {
      yield Promise.all(
        paths.slice(offset, offset + 32).map((path) => cache.delete(path))
      );
    }
  }
  await Array.fromAsync(batches());
}

async function missingBytes(store: Store, files: Iterable<OfflineFile>) {
  const prefix = url(objectPath);
  const present = new Set(
    (await store.cache.keys()).map((request) => request.url)
  );
  let total = 0;
  for (const { bytes, sha256: hash } of files) {
    const key = prefix + hash;
    if (!present.has(key)) {
      total += bytes;
      present.add(key);
    }
  }
  return total;
}

async function downloadFiles(
  store: Store,
  files: Iterable<OfflineFile>,
  { onProgress }: TransferOptions = {}
) {
  const unique = new Map<string, OfflineFile>();
  for (const file of files) {
    unique.set(file.sha256, file);
  }
  const queue = unique.values();
  const transfer = new AbortController();
  const total = onProgress ? await missingBytes(store, unique.values()) : 0;
  let done = 0;
  let reported = 0;
  function report(size: number) {
    done += size;
    const now = performance.now();
    if (
      onProgress &&
      total > 0 &&
      (done >= total || now - reported >= progressIntervalMs)
    ) {
      reported = now;
      onProgress({ done: Math.min(done, total), total });
    }
  }
  async function download(file: OfflineFile) {
    transfer.signal.throwIfAborted();
    const key = url(objectPath + file.sha256);
    const cached = await store.cache.match(key);
    if (cached) {
      await cached.body?.cancel();
      return;
    }
    const response = await fetch(
      url(`${file.path}?offline-sha256=${file.sha256}`),
      {
        cache: "no-store",
        signal: AbortSignal.any([
          transfer.signal,
          AbortSignal.timeout(networkTimeoutMs),
        ]),
      }
    );
    if (!response.ok) {
      throw new Error(
        `Offline file request failed: ${file.path} (${response.status})`
      );
    }
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.length !== file.bytes || (await sha256(bytes)) !== file.sha256) {
      throw new Error(`Invalid offline file: ${file.path}`);
    }
    await store.put(file.sha256, bytes);
    report(file.bytes);
  }
  async function worker() {
    function* transfers() {
      for (const file of queue) {
        yield download(file);
      }
    }
    try {
      await Array.fromAsync(transfers());
    } catch (error) {
      transfer.abort(error);
      throw error;
    }
  }
  const workers = Array.from({ length: Math.min(unique.size, 8) }, worker);
  const results = await Promise.allSettled(workers);
  for (const result of results) {
    if (result.status === "rejected") {
      throw result.reason;
    }
  }
}

function saveDataOn() {
  const { connection } = navigator as Navigator & {
    connection?: { saveData?: boolean };
  };
  return connection?.saveData === true;
}

function syncExisting(options: TransferOptions) {
  return locked(async (store) => {
    const site = await fetchSite(store, true);
    const saved = new Set([...store.articles.keys(), ...store.recovery]);
    const excluded = new Set(store.policy.excluded);
    const fresh = store.policy.keepAll
      ? [...site.articles.keys()].filter(
          (slug) => !(saved.has(slug) || excluded.has(slug))
        )
      : [];
    const paused = fresh.length > 0 && saveDataOn();
    const pending = paused ? [] : fresh;
    const updated = await store.applyOnline(
      site,
      saved,
      true,
      pending.length ? {} : options
    );
    const total =
      pending.length && options.onProgress
        ? await missingBytes(store, selectedFiles(site, pending))
        : 0;
    return { pending, paused, site, total, updated };
  });
}

function syncKeepAllBatch(
  site: Catalog,
  pending: string[],
  options: TransferOptions
) {
  return locked(async (store) => {
    if (!store.policy.keepAll || store.live !== site.signed.signature) {
      return { stop: true, paused: false, updated: 0 };
    }
    const excluded = new Set(store.policy.excluded);
    const slugs = pending.filter(
      (slug) => !(store.articles.has(slug) || excluded.has(slug))
    );
    if (saveDataOn()) {
      return { stop: true, paused: true, updated: 0 };
    }
    return {
      stop: false,
      paused: false,
      updated: slugs.length
        ? await store.applyOnline(site, slugs, true, options)
        : 0,
    };
  });
}

export async function syncOfflineWithReport(
  options: TransferOptions = {}
): Promise<SyncReport> {
  const { pending, paused, site, total, updated } = await syncExisting(options);
  async function expand(
    offset: number,
    count: number,
    downloaded: number
  ): Promise<SyncReport> {
    if (offset >= pending.length) {
      return { paused, updated: count };
    }
    let batchDone = 0;
    // Release the lock after each commit so Shelf can change the policy.
    const batch = await syncKeepAllBatch(
      site,
      pending.slice(offset, offset + keepAllBatchSize),
      total > 0
        ? {
            onProgress: ({ done }) => {
              batchDone = done;
              options.onProgress?.({
                done: Math.min(downloaded + done, total),
                total,
              });
            },
          }
        : {}
    );
    if (batch.stop) {
      return { paused: batch.paused, updated: count };
    }
    return expand(
      offset + keepAllBatchSize,
      count + batch.updated,
      downloaded + batchDone
    );
  }
  return expand(0, updated, 0);
}

export async function syncOffline(options: TransferOptions = {}) {
  return (await syncOfflineWithReport(options)).updated;
}

function enableKeepAll(store: Store): SaveResult {
  const { policy } = store;
  if (policy.explicit || policy.keepAll) {
    return {};
  }
  policy.keepAll = true;
  return { keepAllEnabled: true };
}

export function saveOffline(
  slug: string,
  options: TransferOptions = {}
): Promise<SaveResult> {
  return saveOfflineMany([slug], options);
}

export async function saveOfflineMany(
  slugs: string[],
  options: TransferOptions = {}
): Promise<SaveResult> {
  if (slugs.length === 0) {
    return {};
  }
  return await locked(async (store) => {
    const site = await fetchSite(store, false);
    if (!site) {
      if (!slugs.every((slug) => store.articles.has(slug))) {
        throw new Error("Offline index is unavailable");
      }
      return {};
    }
    // A save written in the same commit keeps the setting off if it fails.
    const result = enableKeepAll(store);
    store.policy.excluded = store.policy.excluded.filter(
      (slug) => !slugs.includes(slug)
    );
    await store.applyOnline(site, new Set(slugs), false, options);
    return result;
  });
}

export async function getOfflinePolicy(): Promise<{ keepAll: boolean }> {
  const { policy } = await readState(await caches.open(cacheName));
  return { keepAll: policy.keepAll };
}

export function setKeepAll(on: boolean): Promise<void> {
  return locked(async (store) => {
    store.policy.explicit = true;
    store.policy.keepAll = on;
    await store.commit();
  });
}

export function removeOffline(slugs: string[]): Promise<void> {
  return locked(async (store) => {
    let changed = false;
    for (const slug of slugs) {
      changed = store.articles.delete(slug) || changed;
      if (store.policy.keepAll && !store.policy.excluded.includes(slug)) {
        store.policy.excluded.push(slug);
        changed = true;
      }
    }
    if (changed) {
      await store.commit();
    }
  });
}

export function offlineResponse(
  path: string,
  getArticle?: () => Promise<string | undefined>
): Promise<Response | undefined> {
  if (!isOfflinePath(path)) {
    return Promise.resolve(undefined);
  }
  return navigator.locks.request(routesLock, { mode: "shared" }, async () => {
    const cache = await caches.open(cacheName);
    const { routes, state } = await readState(cache);
    const slug = routes.conflicts.has(path) ? await getArticle?.() : undefined;
    const source = slug && state.articles[slug]?.source;
    const specific = source
      ? routes.bySource.get(source)?.get(path)
      : undefined;
    const hash = specific ?? routes.latest.get(path);
    const object = hash ? await cache.match(url(objectPath + hash)) : undefined;
    if (object) {
      const ext = path.slice(path.lastIndexOf(".") + 1).toLowerCase();
      const type = Object.hasOwn(mimeTypes, ext)
        ? mimeTypes[ext]
        : "application/octet-stream";
      return new Response(object.body, { headers: { "Content-Type": type } });
    }
  });
}

export async function listOffline({
  canonicalMaps = false,
} = {}): Promise<
  { slug: string; archived: boolean; issue?: number; redirectOnly?: true }[]
> {
  const { catalogs, state } = await readState(await caches.open(cacheName));
  return Object.entries(state.articles)
    .flatMap(([slug, { archived, source }]) => {
      const sourceCatalog = catalogs.get(source);
      const scope = sourceCatalog?.scope;
      const entry = scope?.startsWith("issue:")
        ? { archived, issue: Number(scope.slice("issue:".length)), slug }
        : { archived, slug };
      const domain = DOMAIN_PAGE_BY_MOC.get(slug);
      if (
        !domain ||
        sourceCatalog?.articles
          .get(slug)
          ?.some(({ path }) => path === `${domain}/index.html`)
      ) {
        return [entry];
      }
      return canonicalMaps ? [] : [{ ...entry, redirectOnly: true as const }];
    })
    .sort((left, right) => left.slug.localeCompare(right.slug));
}

export interface ExportOptions {
  /** Reader state to carry; the caller gathers it, nothing is added here. */
  extras?: BundleExtras;
  /** Offline articles to include; defaults to every saved offline article. */
  slugs?: string[];
}

function exportArticles(store: Store, slugs?: string[]) {
  if (!slugs) {
    return store.articles;
  }
  const wanted = new Set(slugs);
  return new Map([...store.articles].filter(([slug]) => wanted.has(slug)));
}

function sharedLocked<Result>(
  run: (store: Store) => Promise<Result>
): Promise<Result> {
  return navigator.locks.request(cacheName, { mode: "shared" }, async () => {
    const cache = await caches.open(cacheName);
    return run(new Store(cache, await readState(cache)));
  });
}

export function exportOffline({
  extras = {},
  slugs,
}: ExportOptions = {}): Promise<Blob> {
  return sharedLocked((store) =>
    Promise.resolve(exportSnapshot(store, extras, slugs))
  );
}

/** Bytes of the objects an export would carry, counting each hash once. */
export function estimateExport(slugs?: string[]): Promise<number> {
  return sharedLocked((store) => {
    const sizes = new Map<string, number>();
    for (const { files } of selection(
      exportArticles(store, slugs),
      store.catalogs
    )) {
      for (const { bytes, sha256: hash } of files) {
        sizes.set(hash, bytes);
      }
    }
    return Promise.resolve(
      [...sizes.values()].reduce((total, bytes) => total + bytes, 0)
    );
  });
}

function exportSnapshot(store: Store, extras: BundleExtras, slugs?: string[]) {
  const articles = exportArticles(store, slugs);
  const groups = selection(articles, store.catalogs);
  const manifests = groups.map(({ source }) => source.signed);
  const site = store.site();
  if (site && !manifests.includes(site.signed)) {
    manifests.push(site.signed);
  }
  if (manifests.length === 0) {
    throw new Error("No signed offline manifest available to export");
  }
  function* objects() {
    const written = new Set<string>();
    for (const { files } of groups) {
      for (const { sha256: hash } of files) {
        if (written.has(hash)) {
          continue;
        }
        written.add(hash);
        yield exportObject(store.cache, hash);
      }
    }
  }
  return writeBundle(
    { ...extras, slugs: [...articles.keys()] },
    manifests,
    objects()
  );
}

async function exportObject(
  cache: Cache,
  hash: string
): Promise<[string, string]> {
  const response = await cache.match(url(objectPath + hash));
  if (!response) {
    throw new Error(`Missing cached offline object: ${hash}`);
  }
  return [hash, encodeObject(new Uint8Array(await response.arrayBuffer()))];
}

function encodeObject(bytes: Uint8Array<ArrayBuffer>) {
  if (typeof bytes.toBase64 === "function") {
    return bytes.toBase64();
  }
  const chunks: string[] = [];
  const size = 12_288;
  for (let offset = 0; offset < bytes.length; offset += size) {
    chunks.push(
      btoa(String.fromCharCode(...bytes.subarray(offset, offset + size)))
    );
  }
  return chunks.join("");
}

function decodeObject(base64: string) {
  if (typeof Uint8Array.fromBase64 === "function") {
    return Uint8Array.fromBase64(base64, { lastChunkHandling: "strict" });
  }
  const decoded = atob(base64);
  return Uint8Array.from(decoded, (char) => char.charCodeAt(0));
}

/**
 * Verifies a bundle end to end. With a store the verified objects are staged
 * in the cache; without one nothing is written.
 */
async function readImport(blob: Blob, store?: Store) {
  const catalogs = new Map<string, Catalog>();
  const lengths = new Map<string, number>();
  const received = new Set<string>();
  const deferred = new Set<string>();

  async function register(signed: SignedManifest[]) {
    for (const source of await Promise.all(signed.map(catalog))) {
      catalogs.set(source.signed.signature, source);
      for (const file of source.files) {
        const size = lengths.get(file.sha256);
        if (size !== undefined && size !== file.bytes) {
          throw new Error(`Conflicting offline object length: ${file.sha256}`);
        }
        lengths.set(file.sha256, file.bytes);
      }
    }
  }

  async function write(hash: string, base64: string) {
    const size = lengths.get(hash);
    if (!hashPattern.test(hash) || size === undefined) {
      throw new Error(`Unknown offline object: ${hash}`);
    }
    const bytes = decodeObject(base64);
    if (
      base64.length !== Math.ceil(size / 3) * 4 ||
      bytes.length !== size ||
      (typeof Uint8Array.fromBase64 !== "function" &&
        encodeObject(bytes) !== base64) ||
      (await sha256(bytes)) !== hash
    ) {
      throw new Error(`Invalid offline object: ${hash}`);
    }
    if (store) {
      const cached = await store.cache.match(url(objectPath + hash));
      if (cached) {
        await cached.body?.cancel();
      } else {
        await store.put(hash, bytes);
      }
    }
    received.add(hash);
  }

  const { slugs, ...extras } = await readBundle(
    blob,
    register,
    (hash, base64) => {
      if (catalogs.size > 0) {
        return write(hash, base64);
      }
      deferred.add(hash);
      return Promise.resolve();
    }
  );
  if (deferred.size) {
    await readBundle(blob, () => Promise.resolve(), write);
  }
  return {
    catalogs,
    candidates: importedArticles(catalogs, received, slugs),
    extras,
  };
}

function completeArticles(
  source: Catalog,
  received: Set<string>,
  wanted?: ReadonlySet<string>
) {
  const complete: string[] = [];
  const includes = (file: OfflineFile) => received.has(file.sha256);
  if (source.globals.every(includes)) {
    for (const [slug, files] of source.articles) {
      if (
        (!wanted || wanted.has(slug)) &&
        files.every(includes) &&
        (source.assets.get(slug) ?? []).every(includes)
      ) {
        complete.push(slug);
      }
    }
  }
  return complete;
}

function importedArticles(
  catalogs: Map<string, Catalog>,
  received: Set<string>,
  slugs?: string[]
) {
  const wanted = slugs && new Set(slugs);
  const covered = new Set<string>();
  const candidates = new Map<string, Catalog>();
  for (const source of catalogs.values()) {
    const complete = completeArticles(source, received, wanted);
    for (const file of selectedFiles(source, complete)) {
      covered.add(file.sha256);
    }
    for (const slug of complete) {
      const previous = candidates.get(slug);
      if (!previous || compare(source, previous) > 0) {
        candidates.set(slug, source);
      }
    }
  }
  if (wanted && candidates.size !== wanted.size) {
    throw new Error("Invalid reader bundle article selection");
  }
  for (const hash of received) {
    if (!covered.has(hash)) {
      throw new Error(
        `Offline object belongs to an incomplete article: ${hash}`
      );
    }
  }
  return candidates;
}

function adoptSite(store: Store, catalogs: Map<string, Catalog>) {
  let online = store.site();
  for (const source of catalogs.values()) {
    if (source.site && (!online || compare(source, online) > 0)) {
      store.online = store.remember(source);
      online = source;
    }
  }
  return online;
}

function selectImported(
  store: Store,
  candidates: Map<string, Catalog>,
  online?: Catalog
) {
  let updated = 0;
  let selected = false;
  for (const [slug, source] of candidates) {
    const current = store.articles.get(slug);
    const previous = current && store.source(current.source);
    if (previous && compare(source, previous) <= 0) {
      continue;
    }
    const archived = !!(
      online &&
      compare(online, source) >= 0 &&
      !online.articles.has(slug)
    );
    store.articles.set(slug, { archived, source: store.remember(source) });
    updated += Number(changedArticle(slug, previous, source));
    selected = true;
  }
  return { selected, updated };
}

function reconcileArchived(store: Store, online: Catalog) {
  for (const [slug, article] of store.articles) {
    const previous = store.source(article.source);
    const archived = !online.articles.has(slug);
    if (
      previous &&
      archived !== article.archived &&
      compare(online, previous) >= 0
    ) {
      store.articles.set(slug, { ...article, archived });
    }
  }
}

export interface OfflineBundleSummary {
  archived: string[];
  articles: { new: string[]; skipped: string[]; updated: string[] };
  bytes: number;
  history: number;
  progress: number;
  restored: string[];
  saved: number;
  scopes: string[];
  willEnableKeepAll: boolean;
}

export type ImportedOffline = BundleExtras & SaveResult & { updated: number };

function classifyImported(store: Store, candidates: Map<string, Catalog>) {
  const articles: OfflineBundleSummary["articles"] = {
    new: [],
    skipped: [],
    updated: [],
  };
  for (const [slug, source] of candidates) {
    const current = store.articles.get(slug);
    const previous = current && store.source(current.source);
    if (!current) {
      articles.new.push(slug);
    } else if (
      previous &&
      (compare(source, previous) <= 0 ||
        !changedArticle(slug, previous, source))
    ) {
      articles.skipped.push(slug);
    } else {
      articles.updated.push(slug);
    }
  }
  for (const group of Object.values(articles)) {
    group.sort();
  }
  return articles;
}

function mergeImported(
  store: Store,
  catalogs: Map<string, Catalog>,
  candidates: Map<string, Catalog>,
  allowKeepAll: boolean
) {
  const previousSite = store.site();
  const online = adoptSite(store, catalogs);
  const { selected, updated } = selectImported(store, candidates, online);
  if (online && online !== previousSite) {
    reconcileArchived(store, online);
  }
  const changed = selected || online !== previousSite;
  const policyChange =
    changed && allowKeepAll && store.articles.size > 0
      ? enableKeepAll(store)
      : {};
  return { changed, policyChange, updated };
}

function describeImport(
  store: Store,
  catalogs: Map<string, Catalog>,
  candidates: Map<string, Catalog>
) {
  const articles = classifyImported(store, candidates);
  const before = new Map(store.articles);
  const { policyChange } = mergeImported(store, catalogs, candidates, true);
  const archived: string[] = [];
  const restored: string[] = [];
  for (const [slug, article] of store.articles) {
    const previous = before.get(slug);
    if (previous && previous.archived !== article.archived) {
      (article.archived ? archived : restored).push(slug);
    }
  }
  return {
    archived: archived.sort(),
    articles,
    restored: restored.sort(),
    willEnableKeepAll: policyChange.keepAllEnabled === true,
  };
}

/**
 * Fully verifies a bundle (signatures, hashes, lengths, completeness and the
 * schema of its reader state) and reports what importing it would do, without
 * writing any object or state. The cache lock is only taken, shared, to read
 * the current state after the bytes are verified.
 */
export async function inspectOffline(
  blob: Blob
): Promise<OfflineBundleSummary> {
  const { candidates, catalogs, extras } = await readImport(blob);
  const changes = await sharedLocked((store) =>
    Promise.resolve(describeImport(store, catalogs, candidates))
  );
  return {
    ...changes,
    bytes: blob.size,
    history: extras.history?.length ?? 0,
    progress: Object.keys(extras.progress ?? {}).length,
    saved: extras.saved?.length ?? 0,
    scopes: [...new Set([...catalogs.values()].map(({ scope }) => scope))].sort(
      (left, right) => left.localeCompare(right, "en", { numeric: true })
    ),
  };
}

export function importOffline(
  blob: Blob,
  { allowKeepAll = true } = {}
): Promise<ImportedOffline> {
  return locked(async (store) => {
    const { candidates, catalogs, extras } = await readImport(blob, store);
    const { changed, policyChange, updated } = mergeImported(
      store,
      catalogs,
      candidates,
      allowKeepAll
    );
    if (changed) {
      await store.commit();
      return { ...extras, updated, ...policyChange };
    }
    await store.rollback();
    return { ...extras, updated };
  });
}
