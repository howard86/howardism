import { expect, test } from "bun:test";
import {
  mkdir,
  mkdtemp,
  readFile,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ARTICLE_PREFETCH_DISABLED_BUILD_ID_PREFIX } from "../../../blog/src/components/internal-link-shared";
import { dedupeExport } from "./dedupe";

const FULL = "__next._full.txt";
const PAGE_FILES = {
  "index.html": "<h1>Article</h1>",
  "index.txt": "payload",
  "__next._tree.txt": "tree",
  "__next.page.txt": "segment",
  [FULL]: "payload",
};

async function writePage(dir: string, files: Record<string, string>) {
  await mkdir(dir, { recursive: true });
  await Promise.all(
    Object.entries(files).map(([name, contents]) =>
      writeFile(join(dir, name), contents)
    )
  );
}

test("removes only equal full payload copies from exported pages", async () => {
  const out = await mkdtemp(join(tmpdir(), "pages-dedupe-"));
  try {
    const nested = join(out, "zh-TW", "articles", "example");
    await Promise.all([
      writePage(out, PAGE_FILES),
      writePage(nested, PAGE_FILES),
    ]);

    expect(await dedupeExport(out)).toEqual({ files: 2, bytes: 14 });
    for (const dir of [out, nested]) {
      expect(await Bun.file(join(dir, FULL)).exists()).toBe(false);
      const retained = await Promise.all(
        Object.keys(PAGE_FILES)
          .filter((name) => name !== FULL)
          .map(async (name) => [name, await readFile(join(dir, name), "utf8")])
      );
      expect(Object.fromEntries(retained)).toEqual({
        "index.html": "<h1>Article</h1>",
        "index.txt": "payload",
        "__next._tree.txt": "tree",
        "__next.page.txt": "segment",
      });
    }
    expect(await dedupeExport(out)).toEqual({ files: 0, bytes: 0 });
  } finally {
    await rm(out, { recursive: true, force: true });
  }
});

test("keeps different bytes, incomplete pages, and symlinked counterparts", async () => {
  const out = await mkdtemp(join(tmpdir(), "pages-dedupe-"));
  try {
    const different = join(out, "different");
    const missingIndex = join(out, "missing-index");
    const missingHtml = join(out, "missing-html");
    const unrelated = join(out, "unrelated");
    const linked = join(out, "linked");
    await Promise.all([
      writePage(different, { ...PAGE_FILES, [FULL]: "PAYLOAD" }),
      writePage(missingIndex, {
        "index.html": PAGE_FILES["index.html"],
        "__next._tree.txt": PAGE_FILES["__next._tree.txt"],
        [FULL]: PAGE_FILES[FULL],
      }),
      writePage(missingHtml, {
        "index.txt": PAGE_FILES["index.txt"],
        "__next._tree.txt": PAGE_FILES["__next._tree.txt"],
        [FULL]: PAGE_FILES[FULL],
      }),
      writePage(unrelated, {
        "index.html": PAGE_FILES["index.html"],
        "index.txt": PAGE_FILES["index.txt"],
        [FULL]: PAGE_FILES[FULL],
      }),
      writePage(linked, {
        "index.html": PAGE_FILES["index.html"],
        "__next._tree.txt": PAGE_FILES["__next._tree.txt"],
        [FULL]: PAGE_FILES[FULL],
      }),
    ]);
    await symlink(join(different, "index.txt"), join(linked, "index.txt"));

    expect(await dedupeExport(out)).toEqual({ files: 0, bytes: 0 });
    const fullPayloads = await Promise.all(
      [different, missingIndex, missingHtml, unrelated, linked].map((dir) =>
        readFile(join(dir, FULL), "utf8")
      )
    );
    expect(fullPayloads).toEqual([
      "PAYLOAD",
      "payload",
      "payload",
      "payload",
      "payload",
    ]);
  } finally {
    await rm(out, { recursive: true, force: true });
  }
});

test("trims only recognized article segments in a build marked as opted in", async () => {
  const out = await mkdtemp(join(tmpdir(), "pages-dedupe-"));
  try {
    const layout = "__next.!KGJsb2cp.txt";
    const articleLeaf = "__next.!KGJsb2cp.articles.$d$slug.__PAGE__.txt";
    const localeLeaf =
      "__next.!KGJsb2cp.$d$locale.articles.$d$slug.__PAGE__.txt";
    const article = join(out, "articles", "example");
    const localized = join(out, "zh-TW", "articles", "example");
    const listing = join(out, "articles", "tagged", "example");
    const other = join(out, "articles", "other");
    const marked = join(
      out,
      "_next",
      "static",
      `${ARTICLE_PREFETCH_DISABLED_BUILD_ID_PREFIX}${"x".repeat(12)}`
    );
    const unmarked = join(out, "_next", "static", "default");
    await Promise.all([
      writePage(article, {
        ...PAGE_FILES,
        [layout]: "layout",
        [articleLeaf]: "en",
      }),
      writePage(localized, {
        ...PAGE_FILES,
        [layout]: "layout",
        [localeLeaf]: "zh",
      }),
      writePage(listing, {
        ...PAGE_FILES,
        [layout]: "layout",
        [articleLeaf]: "en",
      }),
      writePage(other, { ...PAGE_FILES, [layout]: "layout" }),
      writePage(marked, { "_buildManifest.js": "" }),
      writePage(unmarked, { "_buildManifest.js": "" }),
    ]);

    expect(await dedupeExport(out)).toEqual({ files: 4, bytes: 28 });
    expect(await Bun.file(join(article, articleLeaf)).exists()).toBe(true);
    await rm(unmarked, { recursive: true, force: true });

    expect(await dedupeExport(out)).toEqual({ files: 6, bytes: 24 });
    const removed = [
      join(article, articleLeaf),
      join(localized, localeLeaf),
      join(article, layout),
      join(localized, layout),
      join(article, "__next._tree.txt"),
      join(localized, "__next._tree.txt"),
    ];
    const retained = [
      join(article, "index.html"),
      join(article, "index.txt"),
      join(article, "__next.page.txt"),
      join(localized, "index.html"),
      join(localized, "index.txt"),
      join(listing, articleLeaf),
      join(listing, layout),
      join(listing, "__next._tree.txt"),
      join(other, layout),
      join(other, "__next._tree.txt"),
    ];
    expect(
      await Promise.all(removed.map((path) => Bun.file(path).exists()))
    ).toEqual([false, false, false, false, false, false]);
    expect(
      (
        await Promise.all(retained.map((path) => Bun.file(path).exists()))
      ).every(Boolean)
    ).toBe(true);
    expect(await dedupeExport(out)).toEqual({ files: 0, bytes: 0 });
  } finally {
    await rm(out, { recursive: true, force: true });
  }
});
