import { expect, test } from "bun:test";
import { generateKeyPairSync } from "node:crypto";
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { gunzipSync } from "node:zlib";
import type { ReleaseEntry } from "@howardism/article-contract/manifests/release-history";
import { EMPTY_RELEASE_HISTORY } from "@howardism/article-contract/manifests/release-history";
import type { ReaderBundle } from "@howardism/article-contract/offline";
import { sha256, verifyManifest } from "@howardism/article-contract/offline";
import { buildOffline } from "./build";

const appBuild = "a".repeat(40);
const release = "b".repeat(64);
const EXCLUDED_PATH = /archived|local|unused|\.mdx|zh-TW\/articles\/second/u;
const KEY_MISMATCH = /OFFLINE_PUBLIC_KEYS.*Invalid offline manifest signature/u;
const INVALID_PROFILE = /"profile"/u;
const SAMPLE_FORBIDDEN =
  /OFFLINE_TEST_SAMPLE is forbidden in VERCEL_ENV=production/u;
const INVALID_RELEASE_DIGEST = /releaseSha256/u;

function credentials() {
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  const keys = {
    fixture: publicKey
      .export({ format: "der", type: "spki" })
      .toString("base64"),
  };
  const env = {
    OFFLINE_KID: "fixture",
    OFFLINE_PRIVATE_KEY: privateKey
      .export({ format: "der", type: "pkcs8" })
      .toString("base64"),
    OFFLINE_PUBLIC_KEYS: JSON.stringify(keys),
  };
  return { env, keys };
}

const entry = (
  no: number,
  date: string,
  added: string[],
  revised: string[]
): ReleaseEntry => ({
  date,
  new: added,
  no,
  resolved: [],
  revised,
  sourcesGained: {},
});

async function fixture(
  run: (root: string, pagesDir: string, historyPath: string) => Promise<void>
) {
  const root = await mkdtemp(join(tmpdir(), "offline-build-test-"));
  const pagesDir = join(root, "apps/blog/out");
  const historyPath = join(root, "apps/blog/src/data/release-history.json");
  const put = async (path: string, value: string) => {
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, value);
  };
  try {
    await put(
      join(pagesDir, ".well-known/howardism-content.json"),
      JSON.stringify({
        schemaVersion: 1,
        profile: "full",
        applicationCommit: appBuild,
        releaseSha256: release,
        materializedTreeSha256: "c".repeat(64),
      })
    );
    await put(
      join(pagesDir, "shelf/manifest.json"),
      JSON.stringify(
        ["first", "second", "older", "archived"].map((slug) => ({
          slug,
          archived: slug === "archived",
          href: `/articles/${slug}`,
        }))
      )
    );
    await put(
      historyPath,
      JSON.stringify({
        ...EMPTY_RELEASE_HISTORY,
        releases: [
          entry(1, "2026-01-01", ["first", "local", "archived"], []),
          entry(2, "2026-02-02", ["second"], ["first"]),
          entry(3, "2026-02-15", [], ["first", "second"]),
          entry(4, "2026-03-01", [], ["archived", "local"]),
        ],
      })
    );
    const routes = {
      "articles/first":
        '<img srcset="/_next/static/media/shared.webp 1x, /_next/static/media/first.webp 2x">',
      "articles/second":
        '<img src="/_next/static/media/shared.webp"><div style="background:url(/assets/second.png)"></div>',
      "articles/older": '<img src="/_next/static/media/older.webp">',
      "articles/archived": '<img src="/_next/static/media/archived.webp">',
      "articles/local": '<img src="/_next/static/media/local.webp">',
      "zh-TW/articles/first": '<img src="/assets/translated.svg?size=2">',
      "zh-TW/articles/archived": "ARCHIVED TRANSLATION",
    };
    for (const [route, html] of Object.entries(routes)) {
      await put(join(pagesDir, route, "index.html"), html);
      await put(join(pagesDir, route, "index.txt"), `RSC ${route}`);
      await put(join(pagesDir, route, "__next._full.txt"), `RSC ${route}`);
      await put(join(pagesDir, route, "raw.mdx"), "RAW ARTICLE SOURCE");
    }
    await put(
      join(pagesDir, "zh-TW/articles/second/index.html"),
      "REDIRECT STUB"
    );
    for (const slug of [
      "shared",
      "first",
      "older",
      "archived",
      "local",
      "unused",
    ]) {
      await put(join(pagesDir, `_next/static/media/${slug}.webp`), slug);
    }
    await put(join(pagesDir, "_next/static/chunks/app.js"), "shared JS");
    await put(join(pagesDir, "_next/static/media/reader.woff2"), "shared font");
    await put(join(pagesDir, "assets/translated.svg"), "localized icon");
    await put(join(pagesDir, "assets/second.png"), "second article background");
    await put(join(pagesDir, "assets/unused.png"), "unused asset");
    await put(join(pagesDir, "assets/raw.mdx"), "RAW ASSET SOURCE");
    await run(root, pagesDir, historyPath);
  } finally {
    await rm(root, { force: true, recursive: true });
  }
}

async function readBundle(path: string, keys: Record<string, string>) {
  const bundle = JSON.parse(
    gunzipSync(await readFile(path)).toString("utf8")
  ) as ReaderBundle;
  expect(bundle.version).toBe(1);
  expect(bundle.history).toEqual([]);
  expect(bundle.manifests).toHaveLength(1);
  const manifest = await verifyManifest(bundle.manifests[0], keys);
  expect(new Set(Object.keys(bundle.objects))).toEqual(
    new Set(manifest.files.map((file) => file.sha256))
  );
  for (const file of manifest.files) {
    const bytes = Buffer.from(bundle.objects[file.sha256], "base64");
    expect(bytes.length).toBe(file.bytes);
    expect(await sha256(bytes)).toBe(file.sha256);
  }
  return { bundle, manifest };
}

test("build command signs site and month bundles with only published routes and relevant images", async () => {
  await fixture(async (root, pagesDir) => {
    const { env, keys } = credentials();
    const result = Bun.spawnSync(
      [process.execPath, resolve(import.meta.dir, "build.ts")],
      {
        cwd: root,
        env: {
          ...process.env,
          ...env,
          VERCEL_ENV: "production",
          OFFLINE_TEST_SAMPLE: "0",
        },
      }
    );
    expect(result.stderr.toString()).toBe("");
    expect(result.exitCode).toBe(0);
    const output = join(pagesDir, "offline");
    expect((await readdir(output)).sort()).toEqual([
      "2026-01.howardism",
      "2026-02.howardism",
      "index.json",
      "site.howardism",
    ]);
    const { bundle, manifest } = await readBundle(
      join(output, "site.howardism"),
      keys
    );
    expect(await Bun.file(join(output, "index.json")).json()).toEqual(
      bundle.manifests[0]
    );
    expect(manifest).toMatchObject({ appBuild, release, scope: "site" });
    const paths = manifest.files.map(({ path }) => path);
    expect(paths.filter((path) => path.startsWith("/articles/first/"))).toEqual(
      [
        "/articles/first/__next._full.txt",
        "/articles/first/index.html",
        "/articles/first/index.txt",
      ]
    );
    expect(paths).toContain("/zh-TW/articles/first/index.html");
    expect(paths).toContain("/articles/older/index.html");
    expect(paths.join()).not.toMatch(EXCLUDED_PATH);
    expect(
      manifest.files.find(({ path }) => path.endsWith("/shared.webp"))
    ).toMatchObject({
      slug: null,
      locale: null,
      slugs: ["first", "second"],
    });
    expect(
      manifest.files.find(({ path }) => path === "/assets/translated.svg")
    ).toMatchObject({
      slug: null,
      locale: null,
      slugs: ["first"],
    });
    expect(Object.keys(bundle.objects).length).toBeLessThan(paths.length);

    for (const month of ["2026-01", "2026-02"]) {
      const signed = await readBundle(join(output, `${month}.howardism`), keys);
      const monthPaths = signed.manifest.files.map(({ path }) => path);
      expect(signed.manifest.scope).toBe(`month:${month}`);
      expect(
        new Set(
          signed.manifest.files.flatMap(({ slug }) => (slug ? [slug] : []))
        )
      ).toEqual(new Set(month === "2026-01" ? ["first"] : ["first", "second"]));
      expect(monthPaths).toContain("/_next/static/media/reader.woff2");
      expect(monthPaths).not.toContain("/_next/static/media/older.webp");
      expect(monthPaths).toContain("/assets/translated.svg");
      expect(monthPaths.includes("/assets/second.png")).toBe(
        month === "2026-02"
      );
    }
  });
});

test("rejects mismatched signing keys before publishing artifacts", async () => {
  await fixture(async (_root, pagesDir, historyPath) => {
    const { env } = credentials();
    const other = credentials();
    await expect(
      buildOffline({
        pagesDir,
        historyPath,
        env: { ...env, OFFLINE_PUBLIC_KEYS: other.env.OFFLINE_PUBLIC_KEYS },
      })
    ).rejects.toThrow(KEY_MISMATCH);
    expect(await Bun.file(join(pagesDir, "offline/index.json")).exists()).toBe(
      false
    );
  });
});

test("requires explicit sample opt-in, validates its marker, and blocks production", async () => {
  await fixture(async (_root, pagesDir, historyPath) => {
    const { env, keys } = credentials();
    const markerPath = join(pagesDir, ".well-known/howardism-content.json");
    const marker = {
      ...(await Bun.file(markerPath).json()),
      profile: "sample",
    };
    const options = { pagesDir, historyPath, env };
    const sampleOptions = {
      ...options,
      env: { ...env, OFFLINE_TEST_SAMPLE: "1" },
    };
    await writeFile(markerPath, JSON.stringify(marker));

    await expect(buildOffline(options)).rejects.toThrow(INVALID_PROFILE);
    await expect(
      buildOffline({
        ...sampleOptions,
        env: { ...sampleOptions.env, VERCEL_ENV: "production" },
      })
    ).rejects.toThrow(SAMPLE_FORBIDDEN);
    await expect(
      buildOffline({
        ...options,
        allowSample: true,
        env: { ...env, VERCEL_ENV: "production" },
      })
    ).rejects.toThrow(SAMPLE_FORBIDDEN);
    await writeFile(
      markerPath,
      JSON.stringify({ ...marker, releaseSha256: "" })
    );
    await expect(buildOffline(sampleOptions)).rejects.toThrow(
      INVALID_RELEASE_DIGEST
    );
    expect(await Bun.file(join(pagesDir, "offline/index.json")).exists()).toBe(
      false
    );

    await writeFile(markerPath, JSON.stringify(marker));
    expect(await buildOffline(sampleOptions)).toContain("site.howardism");
    const index = await Bun.file(join(pagesDir, "offline/index.json")).json();
    expect(await verifyManifest(index, keys)).toMatchObject({
      appBuild,
      release,
      scope: "site",
    });
  });
});
