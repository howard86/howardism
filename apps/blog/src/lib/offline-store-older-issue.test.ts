import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  expect,
  it,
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
  importOffline,
  listOffline,
  offlineResponse,
  removeOffline,
} from "./offline-store";

const kid = "older-issue-test";
const english = "/articles/first/index.html";
const second = "/articles/second/index.html";
const encoder = new TextEncoder();
const issueDate = "2026-10-01T00:00:00.000Z";
const siteDate = "2026-11-01T00:00:00.000Z";

let privateKey: CryptoKey;
let publicKeyBase64: string;
let entries: Map<string, { body: ArrayBuffer; headers: Headers }>;
let previousGlobals: Map<string, PropertyDescriptor | undefined>;

beforeAll(async () => {
  const keys = await crypto.subtle.generateKey("Ed25519", true, [
    "sign",
    "verify",
  ]);
  ({ privateKey } = keys);
  const exported = await crypto.subtle.exportKey("spki", keys.publicKey);
  publicKeyBase64 = new Uint8Array(exported).toBase64();
});

afterAll(() => {
  delete offlineKeys[kid];
});

beforeEach(() => {
  offlineKeys[kid] = publicKeyBase64;
  entries = new Map();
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
      entries.set(path, {
        body: await response.arrayBuffer(),
        headers: response.headers,
      });
    },
  };
  const pending = new Map<string, Promise<unknown>>();
  const props = {
    caches: { open: () => Promise.resolve(cache) },
    location: { origin: "https://reader.example" },
    navigator: {
      onLine: false,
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
});

afterEach(() => {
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
  return {
    bytes: bytes.length,
    locale: "en",
    path,
    sha256: await sha256(bytes),
    slug: path.split("/articles/")[1]?.split("/")[0] ?? null,
  };
}

async function sign(
  paths: readonly (readonly [string, string])[],
  createdAt: string,
  scope: OfflineManifest["scope"]
): Promise<SignedManifest> {
  const manifest: OfflineManifest = {
    appBuild: "test",
    createdAt,
    files: await Promise.all(
      paths.map(([path, content]) => fileFor(path, content))
    ),
    kid,
    release: "test-release",
    schemaVersion: 1,
    scope,
  };
  const text = JSON.stringify(manifest);
  const signature = await crypto.subtle.sign(
    "Ed25519",
    privateKey,
    encoder.encode(text)
  );
  return { manifest: text, signature: new Uint8Array(signature).toBase64() };
}

function packing(bundle: ReaderBundle): Promise<Blob> {
  const json = new Blob([JSON.stringify(bundle)]);
  return new Response(
    json.stream().pipeThrough(new CompressionStream("gzip"))
  ).blob();
}

async function issueBundle(
  paths: readonly (readonly [string, string])[]
): Promise<Blob> {
  const objects: Record<string, string> = {};
  for (const [path, text] of paths) {
    objects[(await fileFor(path, text)).sha256] = encoder
      .encode(text)
      .toBase64();
  }
  return packing({
    history: [],
    manifests: [await sign(paths, issueDate, "issue:4")],
    objects,
    version: 1,
  });
}

it("imports an older issue article that a newer site manifest no longer lists and marks it archived", async () => {
  const site = await sign([[second, "Second"]], siteDate, "site");
  await importOffline(
    await packing({ history: [], manifests: [site], objects: {}, version: 1 })
  );

  const result = await importOffline(await issueBundle([[english, "English"]]));

  expect(result.updated).toBe(1);
  expect(await listOffline()).toEqual([
    { archived: true, issue: 4, slug: "first" },
  ]);
  expect(await (await offlineResponse(english))?.text()).toBe("English");
  await removeOffline(["first"]);
  expect(await listOffline()).toEqual([]);
  expect(await offlineResponse(english)).toBeUndefined();
});

it("keeps a newer saved copy when an older issue bundle carries the same article", async () => {
  const newer = await sign([[english, "Newer English"]], siteDate, "site");
  await importOffline(
    await packing({
      history: [],
      manifests: [newer],
      objects: {
        [(await fileFor(english, "Newer English")).sha256]: encoder
          .encode("Newer English")
          .toBase64(),
      },
      version: 1,
    })
  );

  const result = await importOffline(
    await issueBundle([[english, "Older English"]])
  );

  expect(result.updated).toBe(0);
  expect(await (await offlineResponse(english))?.text()).toBe("Newer English");
  expect(await listOffline()).toEqual([{ archived: false, slug: "first" }]);
});
