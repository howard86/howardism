import { createWriteStream } from "node:fs";
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { createGzip } from "node:zlib";
import { DOMAIN_PAGE_BY_MOC } from "@howardism/article-contract";
import { ContentBuildMarkerSchema } from "@howardism/article-contract/manifests/content-release";
import {
  parseReleaseHistory,
  RELEASE_HISTORY_MANIFEST,
} from "@howardism/article-contract/manifests/release-history";
import type {
  OfflineFile,
  OfflineManifest,
  ReaderBundle,
  SignedManifest,
} from "@howardism/article-contract/offline";
import { sha256, verifyManifest } from "@howardism/article-contract/offline";
import { z } from "zod";
import { pagesArticleRoute } from "../../../blog/src/config/article-redirects";
import { runWithConcurrency } from "../concurrency";
import { renderedEditionArticlePath } from "../pages-export/verify-edition";

const SLUG = /^[a-z0-9][a-z0-9-]*$/u;
const ROUTE_PAYLOAD = /^__next\..+\.txt$/u;
const ASSET_REFERENCE =
  /\/(?:_next\/static\/media|assets)\/[^\s"'<>\\?#,&)]+/gu;
const IMAGE = /\.(?:apng|avif|bmp|gif|ico|jpe?g|jxl|png|svg|tiff?|webp)$/iu;
const RAW_MDX = /\.mdx$/iu;
const GENERATED_BUNDLE =
  /^(?:site|howardism-full|issue-[1-9]\d*|\d{4}-(?:0[1-9]|1[0-2]))\.howardism$/u;
const FULL_BUNDLE = "howardism-full.howardism";
const GENERATED_MARKDOWN = /^howardism-[1-9]\d*-markdown\.zip$/u;
const LOCALES = ["en", "zh-TW"] as const;
const IO_CONCURRENCY = 8;

const shelfSchema = z.array(
  z.object({
    archived: z.boolean(),
    href: z.string(),
    slug: z.string().regex(SLUG),
  })
);
const publicKeysSchema = z.record(z.string(), z.base64());
const testBuildMarkerSchema = ContentBuildMarkerSchema.extend({
  profile: z.enum(["full", "sample"]),
});

interface BuildOptions {
  allowSample?: boolean;
  env?: NodeJS.ProcessEnv;
  historyPath?: string;
  indexOnly?: boolean;
  outputDir?: string;
  pagesDir?: string;
}

async function signingKeys(env: NodeJS.ProcessEnv) {
  const { OFFLINE_KID, OFFLINE_PRIVATE_KEY, OFFLINE_PUBLIC_KEYS } = env;
  if (!(OFFLINE_KID?.trim() && OFFLINE_PRIVATE_KEY && OFFLINE_PUBLIC_KEYS)) {
    throw new Error(
      "OFFLINE_KID, OFFLINE_PRIVATE_KEY and OFFLINE_PUBLIC_KEYS are required"
    );
  }
  const keys = publicKeysSchema.parse(JSON.parse(OFFLINE_PUBLIC_KEYS));
  if (!Object.hasOwn(keys, OFFLINE_KID)) {
    throw new Error(
      `Unknown offline signing key in OFFLINE_PUBLIC_KEYS: ${OFFLINE_KID}`
    );
  }
  let privateKey: CryptoKey;
  try {
    const encoded = z.base64().min(1).parse(OFFLINE_PRIVATE_KEY);
    privateKey = await crypto.subtle.importKey(
      "pkcs8",
      Buffer.from(encoded, "base64"),
      "Ed25519",
      false,
      ["sign"]
    );
  } catch (cause) {
    throw new Error(
      "OFFLINE_PRIVATE_KEY must be a base64 Ed25519 PKCS8 DER key",
      { cause }
    );
  }
  return { keys, kid: OFFLINE_KID, privateKey };
}

async function signManifest(
  manifest: OfflineManifest,
  key: CryptoKey
): Promise<SignedManifest> {
  const text = JSON.stringify(manifest);
  const signature = await crypto.subtle.sign(
    "Ed25519",
    key,
    new TextEncoder().encode(text)
  );
  return {
    manifest: text,
    signature: Buffer.from(signature).toString("base64"),
  };
}

async function directoryEntries(path: string) {
  try {
    return await readdir(path, { withFileTypes: true });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return [];
    }
    throw error;
  }
}

async function sharedPaths(pagesDir: string, path: string): Promise<string[]> {
  const entries = await directoryEntries(join(pagesDir, path));
  return (
    await Promise.all(
      entries.map((entry) => {
        const child = `${path}/${entry.name}`;
        if (entry.isDirectory()) {
          return sharedPaths(pagesDir, child);
        }
        return entry.isFile() && !RAW_MDX.test(entry.name) ? [child] : [];
      })
    )
  ).flat();
}

async function articlePaths(
  pagesDir: string,
  route: string,
  optional: boolean
): Promise<string[]> {
  const entries = await directoryEntries(join(pagesDir, route));
  const files = new Set(
    entries.filter((entry) => entry.isFile()).map(({ name }) => name)
  );
  const hasFlight = files.has("index.txt") || files.has("__next._full.txt");
  if (!(files.has("index.html") && hasFlight)) {
    if (optional && !hasFlight) {
      return [];
    }
    throw new Error(`Missing exported article HTML or RSC payload at ${route}`);
  }
  return [...files]
    .filter(
      (name) =>
        name === "index.html" ||
        name === "index.txt" ||
        ROUTE_PAYLOAD.test(name)
    )
    .map((name) => `${route}/${name}`);
}

function indexAssets(
  html: string,
  slug: string,
  assetOwners: Map<string, Set<string>>
) {
  for (const match of html.matchAll(ASSET_REFERENCE)) {
    assetOwners.get(match[0])?.add(slug);
  }
}

async function collectFiles(pagesDir: string, slugs: Set<string>) {
  const paths = [
    ...(await sharedPaths(pagesDir, "/_next/static")),
    ...(await sharedPaths(pagesDir, "/assets")),
  ];
  const assetOwners = new Map(
    paths
      .filter(
        (path) =>
          path.startsWith("/assets/") ||
          (path.startsWith("/_next/static/media/") && IMAGE.test(path))
      )
      .map((path) => [path, new Set<string>()])
  );
  const articles = await runWithConcurrency(
    [...slugs].flatMap((slug) => LOCALES.map((locale) => ({ slug, locale }))),
    IO_CONCURRENCY,
    async ({ locale, slug }) => {
      if (!pagesArticleRoute(slug, locale)) {
        return [];
      }
      const english = locale === "en";
      const route = `${english ? "" : "/zh-TW"}/articles/${slug}`;
      const domain = english ? DOMAIN_PAGE_BY_MOC.get(slug) : undefined;
      const [article, domainFiles] = await Promise.all([
        articlePaths(pagesDir, route, !english),
        domain ? articlePaths(pagesDir, domain, false) : [],
      ]);
      return Promise.all(
        [...article, ...domainFiles].map(async (path): Promise<OfflineFile> => {
          const bytes = await readFile(join(pagesDir, path));
          if (path.endsWith("/index.html")) {
            const html = bytes.toString("utf8");
            if (
              path === `${domain}/index.html` &&
              !renderedEditionArticlePath(path.slice(1), html)
            ) {
              throw new Error(`Missing rendered map at ${path}`);
            }
            indexAssets(html, slug, assetOwners);
          }
          return {
            path,
            slug,
            locale,
            bytes: bytes.length,
            sha256: await sha256(bytes),
          };
        })
      );
    }
  );
  const shared = await runWithConcurrency(
    paths.filter((path) => assetOwners.get(path)?.size !== 0),
    IO_CONCURRENCY,
    async (path): Promise<OfflineFile> => {
      const owners = assetOwners.get(path);
      const bytes = await readFile(join(pagesDir, path));
      return {
        path,
        slug: null,
        locale: null,
        bytes: bytes.length,
        sha256: await sha256(bytes),
        ...(owners && { slugs: [...owners].sort() }),
      };
    }
  );
  return [...articles.flat(), ...shared].sort((left, right) =>
    left.path.localeCompare(right.path)
  );
}

function publishedSlugs(entries: z.infer<typeof shelfSchema>): Set<string> {
  const slugs = new Set<string>();
  for (const { archived, href, slug } of entries) {
    if (href !== `/articles/${slug}`) {
      throw new Error(`Invalid Shelf route for ${slug}: ${href}`);
    }
    if (!archived && pagesArticleRoute(slug, "en")) {
      slugs.add(slug);
    }
  }
  return slugs;
}

function belongsToIssue({ slug, slugs }: OfflineFile, selected: Set<string>) {
  if (slug !== null) {
    return selected.has(slug);
  }
  return (
    selected.size > 0 && (!slugs || slugs.some((owner) => selected.has(owner)))
  );
}

async function bundleObject(pagesDir: string, file: OfflineFile) {
  const bytes = await readFile(join(pagesDir, file.path));
  if (bytes.length !== file.bytes || (await sha256(bytes)) !== file.sha256) {
    throw new Error(
      `Export changed while creating offline bundle: ${file.path}`
    );
  }
  return `"${file.sha256}":"${bytes.toString("base64")}"`;
}

async function writeBundle(
  destination: string,
  pagesDir: string,
  signed: SignedManifest,
  files: OfflineFile[]
) {
  const header: Omit<ReaderBundle, "objects"> = {
    history: [],
    manifests: [signed],
    version: 1,
  };
  function* jsonChunks() {
    yield `${JSON.stringify(header).slice(0, -1)},"objects":{`;
    const seen = new Set<string>();
    for (const file of files) {
      if (seen.has(file.sha256)) {
        continue;
      }
      if (seen.size) {
        yield ",";
      }
      yield bundleObject(pagesDir, file);
      seen.add(file.sha256);
    }
    yield "}}";
  }
  await pipeline(
    Readable.from(jsonChunks(), { highWaterMark: 1 }),
    createGzip({ level: 9 }),
    createWriteStream(destination)
  );
}

export async function buildOffline({
  env = process.env,
  historyPath = resolve("apps/blog/src/data", RELEASE_HISTORY_MANIFEST),
  indexOnly = false,
  pagesDir = resolve("apps/blog/out"),
  outputDir = join(pagesDir, "offline"),
  allowSample = env.OFFLINE_TEST_SAMPLE === "1",
}: BuildOptions = {}): Promise<string[]> {
  if (
    env.VERCEL_ENV === "production" &&
    (allowSample || env.OFFLINE_TEST_SAMPLE === "1")
  ) {
    throw new Error(
      "OFFLINE_TEST_SAMPLE is forbidden in VERCEL_ENV=production"
    );
  }
  const markerSchema = allowSample
    ? testBuildMarkerSchema
    : ContentBuildMarkerSchema;
  const { keys, kid, privateKey } = await signingKeys(env);
  const [marker, shelf, history] = await Promise.all([
    Bun.file(join(pagesDir, ".well-known/howardism-content.json"))
      .json()
      .then((data) => markerSchema.parse(data)),
    Bun.file(join(pagesDir, "shelf/manifest.json"))
      .json()
      .then((data) => shelfSchema.parse(data)),
    indexOnly
      ? undefined
      : Bun.file(historyPath).json().then(parseReleaseHistory),
  ]);
  const published = publishedSlugs(shelf);
  const files = await collectFiles(pagesDir, published);
  const site: OfflineManifest = {
    appBuild: marker.applicationCommit,
    createdAt: new Date().toISOString(),
    files,
    kid,
    release: marker.releaseSha256,
    schemaVersion: 1,
    scope: "site",
  };
  const signed = await signManifest(site, privateKey);
  try {
    await verifyManifest(signed, keys);
  } catch (error) {
    throw new Error(
      `Offline manifest failed verification with OFFLINE_PUBLIC_KEYS for ${kid}: ${error instanceof Error ? error.message : String(error)}`,
      { cause: error }
    );
  }

  await mkdir(dirname(outputDir), { recursive: true });
  const staging = await mkdtemp(join(dirname(outputDir), ".offline-"));
  try {
    const bundles: string[] = [];
    if (!indexOnly) {
      await writeBundle(join(staging, FULL_BUNDLE), pagesDir, signed, files);
      bundles.push(FULL_BUNDLE);
      const latest = history?.releases.at(-1);
      if (latest) {
        const selected = new Set(
          [...latest.new, ...latest.revised].filter((slug) =>
            published.has(slug)
          )
        );
        const issueFiles = files.filter((file) =>
          belongsToIssue(file, selected)
        );
        const manifest = await signManifest(
          { ...site, files: issueFiles, scope: `issue:${latest.no}` },
          privateKey
        );
        await verifyManifest(manifest, keys);
        const name = `issue-${latest.no}.howardism`;
        await writeBundle(join(staging, name), pagesDir, manifest, issueFiles);
        bundles.push(name);
      }
    }
    await writeFile(join(staging, "index.json"), `${JSON.stringify(signed)}\n`);

    await mkdir(outputDir, { recursive: true });
    await runWithConcurrency(bundles, 1, (name) =>
      rename(join(staging, name), join(outputDir, name))
    );
    if (!indexOnly) {
      const stale = (await directoryEntries(outputDir)).filter(
        (entry) =>
          entry.isFile() &&
          GENERATED_BUNDLE.test(entry.name) &&
          !bundles.includes(entry.name)
      );
      await runWithConcurrency(stale, 1, ({ name }) =>
        rm(join(outputDir, name))
      );
    }
    await rename(join(staging, "index.json"), join(outputDir, "index.json"));
    return bundles;
  } finally {
    await rm(staging, { force: true, recursive: true });
  }
}

if (import.meta.main) {
  const bundles = await buildOffline();
  const history = parseReleaseHistory(
    await Bun.file(
      resolve("apps/blog/src/data", RELEASE_HISTORY_MANIFEST)
    ).json()
  );
  const latest = history.releases.at(-1);
  const output = resolve("apps/blog/out/offline");
  const markdown = latest && `howardism-${latest.no}-markdown.zip`;
  if (markdown) {
    const { writeMarkdownZip } = await import("./markdown");
    await writeMarkdownZip(join(output, markdown), resolve("apps/blog"));
  }
  const stale = (await directoryEntries(output)).filter(
    (entry) =>
      entry.isFile() &&
      GENERATED_MARKDOWN.test(entry.name) &&
      entry.name !== markdown
  );
  await runWithConcurrency(stale, 1, ({ name }) => rm(join(output, name)));
  console.log(`Offline export: wrote index.json and ${bundles.length} bundles`);
}
