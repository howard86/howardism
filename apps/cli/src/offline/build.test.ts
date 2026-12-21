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
          entry(3, "2026-02-15", [], ["older"]),
          entry(4, "2026-03-01", ["second", "local"], ["first", "archived"]),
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
    await rm(join(pagesDir, "articles/second/index.txt"));
    await rm(join(pagesDir, "zh-TW/articles/first/index.txt"));
    await rm(join(pagesDir, "articles/older/__next._full.txt"));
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

test("build command signs full and latest issue bundles for public routes", async () => {
  await fixture(async (root, pagesDir) => {
    const articles = join(root, "apps/blog/src/content/articles");
    await mkdir(articles, { recursive: true });
    await writeFile(
      join(articles, "first.mdx"),
      "---\nvisibility: public\n---\nFirst article"
    );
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
      "howardism-4-markdown.zip",
      "howardism-full.howardism",
      "index.json",
      "issue-4.howardism",
    ]);
    const { bundle, manifest } = await readBundle(
      join(output, "howardism-full.howardism"),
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
    expect(paths).toContain("/zh-TW/articles/first/__next._full.txt");
    expect(paths).toContain("/articles/second/__next._full.txt");
    expect(paths).toContain("/articles/older/index.html");
    expect(paths).toContain("/articles/older/index.txt");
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

    const issue = await readBundle(join(output, "issue-4.howardism"), keys);
    const issuePaths = issue.manifest.files.map(({ path }) => path);
    expect(issue.manifest.scope).toBe("issue:4");
    expect(
      new Set(issue.manifest.files.flatMap(({ slug }) => (slug ? [slug] : [])))
    ).toEqual(new Set(["first", "second"]));
    expect(issuePaths).toContain("/_next/static/media/reader.woff2");
    expect(issuePaths).not.toContain("/_next/static/media/older.webp");
    expect(issuePaths).toContain("/assets/translated.svg");
    expect(issuePaths).toContain("/assets/second.png");
  });
});

test("reuses bundle artifacts and signs an index for the current deployment", async () => {
  await fixture(async (_root, pagesDir, historyPath) => {
    const { env, keys } = credentials();
    const outputDir = join(pagesDir, "offline");
    const options = { env, historyPath, outputDir, pagesDir };
    const markerPath = join(pagesDir, ".well-known/howardism-content.json");
    const bundles = await buildOffline(options);
    const previousIndex = await Bun.file(join(outputDir, "index.json")).json();
    const previousBundles = await Promise.all(
      bundles.map((name) => readFile(join(outputDir, name)))
    );
    const marker = await Bun.file(markerPath).json();
    const deployCommit = "d".repeat(40);
    await writeFile(
      markerPath,
      JSON.stringify({ ...marker, applicationCommit: deployCommit })
    );
    await rm(historyPath);

    expect(await buildOffline({ ...options, indexOnly: true })).toEqual([]);
    expect(
      await Promise.all(bundles.map((name) => readFile(join(outputDir, name))))
    ).toEqual(previousBundles);
    const newIndex = await Bun.file(join(outputDir, "index.json")).json();
    expect(newIndex.signature).not.toBe(previousIndex.signature);
    expect(await verifyManifest(newIndex, keys)).toMatchObject({
      appBuild: deployCommit,
      release,
      scope: "site",
    });
    const indexOnlyDir = join(pagesDir, "new-output", "offline");
    expect(
      await buildOffline({
        ...options,
        outputDir: indexOnlyDir,
        indexOnly: true,
      })
    ).toEqual([]);
    expect(await readdir(indexOnlyDir)).toEqual(["index.json"]);
  });
});

test("signs a map's canonical page and payload with its issue and redirect", async () => {
  await fixture(async (_root, pagesDir, historyPath) => {
    const { env, keys } = credentials();
    const slug = "moc-agent-systems";
    const mapRoute = "/articles/domain/agent-systems";
    const redirect = `/articles/${slug}`;
    const manifestPath = join(pagesDir, "shelf/manifest.json");
    const shelf = await Bun.file(manifestPath).json();
    const history = await Bun.file(historyPath).json();
    history.releases.at(-1).new.push(slug);
    await Promise.all([
      Bun.write(
        manifestPath,
        JSON.stringify([...shelf, { slug, archived: false, href: redirect }])
      ),
      Bun.write(historyPath, JSON.stringify(history)),
      Bun.write(
        join(pagesDir, redirect, "index.html"),
        `<meta http-equiv="refresh" content="0; url=${mapRoute}/">`
      ),
      Bun.write(
        join(pagesDir, redirect, "index.txt"),
        "Standalone route payload"
      ),
      Bun.write(
        join(pagesDir, mapRoute, "index.html"),
        `<div data-edition-article="${slug}"><img src="/assets/unused.png"></div>`
      ),
      Bun.write(
        join(pagesDir, mapRoute, "index.txt"),
        "Canonical route payload"
      ),
    ]);

    await buildOffline({ env, pagesDir, historyPath });
    const { manifest } = await readBundle(
      join(pagesDir, "offline/issue-4.howardism"),
      keys
    );
    expect(
      manifest.files
        .filter((file) => file.slug === slug)
        .map((file) => file.path)
    ).toEqual([
      `${mapRoute}/index.html`,
      `${mapRoute}/index.txt`,
      `${redirect}/index.html`,
      `${redirect}/index.txt`,
    ]);
    expect(
      manifest.files.find((file) => file.path === "/assets/unused.png")?.slugs
    ).toEqual([slug]);
  });
});

test("omits retired articles and their route payloads from signed bundles", async () => {
  await fixture(async (_root, pagesDir, historyPath) => {
    const { env, keys } = credentials();
    const slug = "wiki-changelog";
    const href = `/articles/${slug}`;
    const manifestPath = join(pagesDir, "shelf/manifest.json");
    const shelf = await Bun.file(manifestPath).json();
    const history = await Bun.file(historyPath).json();
    history.releases.at(-1).new.push(slug);
    await Promise.all([
      Bun.write(
        manifestPath,
        JSON.stringify([...shelf, { slug, archived: false, href }])
      ),
      Bun.write(historyPath, JSON.stringify(history)),
      ...[href, `/zh-TW${href}`].flatMap((route) => [
        Bun.write(
          join(pagesDir, route, "index.html"),
          '<meta http-equiv="refresh" content="0; url=/articles/">'
        ),
        Bun.write(join(pagesDir, route, "index.txt"), "Old article payload"),
      ]),
    ]);

    const bundles = await buildOffline({ env, pagesDir, historyPath });
    expect(bundles).toContain("issue-4.howardism");
    for (const bundle of bundles) {
      const { manifest } = await readBundle(
        join(pagesDir, "offline", bundle),
        keys
      );
      expect(manifest.files.some((file) => file.slug === slug)).toBe(false);
    }
    const issue = await readBundle(
      join(pagesDir, "offline/issue-4.howardism"),
      keys
    );
    expect(issue.manifest.files.some((file) => file.slug === "second")).toBe(
      true
    );
  });
});

test("an empty history removes stale local archives and still prepares a Pages index", async () => {
  await fixture(async (root, pagesDir, historyPath) => {
    const { env, keys } = credentials();
    const options = {
      cwd: root,
      env: {
        ...env,
        GITHUB_REPOSITORY: "owner/blog",
        GITHUB_OUTPUT: join(root, "outputs"),
      },
    };
    const output = join(pagesDir, "offline");
    await mkdir(output);
    await writeFile(join(output, "howardism-4-markdown.zip"), "stale");
    await writeFile(join(output, "other.zip"), "keep");
    await writeFile(historyPath, JSON.stringify(EMPTY_RELEASE_HISTORY));

    const local = Bun.spawnSync(
      [process.execPath, resolve(import.meta.dir, "build.ts")],
      options
    );
    expect(local.stderr.toString()).toBe("");
    expect(local.exitCode).toBe(0);
    expect((await readdir(output)).sort()).toEqual([
      "howardism-full.howardism",
      "index.json",
      "other.zip",
    ]);

    await rm(output, { recursive: true });
    const pages = Bun.spawnSync(
      [process.execPath, resolve(import.meta.dir, "releases.ts")],
      options
    );
    expect(pages.stderr.toString()).toBe("");
    expect(pages.exitCode).toBe(0);
    expect(await readdir(output)).toEqual(["index.json"]);
    expect(await Bun.file(options.env.GITHUB_OUTPUT).exists()).toBe(false);
    expect(
      await verifyManifest(
        await Bun.file(join(output, "index.json")).json(),
        keys
      )
    ).toMatchObject({ scope: "site" });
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
    await writeFile(historyPath, JSON.stringify(EMPTY_RELEASE_HISTORY));
    expect(await buildOffline(sampleOptions)).toEqual([
      "howardism-full.howardism",
    ]);
    const index = await Bun.file(join(pagesDir, "offline/index.json")).json();
    expect(await verifyManifest(index, keys)).toMatchObject({
      appBuild,
      release,
      scope: "site",
    });
  });
});
