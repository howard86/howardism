import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  expect,
  it,
  spyOn,
} from "bun:test";
import type {
  OfflineFile,
  OfflineManifest,
  ReaderBundle,
  SignedManifest,
} from "@howardism/article-contract/offline";
import { sha256 } from "@howardism/article-contract/offline";
import { offlineKeys } from "./offline-keys";
import {
  estimateExport,
  exportOffline,
  getOfflinePolicy,
  importOffline,
  inspectOffline,
  listOffline,
  offlineResponse,
  removeOffline,
  saveOffline,
  saveOfflineMany,
  setKeepAll,
  syncOffline,
  syncOfflineWithReport,
} from "./offline-store";
import { offlineRequest, respondOffline } from "./offline-worker";
import { resetReadingStoreCache } from "./reading-store";

const origin = "https://reader.example";
const kid = "offline-store-test";
const replacementKid = "offline-store-test-replacement";
const english = "/articles/first/index.html";
const chinese = "/zh-TW/articles/first/index.html";
const flight = "/articles/first/__next._tree.txt";
const second = "/articles/second/index.html";
const third = "/articles/third/index.html";
const statePath = `${origin}/offline/.reader/state`;
const image = "/assets/first.png";
const otherImage = "/assets/second.png";
const script = "/_next/static/chunks/reader.js";
const mapSlug = "moc-agent-systems";
const mapRoute = "/articles/domain/agent-systems/";
const mapHtml = `${mapRoute}index.html`;
const mapFlight = `${mapRoute}index.txt`;
const mapRedirect = `/articles/${mapSlug}/index.html`;
const encoder = new TextEncoder();
const firstDate = "2026-10-01T00:00:00.000Z";
const laterDate = "2026-11-01T00:00:00.000Z";
const readEntry = { firstReadAt: 1, lastReadAt: 2, pct: 0.5, slug: "first" };
const savedEntry = { savedAt: 3, slug: "second" };
const position = { headingId: "intro", pct: 0.4 };
const files = [
  [english, "English"],
  [chinese, "中文"],
  [flight, "RSC"],
  [second, "Second"],
  [image, "first image"],
  [otherImage, "second image"],
  [script, "shared script"],
] as const;

let privateKey: CryptoKey;
let replacementKey: CryptoKey;
let publicKeyBase64: string;
let network: ReturnType<typeof spyOn<typeof globalThis, "fetch">>;
let index: SignedManifest;
let resources: Map<string, string>;
let requests: URL[];
let entries: Map<string, { body: ArrayBuffer; headers: Headers }>;
let previousGlobals: Map<string, PropertyDescriptor | undefined>;
let failMetadata: boolean;
let forceOffline: boolean;

beforeAll(async () => {
  const keys = await crypto.subtle.generateKey("Ed25519", true, [
    "sign",
    "verify",
  ]);
  ({ privateKey } = keys);
  const exported = await crypto.subtle.exportKey("spki", keys.publicKey);
  publicKeyBase64 = new Uint8Array(exported).toBase64();
  const replacement = await crypto.subtle.generateKey("Ed25519", true, [
    "sign",
    "verify",
  ]);
  ({ privateKey: replacementKey } = replacement);
  const replacementPublic = await crypto.subtle.exportKey(
    "spki",
    replacement.publicKey
  );
  offlineKeys[replacementKid] = new Uint8Array(replacementPublic).toBase64();
});

afterAll(() => {
  delete offlineKeys[kid];
  delete offlineKeys[replacementKid];
});

beforeEach(() => {
  offlineKeys[kid] = publicKeyBase64;
  resources = new Map(files);
  requests = [];
  entries = new Map();
  failMetadata = false;
  forceOffline = false;
  const cache = {
    delete: (path: string) => Promise.resolve(entries.delete(path)),
    keys: () =>
      Promise.resolve([...entries.keys()].map((path) => new Request(path))),
    match: (path: string) => {
      const entry = entries.get(path);
      return Promise.resolve(
        entry && new Response(entry.body, { headers: entry.headers })
      );
    },
    put: async (path: string, response: Response) => {
      if (failMetadata && path.endsWith("/state")) {
        throw new Error("Metadata write failed");
      }
      entries.set(path, {
        body: await response.arrayBuffer(),
        headers: response.headers,
      });
    },
  };
  const pending = new Map<string, Promise<unknown>>();
  const props = {
    caches: { open: () => Promise.resolve(cache) },
    location: { origin },
    navigator: {
      get onLine() {
        return !forceOffline;
      },
      locks: {
        request<Result>(
          name: string,
          options: LockOptions | (() => Promise<Result>),
          callback?: () => Promise<Result>
        ) {
          const next = (pending.get(name) ?? Promise.resolve()).then(
            typeof options === "function" ? options : callback
          );
          pending.set(
            name,
            next.catch(() => undefined)
          );
          return next;
        },
      },
    },
  };
  previousGlobals = new Map();
  for (const [name, value] of Object.entries(props)) {
    previousGlobals.set(
      name,
      Object.getOwnPropertyDescriptor(globalThis, name)
    );
    Object.defineProperty(globalThis, name, { configurable: true, value });
  }
  const mockFetch = (input: URL | RequestInfo) => {
    const request = new URL(String(input));
    requests.push(request);
    if (forceOffline) {
      return Promise.reject(new Error("Network unavailable"));
    }
    if (request.pathname === "/offline/index.json") {
      return Promise.resolve(Response.json(index));
    }
    const body = resources.get(request.pathname);
    return Promise.resolve(
      body === undefined
        ? new Response(null, { status: 404 })
        : new Response(body)
    );
  };
  network = spyOn(globalThis, "fetch").mockImplementation(
    Object.assign(mockFetch, { preconnect: globalThis.fetch.preconnect })
  );
});

afterEach(() => {
  localStorage.clear();
  resetReadingStoreCache();
  network.mockRestore();
  for (const [name, descriptor] of previousGlobals) {
    if (descriptor) {
      Object.defineProperty(globalThis, name, descriptor);
    } else {
      Reflect.deleteProperty(globalThis, name);
    }
  }
});

async function fileFor(path: string, text: string): Promise<OfflineFile> {
  const bytes = encoder.encode(text);
  const slug = path.startsWith(mapRoute)
    ? mapSlug
    : (path.split("/articles/")[1]?.split("/")[0] ?? null);
  const owners = path === image ? ["first"] : ["second"];
  const locale = path.startsWith("/zh-TW/") ? "zh-TW" : "en";
  return {
    bytes: bytes.length,
    locale: slug ? locale : null,
    path,
    sha256: await sha256(bytes),
    slug,
    ...(path.startsWith("/assets/") && { slugs: owners }),
  };
}

async function sign(
  paths: Iterable<readonly [string, string]>,
  createdAt = firstDate,
  scope: OfflineManifest["scope"] = "site",
  signingKid = kid
): Promise<SignedManifest> {
  const manifest: OfflineManifest = {
    appBuild: "test",
    createdAt,
    files: await Promise.all(
      [...paths].map(([path, content]) => fileFor(path, content))
    ),
    kid: signingKid,
    release: "test-release",
    schemaVersion: 1,
    scope,
  };
  const text = JSON.stringify(manifest);
  const key = signingKid === kid ? privateKey : replacementKey;
  const signature = await crypto.subtle.sign(
    "Ed25519",
    key,
    encoder.encode(text)
  );
  return { manifest: text, signature: new Uint8Array(signature).toBase64() };
}

// Saving turns keep-all on by default; these scenarios exercise manual saves.
function manualOnly() {
  return setKeepAll(false);
}

function packing(bundle: ReaderBundle): Promise<Blob> {
  const json = new Blob([JSON.stringify(bundle)]);
  return new Response(
    json.stream().pipeThrough(new CompressionStream("gzip"))
  ).blob();
}

function unpacking(blob: Blob): Promise<ReaderBundle> {
  return new Response(
    blob.stream().pipeThrough(new DecompressionStream("gzip"))
  ).json();
}

function selected(slug: string) {
  return files.filter(([path]) => {
    if (slug === "first") {
      return path !== second && path !== otherImage;
    }
    return path === second || path === otherImage || path === script;
  });
}

async function monthBundle(createdAt = firstDate): Promise<ReaderBundle> {
  const subset = selected("first");
  const results = await Promise.all(
    subset.map(async ([path, text]) => [
      (await fileFor(path, text)).sha256,
      encoder.encode(text).toBase64(),
    ])
  );
  return {
    history: [readEntry],
    manifests: [await sign(subset, createdAt, "month:2026-10")],
    objects: Object.fromEntries(results),
    version: 1,
  };
}

it("round trips a complete signed subset with both locales and just its images", async () => {
  await manualOnly();
  const largeText = `中\\"${"section".repeat(30_000)}`;
  resources.set(english, largeText);
  index = await sign(resources);
  await saveOffline("first");
  expect(await (await offlineResponse(chinese))?.text()).toBe("中文");
  expect(await (await offlineResponse(flight))?.text()).toBe("RSC");
  expect(await offlineResponse(otherImage)).toBeUndefined();
  expect(await offlineResponse(`${english}?query=cache`)).toBeUndefined();
  const history = [readEntry];
  localStorage.setItem("howardism:reading-history", JSON.stringify(history));
  const exported = await exportOffline({ extras: { history: [readEntry] } });
  const bundle = await unpacking(exported);
  expect(bundle.manifests).toEqual([index]);
  expect(Object.keys(bundle.objects)).toHaveLength(selected("first").length);
  entries.clear();
  requests.length = 0;
  expect(await importOffline(exported)).toEqual({
    history,
    keepAllEnabled: true,
    updated: 1,
  });
  expect(await importOffline(exported)).toEqual({ history, updated: 0 });
  expect(await (await offlineResponse(english))?.text()).toBe(largeText);
  expect(requests).toHaveLength(0);
});

it("imports the same monthly bundle twice without network or duplicate objects", async () => {
  await manualOnly();
  const { history, manifests, objects, version } = await monthBundle();
  const bundle = await packing({ history, objects, manifests, version });
  expect(await importOffline(bundle)).toEqual({
    history: [readEntry],
    updated: 1,
  });
  const stored = entries.size;
  expect(await importOffline(bundle)).toEqual({
    history: [readEntry],
    updated: 0,
  });
  expect(entries.size).toBe(stored);
  expect(requests).toHaveLength(0);
});

it("counts a saved map after sync adds the canonical page to a redirect-only bundle", async () => {
  await manualOnly();
  resources.set(
    mapRedirect,
    '<meta http-equiv="refresh" content="0; url=/articles/domain/agent-systems/">'
  );
  index = await sign(resources);
  await saveOffline(mapSlug);
  expect(await listOffline()).toEqual([
    { slug: mapSlug, archived: false, redirectOnly: true },
  ]);
  expect(await listOffline({ canonicalMaps: true })).toEqual([]);

  resources.set(mapHtml, "Map body");
  resources.set(mapFlight, "Map route payload");
  index = await sign(resources, laterDate);
  expect(await syncOffline()).toBe(1);
  const bundle = await exportOffline();
  entries.clear();
  forceOffline = true;
  await importOffline(bundle);
  expect(await listOffline()).toEqual([{ slug: mapSlug, archived: false }]);
  expect(await listOffline({ canonicalMaps: true })).toEqual([
    { slug: mapSlug, archived: false },
  ]);

  const request = new Request(`${origin}${mapRoute}`);
  const route = offlineRequest(request, origin, new Set());
  if (!route) {
    throw new Error("Worker did not recognize the canonical map");
  }
  const response = await respondOffline(request, route, {
    signed: offlineResponse,
    network: fetch,
    shell: () => Promise.resolve(undefined),
  });
  expect(await response.text()).toBe("Map body");
  expect(await (await offlineResponse(mapFlight))?.text()).toBe(
    "Map route payload"
  );
});

it("rejects a tampered signature, tampered object, unknown object and partial article", async () => {
  const original = await monthBundle();
  const bundle = structuredClone(original);
  bundle.manifests[0].manifest += " ";
  await expect(importOffline(await packing(bundle))).rejects.toThrow(
    "signature"
  );
  const hash = (await fileFor(english, "English")).sha256;
  await expect(
    importOffline(
      await packing({
        ...original,
        objects: { ...original.objects, [hash]: "dGFtcGVyIQ==" },
      })
    )
  ).rejects.toThrow("Invalid offline object");
  await expect(
    importOffline(
      await packing({
        ...original,
        objects: { ...original.objects, ["a".repeat(64)]: "" },
      })
    )
  ).rejects.toThrow("Unknown offline object");
  delete original.objects[hash];
  await expect(importOffline(await packing(original))).rejects.toThrow(
    "incomplete article"
  );
  expect(entries.size).toBe(0);
  expect(await listOffline()).toEqual([]);
});

it("archives disappeared articles, keeps their bytes and preserves the archive on export", async () => {
  await manualOnly();
  index = await sign(resources);
  await saveOfflineMany(["first", "second"]);
  index = await sign(selected("second"), laterDate);
  expect(await syncOffline()).toBe(0);
  expect(await listOffline()).toEqual([
    { archived: true, slug: "first" },
    { archived: false, slug: "second" },
  ]);
  expect(await (await offlineResponse(english))?.text()).toBe("English");
  const exported = await exportOffline();
  entries.clear();
  expect(await importOffline(exported)).toEqual({
    keepAllEnabled: true,
    updated: 2,
  });
  expect(await listOffline()).toContainEqual({ archived: true, slug: "first" });
});

it("syncs just the changed objects and bypasses the worker with their signed hashes", async () => {
  await manualOnly();
  index = await sign(resources);
  await saveOffline("first");
  requests.length = 0;
  resources.set(english, "New English");
  index = await sign(resources, laterDate);
  expect(await syncOffline()).toBe(1);
  expect(requests.map(({ pathname }) => pathname)).toEqual([
    "/offline/index.json",
    english,
  ]);
  expect(requests[0].searchParams.get("v")).toBeTruthy();
  expect(requests[1].searchParams.get("offline-sha256")).toBe(
    (await fileFor(english, "New English")).sha256
  );
  expect(await (await offlineResponse(english))?.text()).toBe("New English");
});

it("imports a verified older article without network even with a known newer site", async () => {
  await manualOnly();
  const stale = await packing(await monthBundle());
  resources.set(english, "New English");
  index = await sign(resources, laterDate);
  expect(await syncOffline()).toBe(0);
  requests.length = 0;
  expect(await importOffline(stale)).toEqual({
    history: [readEntry],
    updated: 1,
  });
  expect(requests).toHaveLength(0);
  expect(await (await offlineResponse(english))?.text()).toBe("English");
  expect(await importOffline(stale)).toEqual({
    history: [readEntry],
    updated: 0,
  });
  expect(requests).toHaveLength(0);
  expect(await syncOffline()).toBe(1);
  expect(requests.map(({ pathname }) => pathname)).toEqual([
    "/offline/index.json",
    english,
  ]);
  expect(await (await offlineResponse(english))?.text()).toBe("New English");
});

it("imports an older article offline and updates it on the next online sync", async () => {
  await manualOnly();
  const stale = await packing(await monthBundle());
  resources.set(english, "New English");
  index = await sign(resources, laterDate);
  expect(await syncOffline()).toBe(0);
  expect(await listOffline()).toEqual([]);

  forceOffline = true;
  requests.length = 0;
  expect(await importOffline(stale)).toEqual({
    history: [readEntry],
    updated: 1,
  });
  expect(requests).toHaveLength(0);
  expect(await (await offlineResponse(english))?.text()).toBe("English");

  forceOffline = false;
  expect(await syncOffline()).toBe(1);
  expect(await (await offlineResponse(english))?.text()).toBe("New English");

  forceOffline = true;
  requests.length = 0;
  expect(await importOffline(stale)).toEqual({
    history: [readEntry],
    updated: 0,
  });
  expect(requests).toHaveLength(0);
  expect(await (await offlineResponse(english))?.text()).toBe("New English");
});

it("downloads from the live catalog after importing a newer site manifest", async () => {
  await manualOnly();
  index = await sign(resources);
  const upcoming = new Map(resources);
  upcoming.set(second, "Second article in the next deploy");
  const newer = await sign(upcoming, laterDate);
  await importOffline(
    await packing({ history: [], manifests: [newer], objects: {}, version: 1 })
  );

  await saveOffline("second");
  expect(await (await offlineResponse(second))?.text()).toBe("Second");
  const { manifests } = await unpacking(await exportOffline());
  expect(manifests).toEqual([index, newer]);

  index = newer;
  resources = upcoming;
  expect(await syncOffline()).toBe(1);
  expect(await (await offlineResponse(second))?.text()).toBe(
    "Second article in the next deploy"
  );
});

it("clears the archived badge when an imported site catalog republishes a saved article", async () => {
  await manualOnly();
  index = await sign(resources);
  await saveOffline("first");
  index = await sign(selected("second"), laterDate);
  await syncOffline();
  expect(await listOffline()).toEqual([{ archived: true, slug: "first" }]);

  const republished = new Map(resources);
  republished.set(english, "Republished article");
  const manifest = await sign(republished, "2026-12-01T00:00:00.000Z");
  await importOffline(
    await packing({
      history: [],
      manifests: [manifest],
      objects: {},
      version: 1,
    })
  );

  expect(await listOffline()).toEqual([{ archived: false, slug: "first" }]);
  expect(await (await offlineResponse(english))?.text()).toBe("English");
});

it("keeps the old snapshot after bad network bytes or a failed metadata write", async () => {
  await manualOnly();
  index = await sign(resources);
  await saveOffline("first");
  resources.set(english, "New English");
  index = await sign(resources, laterDate);
  resources.set(english, "Bad network");
  await expect(syncOffline()).rejects.toThrow("Invalid offline file");
  expect(await (await offlineResponse(english))?.text()).toBe("English");
  resources.set(english, "New English");
  failMetadata = true;
  await expect(syncOffline()).rejects.toThrow("Metadata write failed");
  expect(await (await offlineResponse(english))?.text()).toBe("English");
  failMetadata = false;
  expect(await syncOffline()).toBe(1);
});

it("serializes bulk saves and preserves both selections across concurrent writes", async () => {
  index = await sign(resources);
  await Promise.all([
    saveOfflineMany(["first", "first"]),
    saveOffline("second"),
  ]);
  expect(await listOffline()).toEqual([
    { archived: false, slug: "first" },
    { archived: false, slug: "second" },
  ]);
  expect(requests.filter(({ pathname }) => pathname === script)).toHaveLength(
    1
  );
  forceOffline = true;
  await saveOfflineMany(["first", "second"]);
});

it("serves committed articles and resolves cache misses during a stalled refresh", async () => {
  index = await sign(resources);
  await saveOffline("first");
  const started = Promise.withResolvers<void>();
  const response = Promise.withResolvers<Response>();
  network.mockImplementationOnce(
    Object.assign(
      () => {
        started.resolve();
        return response.promise;
      },
      { preconnect: globalThis.fetch.preconnect }
    )
  );
  const refresh = syncOffline();
  await started.promise;
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    const reads = Promise.all([
      offlineResponse(english).then((hit) => hit?.text()),
      offlineResponse(second),
    ]);
    const deadline = new Promise<never>((_, reject) => {
      timeout = setTimeout(
        () => reject(new Error("Offline reads stalled")),
        1000
      );
    });
    expect(await Promise.race([reads, deadline])).toEqual([
      "English",
      undefined,
    ]);
  } finally {
    clearTimeout(timeout);
    response.resolve(Response.json(index));
    await refresh;
  }
});

it.each(["index", "object"])(
  "allows Shelf transfers after a stalled refresh %s request times out",
  async (stage) => {
    index = await sign(resources);
    await saveOffline("first");
    resources.set(english, "Updated English");
    index = await sign(resources, laterDate);
    const bundle = await exportOffline();
    const deadline = new AbortController();
    const started = Promise.withResolvers<void>();
    const timeout = spyOn(AbortSignal, "timeout").mockReturnValue(
      deadline.signal
    );
    const originalFetch = network.getMockImplementation();
    network.mockImplementation(
      Object.assign(
        (input: URL | RequestInfo, init?: RequestInit) => {
          const path = new URL(String(input)).pathname;
          const stalled = stage === "index" ? "/offline/index.json" : english;
          if (path !== stalled) {
            if (!originalFetch) {
              throw new Error("Missing fetch stub");
            }
            return originalFetch(input, init);
          }
          const { promise, reject } = Promise.withResolvers<Response>();
          init?.signal?.addEventListener(
            "abort",
            () => reject(init.signal?.reason),
            { once: true }
          );
          started.resolve();
          return promise;
        },
        { preconnect: globalThis.fetch.preconnect }
      )
    );
    try {
      const refresh = syncOffline();
      await started.promise;
      const exported = exportOffline();
      const imported = importOffline(bundle);
      deadline.abort(new DOMException("Network deadline", "TimeoutError"));
      await expect(refresh).rejects.toThrow("Network deadline");
      expect(timeout).toHaveBeenCalledWith(30_000);
      expect((await unpacking(await exported)).objects).toEqual(
        (await unpacking(bundle)).objects
      );
      expect(await imported).toEqual({ updated: 0 });
    } finally {
      timeout.mockRestore();
    }
  }
);

it("hides retired signatures immediately and recovers saved slugs from a newly signed site", async () => {
  index = await sign(resources);
  await saveOffline("first");
  delete offlineKeys[kid];
  expect(await offlineResponse(english)).toBeUndefined();
  expect(await offlineResponse(script)).toBeUndefined();
  expect(await listOffline()).toEqual([]);
  await expect(exportOffline()).rejects.toThrow("No signed offline manifest");
  forceOffline = true;
  await expect(syncOffline()).rejects.toThrow("Network unavailable");
  forceOffline = false;
  resources.set(english, "Replacement HTML");
  index = await sign(resources, laterDate, "site", replacementKid);
  await saveOffline("second");
  expect(await listOffline()).toEqual([{ archived: false, slug: "second" }]);
  expect(await syncOffline()).toBe(1);
  expect(await listOffline()).toEqual([
    { archived: false, slug: "first" },
    { archived: false, slug: "second" },
  ]);
  expect(await (await offlineResponse(english))?.text()).toBe(
    "Replacement HTML"
  );
});

it("refreshes current articles while preserving archived shared assets across export and import", async () => {
  await manualOnly();
  index = await sign(resources);
  await saveOfflineMany(["first", "second"]);
  resources.delete(english);
  resources.delete(chinese);
  resources.delete(flight);
  resources.delete(image);
  index = await sign(resources, laterDate);
  await syncOffline();
  resources.set(script, "Incompatible replacement script");
  resources.set(second, "Updated second");
  index = await sign(resources, "2026-12-01T00:00:00.000Z");
  expect(await syncOffline()).toBe(1);
  const exported = await exportOffline();
  entries.clear();
  expect(await importOffline(exported)).toEqual({
    keepAllEnabled: true,
    updated: 2,
  });
  const forArticle = (slug: string) =>
    offlineResponse(script, () => Promise.resolve(slug));
  expect(await (await forArticle("first"))?.text()).toBe("shared script");
  expect(await (await forArticle("second"))?.text()).toBe(
    "Incompatible replacement script"
  );
  expect(await (await offlineResponse(script))?.text()).toBe(
    "Incompatible replacement script"
  );
  expect(await (await offlineResponse(english))?.text()).toBe("English");
  expect(await (await offlineResponse(second))?.text()).toBe("Updated second");
});

it("prunes replaced objects and keeps an imported article after a failed refresh", async () => {
  await manualOnly();
  const stale = await packing(await monthBundle());
  index = await sign(resources);
  await saveOffline("second");
  const originalSize = entries.size;
  resources.set(second, "Updated second");
  index = await sign(resources, laterDate);
  await syncOffline();
  expect(entries.size).toBe(originalSize);

  resources.set(english, "Updated English");
  resources.set(chinese, "更新的中文");
  index = await sign(resources, "2026-12-01T00:00:00.000Z");
  await syncOffline();
  resources.set(chinese, "Incorrect Chinese");
  expect(await importOffline(stale)).toEqual({
    history: [readEntry],
    updated: 1,
  });
  const importedSize = entries.size;
  await expect(syncOffline()).rejects.toThrow("Invalid offline file");
  expect(await listOffline()).toEqual([
    { archived: false, slug: "first" },
    { archived: false, slug: "second" },
  ]);
  expect(await (await offlineResponse(english))?.text()).toBe("English");
  expect(await (await offlineResponse(chinese))?.text()).toBe("中文");
  expect(entries.size).toBe(importedSize);
  resources.set(chinese, "更新的中文");
  expect(await syncOffline()).toBe(1);
  expect(await (await offlineResponse(english))?.text()).toBe(
    "Updated English"
  );
});

it("requires a verified manifest for history-only bundles", async () => {
  const history = [readEntry];
  localStorage.setItem("howardism:reading-history", JSON.stringify(history));
  await expect(
    exportOffline({ extras: { history: [readEntry] } })
  ).rejects.toThrow("No signed offline manifest");
  await expect(
    importOffline(
      await packing({ history, manifests: [], objects: {}, version: 1 })
    )
  ).rejects.toThrow("Invalid reader bundle manifests");
  index = await sign(resources);
  await syncOffline();
  const blob = await exportOffline({ extras: { history: [readEntry] } });
  expect((await unpacking(blob)).manifests).toEqual([index]);
  expect(await importOffline(blob)).toEqual({ history, updated: 0 });
});

it("selects one article and its shared files from a 10,000-entry signed index", async () => {
  await manualOnly();
  for (let entry = resources.size; entry < 10_000; entry += 1) {
    resources.set(
      `/articles/${["sample", entry].join("-")}/index.html`,
      `fixture ${entry}`
    );
  }
  index = await sign(resources);
  const start = performance.now();
  await saveOfflineMany(["first"]);
  const saveMs = performance.now() - start;
  requests.length = 0;
  const syncStart = performance.now();
  expect(await syncOffline()).toBe(0);
  const syncMs = performance.now() - syncStart;
  expect(requests.map(({ pathname }) => pathname)).toEqual([
    "/offline/index.json",
  ]);
  expect(await listOffline()).toEqual([{ archived: false, slug: "first" }]);
  console.log(
    `10,000 files: save ${saveMs.toFixed(1)} ms, unchanged sync ${syncMs.toFixed(1)} ms`
  );
});

function decoded(blob: Blob): Promise<Record<string, unknown>> {
  return new Response(
    blob.stream().pipeThrough(new DecompressionStream("gzip"))
  ).json();
}

async function v2Bundle(extra: Record<string, unknown>) {
  const { manifests, objects } = await monthBundle();
  return new Response(
    new Blob([
      JSON.stringify({
        app: "howardism",
        createdAt: firstDate,
        manifests,
        objects,
        version: 2,
        ...extra,
      }),
    ])
      .stream()
      .pipeThrough(new CompressionStream("gzip"))
  ).blob();
}

function textBytes(list: readonly (readonly [string, string])[]) {
  return list.reduce(
    (total, [, text]) => total + encoder.encode(text).length,
    0
  );
}

it("round trips v2 reading state and omits what was not requested", async () => {
  index = await sign(resources);
  await saveOfflineMany(["first", "second"]);
  localStorage.setItem(
    "howardism:reading-history",
    JSON.stringify([readEntry])
  );
  localStorage.setItem("howardism:reading-saved", JSON.stringify([savedEntry]));
  localStorage.setItem("howardism:reading:first", JSON.stringify(position));

  const plain = await decoded(await exportOffline());
  expect(plain.version).toBe(2);
  expect(plain.app).toBe("howardism");
  expect(typeof plain.createdAt).toBe("string");
  for (const key of ["history", "saved", "progress"]) {
    expect(key in plain).toBe(false);
  }

  const full = await exportOffline({
    extras: {
      history: [readEntry],
      progress: { first: position },
      saved: [savedEntry],
    },
  });
  entries.clear();
  expect(await importOffline(full)).toEqual({
    history: [readEntry],
    keepAllEnabled: true,
    progress: { first: position },
    saved: [savedEntry],
    updated: 2,
  });
});

it("exports only the requested articles and estimates each hash once", async () => {
  index = await sign(resources);
  await saveOfflineMany(["first", "second"]);
  const subset = await exportOffline({ slugs: ["second"] });
  const bundle = await decoded(subset);
  const hashes = Object.keys(bundle.objects as Record<string, string>);
  expect(hashes).toHaveLength(selected("second").length);
  expect(hashes).not.toContain((await fileFor(english, "English")).sha256);
  entries.clear();
  expect(await importOffline(subset)).toEqual({
    keepAllEnabled: true,
    updated: 1,
  });
  expect(await listOffline()).toEqual([{ archived: false, slug: "second" }]);

  entries.clear();
  index = await sign(resources);
  await saveOfflineMany(["first", "second"]);
  expect(await estimateExport()).toBe(textBytes(files));
  expect(await estimateExport(["second"])).toBe(textBytes(selected("second")));
});

it("keeps the export selection when two articles share all their objects", async () => {
  resources = new Map([
    [english, "Same content"],
    [second, "Same content"],
    [script, "Shared script"],
  ]);
  index = await sign(resources);
  await saveOfflineMany(["first", "second"]);

  const subset = await exportOffline({ slugs: ["second"] });
  expect((await decoded(subset)).slugs).toEqual(["second"]);
  entries.clear();
  expect((await inspectOffline(subset)).articles.new).toEqual(["second"]);
  expect(await importOffline(subset)).toEqual({
    keepAllEnabled: true,
    updated: 1,
  });
  expect(await listOffline()).toEqual([{ archived: false, slug: "second" }]);
});

it("rejects a selection that names an article without complete objects", async () => {
  const bundle = await v2Bundle({ slugs: ["second"] });
  await expect(inspectOffline(bundle)).rejects.toThrow(
    "Invalid reader bundle article selection"
  );
  await expect(importOffline(bundle)).rejects.toThrow(
    "Invalid reader bundle article selection"
  );
  expect(entries.size).toBe(0);
});

it("previews and applies archive-status changes from manifest-only imports", async () => {
  index = await sign(resources);
  await saveOffline("first");
  const archived = await v2Bundle({
    manifests: [await sign([[second, "Second"]], laterDate)],
    objects: {},
    slugs: [],
  });
  expect(await inspectOffline(archived)).toMatchObject({
    archived: ["first"],
    articles: { new: [], skipped: [], updated: [] },
    restored: [],
  });
  expect(await listOffline()).toEqual([{ archived: false, slug: "first" }]);
  await importOffline(archived);
  expect(await listOffline()).toEqual([{ archived: true, slug: "first" }]);

  const restored = await v2Bundle({
    manifests: [await sign(resources, "2026-12-01T00:00:00.000Z")],
    objects: {},
  });
  expect(await inspectOffline(restored)).toMatchObject({
    archived: [],
    restored: ["first"],
  });
  expect(await listOffline()).toEqual([{ archived: true, slug: "first" }]);
  await importOffline(restored);
  expect(await listOffline()).toEqual([{ archived: false, slug: "first" }]);
});

it("inspects a bundle without writing and reports what an import would do", async () => {
  const bundle = await v2Bundle({
    history: [readEntry],
    progress: { first: position },
    saved: [savedEntry],
  });
  const summary = await inspectOffline(bundle);
  expect(summary).toMatchObject({
    articles: { new: ["first"], skipped: [], updated: [] },
    history: 1,
    progress: 1,
    saved: 1,
    scopes: ["month:2026-10"],
    willEnableKeepAll: true,
  });
  expect(summary.bytes).toBe(bundle.size);
  expect(entries.size).toBe(0);
  expect(await listOffline()).toEqual([]);

  await importOffline(bundle);
  const again = await inspectOffline(bundle);
  expect(again.articles).toEqual({ new: [], skipped: ["first"], updated: [] });
  expect(again.willEnableKeepAll).toBe(false);
});

it("imports the articles without enabling keep-all when the preview did not authorize it", async () => {
  const bundle = await v2Bundle({});
  expect(await importOffline(bundle, { allowKeepAll: false })).toEqual({
    updated: 1,
  });
  expect(await listOffline()).toEqual([{ archived: false, slug: "first" }]);
  expect(await getOfflinePolicy()).toEqual({ keepAll: false });
});

it("rejects a tampered object when inspecting and leaves the cache untouched", async () => {
  const original = await monthBundle();
  const hash = (await fileFor(english, "English")).sha256;
  await expect(
    inspectOffline(
      await packing({
        ...original,
        objects: { ...original.objects, [hash]: "dGFtcGVyIQ==" },
      })
    )
  ).rejects.toThrow("Invalid offline object");
  expect(entries.size).toBe(0);
});

it("still imports a v1 bundle and rejects invalid v2 fields", async () => {
  expect(await importOffline(await packing(await monthBundle()))).toEqual({
    history: [readEntry],
    keepAllEnabled: true,
    updated: 1,
  });
  await expect(importOffline(await v2Bundle({ extra: true }))).rejects.toThrow(
    "Unknown reader bundle field"
  );
  await expect(
    importOffline(
      await v2Bundle({ history: [{ ...readEntry, lastReadAt: 0 }] })
    )
  ).rejects.toThrow("Invalid reader bundle history");
  await expect(
    inspectOffline(
      await v2Bundle({ saved: [{ slug: "Bad Slug", savedAt: 1 }] })
    )
  ).rejects.toThrow("Invalid reader bundle saved list");
});

function storedState(): Record<string, unknown> {
  return JSON.parse(new TextDecoder().decode(entries.get(statePath)?.body));
}

function replaceState(state: Record<string, unknown>) {
  entries.set(statePath, {
    body: encoder.encode(JSON.stringify(state)).buffer as ArrayBuffer,
    headers: new Headers({ ETag: crypto.randomUUID() }),
  });
}

async function publishThird() {
  resources.set(third, "Third");
  index = await sign(resources, laterDate);
}

it("keeps every issue after the first save and reports the switch once", async () => {
  index = await sign(resources);
  expect(await getOfflinePolicy()).toEqual({ keepAll: false });
  expect(await saveOffline("first")).toEqual({ keepAllEnabled: true });
  expect(await getOfflinePolicy()).toEqual({ keepAll: true });
  expect(await saveOffline("second")).toEqual({});
  expect(storedState().policy).toEqual({
    excluded: [],
    explicit: false,
    keepAll: true,
  });
});

it("keeps the setting off when the save fails", async () => {
  index = await sign(resources);
  await expect(saveOffline("missing")).rejects.toThrow("unavailable");
  resources.set(english, "Bad network");
  await expect(saveOffline("first")).rejects.toThrow("Invalid offline file");
  failMetadata = true;
  resources.set(english, "English");
  await expect(saveOffline("first")).rejects.toThrow("Metadata write failed");
  expect(await getOfflinePolicy()).toEqual({ keepAll: false });
});

it("keeps the setting on an explicit choice and leaves saved articles alone", async () => {
  index = await sign(resources);
  await saveOffline("first");
  await setKeepAll(false);
  expect(await getOfflinePolicy()).toEqual({ keepAll: false });
  expect(await listOffline()).toEqual([{ archived: false, slug: "first" }]);
  expect(await saveOffline("second")).toEqual({});
  expect(await getOfflinePolicy()).toEqual({ keepAll: false });
  await setKeepAll(true);
  expect(await getOfflinePolicy()).toEqual({ keepAll: true });
});

it("turns keep-all on after the first import that commits", async () => {
  const bundle = await packing(await monthBundle());
  expect(await importOffline(bundle)).toMatchObject({ keepAllEnabled: true });
  expect(await getOfflinePolicy()).toEqual({ keepAll: true });
  expect(await importOffline(bundle)).toEqual({
    history: [readEntry],
    updated: 0,
  });
  await setKeepAll(false);
  const newer = await packing(await monthBundle(laterDate));
  expect(await importOffline(newer)).toEqual({
    history: [readEntry],
    updated: 0,
  });
  expect(await getOfflinePolicy()).toEqual({ keepAll: false });
});

it("loads state saved without a policy as off", async () => {
  index = await sign(resources);
  await saveOffline("first");
  const { policy: _policy, ...legacy } = storedState();
  replaceState(legacy);
  expect(await getOfflinePolicy()).toEqual({ keepAll: false });
  expect(await listOffline()).toEqual([{ archived: false, slug: "first" }]);
  replaceState({ ...legacy, policy: { keepAll: "yes", excluded: [1, "a"] } });
  expect(await getOfflinePolicy()).toEqual({ keepAll: false });
  expect(await saveOffline("second")).toEqual({ keepAllEnabled: true });
});

it("pulls new site articles on sync and keeps archived ones", async () => {
  index = await sign(resources);
  await saveOfflineMany(["first", "second"]);
  resources.delete(english);
  resources.delete(chinese);
  resources.delete(flight);
  resources.delete(image);
  await publishThird();
  requests.length = 0;
  expect(await syncOffline()).toBe(1);
  expect(requests.map(({ pathname }) => pathname)).toContain(third);
  expect(await listOffline()).toEqual([
    { archived: true, slug: "first" },
    { archived: false, slug: "second" },
    { archived: false, slug: "third" },
  ]);
  expect(await (await offlineResponse(third))?.text()).toBe("Third");
  expect(await (await offlineResponse(english))?.text()).toBe("English");
});

it("skips new articles while Data Saver is on and resumes without it", async () => {
  index = await sign(resources);
  await saveOffline("first");
  await publishThird();
  Object.assign(navigator, { connection: { saveData: true } });
  requests.length = 0;
  expect(await syncOfflineWithReport()).toEqual({ paused: true, updated: 0 });
  expect(requests.map(({ pathname }) => pathname)).toEqual([
    "/offline/index.json",
  ]);
  expect(await listOffline()).toEqual([{ archived: false, slug: "first" }]);
  Object.assign(navigator, { connection: { saveData: false } });
  expect(await syncOfflineWithReport()).toEqual({ paused: false, updated: 2 });
  expect(await listOffline()).toEqual([
    { archived: false, slug: "first" },
    { archived: false, slug: "second" },
    { archived: false, slug: "third" },
  ]);
});

function addCatalogArticles() {
  for (let number = 0; number < 32; number += 1) {
    resources.set(`/articles/extra-${number}/index.html`, `Extra ${number}`);
  }
}

it("preserves saved updates and completed batches when a new download fails", async () => {
  index = await sign(resources);
  await saveOfflineMany(["first", "second"]);
  resources.set(english, "Updated English");
  addCatalogArticles();
  index = await sign(resources, laterDate);
  const broken = "/articles/extra-31/index.html";
  resources.delete(broken);

  await expect(syncOffline()).rejects.toThrow("Offline file request failed");
  expect(await (await offlineResponse(english))?.text()).toBe(
    "Updated English"
  );
  expect(await offlineResponse("/articles/extra-0/index.html")).toBeDefined();
  expect(await offlineResponse(broken)).toBeUndefined();

  resources.set(broken, "Extra 31");
  expect(await syncOffline()).toBeGreaterThan(0);
  expect(await (await offlineResponse(broken))?.text()).toBe("Extra 31");
});

it("stops requesting new articles after keep-all is disabled during a batch", async () => {
  index = await sign(resources);
  await saveOfflineMany(["first", "second"]);
  addCatalogArticles();
  index = await sign(resources, laterDate);
  const fetchArticle = network.getMockImplementation();
  let disable: Promise<void> | undefined;
  network.mockImplementation(
    Object.assign(
      (input: URL | RequestInfo, init?: RequestInit) => {
        if (String(input).includes("/articles/extra-")) {
          disable ??= setKeepAll(false);
        }
        if (!fetchArticle) {
          throw new Error("Missing fetch stub");
        }
        return fetchArticle(input, init);
      },
      { preconnect: globalThis.fetch.preconnect }
    )
  );

  const { updated } = await syncOfflineWithReport();
  await disable;
  expect(await getOfflinePolicy()).toEqual({ keepAll: false });
  expect(updated).toBeGreaterThan(0);
  expect(updated).toBeLessThan(32);
  expect(requests.map(({ pathname }) => pathname)).not.toContain(
    "/articles/extra-31/index.html"
  );
});

it("removes articles, prunes their objects and keeps them off on sync", async () => {
  index = await sign(resources);
  await saveOfflineMany(["first", "second"]);
  const stored = entries.size;
  await removeOffline(["second"]);
  expect(await listOffline()).toEqual([{ archived: false, slug: "first" }]);
  expect(await offlineResponse(second)).toBeUndefined();
  expect(await offlineResponse(otherImage)).toBeUndefined();
  expect(await (await offlineResponse(english))?.text()).toBe("English");
  expect(entries.size).toBeLessThan(stored);
  expect(storedState().policy).toMatchObject({ excluded: ["second"] });

  requests.length = 0;
  expect(await syncOffline()).toBe(0);
  expect(requests.map(({ pathname }) => pathname)).toEqual([
    "/offline/index.json",
  ]);
  expect(await listOffline()).toEqual([{ archived: false, slug: "first" }]);

  await saveOffline("second");
  expect(storedState().policy).toMatchObject({ excluded: [] });
  expect(await listOffline()).toHaveLength(2);
});

it("does not exclude removed articles while keep-all is off", async () => {
  index = await sign(resources);
  await saveOfflineMany(["first", "second"]);
  await setKeepAll(false);
  await removeOffline(["second"]);
  expect(await listOffline()).toEqual([{ archived: false, slug: "first" }]);

  // Removal was not remembered: turning keep-all back on brings it back.
  await setKeepAll(true);
  await syncOffline();
  expect(await listOffline()).toContainEqual({
    archived: false,
    slug: "second",
  });
});

it("reports download progress in bytes ending at the total", async () => {
  index = await sign(resources);
  const progress: { done: number; total: number }[] = [];
  await saveOfflineMany(["first"], {
    onProgress: (next) => progress.push(next),
  });
  const total = selected("first").reduce(
    (sum, [, text]) => sum + encoder.encode(text).length,
    0
  );
  expect(progress.at(-1)).toEqual({ done: total, total });
  expect(progress.length).toBeGreaterThan(0);
});
