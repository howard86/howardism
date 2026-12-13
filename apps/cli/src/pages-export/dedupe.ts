import { readdir, readFile, stat, unlink } from "node:fs/promises";
import { join, relative } from "node:path";
import {
  ARTICLE_PREFETCH_DISABLED_BUILD_ID_PREFIX,
  isArticlePageHref,
} from "../../../blog/src/components/internal-link-shared";
import { runWithConcurrency } from "../concurrency";
import { findBuildId } from "./size";

const FULL_PAYLOAD = "__next._full.txt";
const TREE_PAYLOAD = "__next._tree.txt";
const ARTICLE_LAYOUT_PAYLOAD = "__next.!KGJsb2cp.txt";
const ARTICLE_LEAF_PAYLOAD = "__next.!KGJsb2cp.articles.$d$slug.__PAGE__.txt";
const LOCALE_ARTICLE_LEAF_PAYLOAD =
  "__next.!KGJsb2cp.$d$locale.articles.$d$slug.__PAGE__.txt";
const EXPORT_PAGE_FILES = new Set([
  "index.html",
  "index.txt",
  FULL_PAYLOAD,
  TREE_PAYLOAD,
  ARTICLE_LAYOUT_PAYLOAD,
  ARTICLE_LEAF_PAYLOAD,
  LOCALE_ARTICLE_LEAF_PAYLOAD,
]);
const IO_CONCURRENCY = 8;

async function removeFullCopy(dir: string, files: ReadonlySet<string>) {
  if (!(files.has(FULL_PAYLOAD) && files.has(TREE_PAYLOAD))) {
    return [];
  }
  const fullPath = join(dir, FULL_PAYLOAD);
  const [index, full] = await Promise.all([
    readFile(join(dir, "index.txt")),
    readFile(fullPath),
  ]);
  if (!index.equals(full)) {
    return [];
  }
  await unlink(fullPath);
  return [full.length];
}

async function removeArticleSegments(
  dir: string,
  href: string,
  files: ReadonlySet<string>
) {
  const leaf = href.startsWith("/zh-TW/")
    ? LOCALE_ARTICLE_LEAF_PAYLOAD
    : ARTICLE_LEAF_PAYLOAD;
  if (!files.has(leaf)) {
    return [];
  }
  const remove = async (name: string) => {
    const path = join(dir, name);
    const { size } = await stat(path);
    await unlink(path);
    return size;
  };
  const segments = [TREE_PAYLOAD, ARTICLE_LAYOUT_PAYLOAD].filter((name) =>
    files.has(name)
  );
  const sizes = await runWithConcurrency(segments, segments.length, remove);
  sizes.push(await remove(leaf));
  return sizes;
}

export async function dedupeExport(outDir: string) {
  const pages = new Map<string, Set<string>>();
  const buildIds = new Set<string>();
  for (const entry of await readdir(outDir, {
    recursive: true,
    withFileTypes: true,
  })) {
    if (!entry.isFile()) {
      continue;
    }
    if (entry.name === "_buildManifest.js") {
      const buildId = findBuildId([
        relative(outDir, join(entry.parentPath, entry.name)),
      ]);
      if (buildId) {
        buildIds.add(buildId);
      }
    }
    if (!EXPORT_PAGE_FILES.has(entry.name)) {
      continue;
    }
    const files = pages.get(entry.parentPath) ?? new Set<string>();
    files.add(entry.name);
    pages.set(entry.parentPath, files);
  }
  const [buildId] = buildIds;
  const articlePrefetchDisabled =
    buildIds.size === 1 &&
    buildId.startsWith(ARTICLE_PREFETCH_DISABLED_BUILD_ID_PREFIX);
  const candidates = [...pages].filter(
    ([, files]) => files.has("index.html") && files.has("index.txt")
  );
  const removed = await runWithConcurrency(
    candidates,
    IO_CONCURRENCY,
    async ([dir, files]) => {
      const removedBytes = await removeFullCopy(dir, files);
      const href = `/${relative(outDir, dir).replaceAll("\\", "/")}/`;
      if (articlePrefetchDisabled && isArticlePageHref(href)) {
        removedBytes.push(...(await removeArticleSegments(dir, href, files)));
      }
      return {
        files: removedBytes.length,
        bytes: removedBytes.reduce((total, bytes) => total + bytes, 0),
      };
    }
  );
  return removed.reduce(
    (total, file) => ({
      files: total.files + file.files,
      bytes: total.bytes + file.bytes,
    }),
    { files: 0, bytes: 0 }
  );
}

if (import.meta.main) {
  const [outDir, ...extra] = process.argv.slice(2);
  if (!outDir || extra.length) {
    console.error("usage: dedupe.ts <outDir>");
    process.exit(1);
  }
  const { files, bytes } = await dedupeExport(outDir);
  console.log(`pages-dedupe: removed ${files} files (${bytes} bytes)`);
}
