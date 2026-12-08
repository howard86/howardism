/**
 * One-shot migration: transcode every committed hero PNG to WebP, repoint the
 * articles' `heroImage` imports at the new file, and drop the PNG. It also
 * backfills each WebP hero's missing `<slug>-<width>.webp` srcset variants.
 *
 * Re-runnable and safe to interrupt. Existing art is transcoded, never
 * regenerated, so no image-generation quota is spent. Any stray PNG left behind
 * by an older import is swept up on the next run.
 *
 *   bun run images:webp            # convert, rewrite, delete the PNGs
 *   DRY_RUN=1 bun run images:webp  # report what would change, touch nothing
 */
import { readdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { isHeroVariant } from "@howardism/article-contract/hero";
import { runWithConcurrency } from "./concurrency";
import { contentPaths } from "./content/paths";
import { ensureHeroVariants, pngToWebp, rewriteHeroImportToWebp } from "./webp";

const ASSETS_DIR = contentPaths().assets;
const ARTICLE_DIRS = [contentPaths().articles, contentPaths().translated];

const PNG_SUFFIX = /\.png$/u;
const WEBP_SUFFIX = /\.webp$/u;
const MDX_SUFFIX = /\.mdx$/u;
/** sharp encodes off the libuv threadpool; more in flight than this just queues. */
const TRANSCODE_CONCURRENCY = 8;

const dryRun = process.env.DRY_RUN === "1";

function mb(bytes: number): string {
  return `${(bytes / 1_048_576).toFixed(1)}MB`;
}

/**
 * Transcode one PNG and drop it. A WebP twin left by an interrupted run is
 * simply overwritten — the encode is deterministic, so re-running costs time
 * rather than correctness.
 */
async function migrateOne(
  filename: string
): Promise<{ pngBytes: number; webpBytes: number }> {
  const pngPath = join(ASSETS_DIR, filename);
  const webpPath = pngPath.replace(PNG_SUFFIX, ".webp");
  const result = await pngToWebp(pngPath, webpPath);
  await rm(pngPath, { force: true });
  return result;
}

async function transcodeAssets(): Promise<void> {
  const entries = await readdir(ASSETS_DIR);
  const pngs = entries.filter((name) => PNG_SUFFIX.test(name)).sort();
  if (pngs.length === 0) {
    console.log("[images:webp] no PNGs left in assets/ — nothing to transcode");
    return;
  }
  if (dryRun) {
    console.log(
      `[images:webp] DRY_RUN — would transcode ${pngs.length} PNG(s) to WebP and delete the originals`
    );
    return;
  }

  let pngTotal = 0;
  let webpTotal = 0;
  let done = 0;
  const results = await runWithConcurrency(
    pngs,
    TRANSCODE_CONCURRENCY,
    async (filename) => {
      const result = await migrateOne(filename);
      done += 1;
      console.log(`[images:webp] ${done}/${pngs.length} transcoded`);
      return result;
    }
  );
  for (const { pngBytes, webpBytes } of results) {
    pngTotal += pngBytes;
    webpTotal += webpBytes;
  }

  const saved = pngTotal - webpTotal;
  console.log(
    `[images:webp] ${pngs.length} transcoded: ${mb(pngTotal)} → ${mb(webpTotal)} (saved ${mb(saved)}, ${(pngTotal / webpTotal).toFixed(1)}x)`
  );
}

/** Give every WebP hero its srcset variants; heroes that have them are skipped. */
async function backfillVariants(): Promise<void> {
  const entries = new Set(await readdir(ASSETS_DIR));
  const heroes = [...entries]
    .filter((name) => WEBP_SUFFIX.test(name) && !isHeroVariant(name, entries))
    .sort();
  if (dryRun) {
    console.log(
      `[images:webp] DRY_RUN — would backfill missing variants for up to ${heroes.length} hero(es)`
    );
    return;
  }
  const wrote = await runWithConcurrency(
    heroes,
    TRANSCODE_CONCURRENCY,
    (filename) => ensureHeroVariants(join(ASSETS_DIR, filename))
  );
  console.log(
    `[images:webp] backfilled variants for ${wrote.filter(Boolean).length} of ${heroes.length} hero(es)`
  );
}

async function rewriteArticles(): Promise<void> {
  let rewritten = 0;
  const listings = await Promise.all(
    ARTICLE_DIRS.map(async (dir) => ({
      dir,
      entries: await readdir(dir).catch(() => [] as string[]),
    }))
  );
  const paths = listings.flatMap(({ dir, entries }) =>
    entries
      .filter((name) => MDX_SUFFIX.test(name))
      .map((filename) => join(dir, filename))
  );
  const rawContents = await Promise.all(
    paths.map((path) => Bun.file(path).text())
  );
  const writes: Promise<number>[] = [];
  for (let i = 0; i < paths.length; i += 1) {
    const raw = rawContents[i];
    const next = rewriteHeroImportToWebp(raw);
    if (next === raw) {
      continue;
    }
    rewritten += 1;
    if (!dryRun) {
      writes.push(Bun.write(paths[i], next));
    }
  }
  await Promise.all(writes);
  const verb = dryRun ? "DRY_RUN — would rewrite" : "rewrote";
  console.log(`[images:webp] ${verb} ${rewritten} heroImage import line(s)`);
}

async function main(): Promise<void> {
  await transcodeAssets();
  await backfillVariants();
  await rewriteArticles();
}

await main();
