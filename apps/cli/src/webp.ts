/**
 * Hero-image encoding. The `$imagegen` skill (via codex/agy) only emits PNG, and
 * a 1600x900 lossless PNG of flat-shaded art runs 1-8MB — so every hero is
 * transcoded to WebP before it is committed. Both the importer and the one-shot
 * `images:webp` migration go through here so they cannot drift apart.
 */
import { rename, rm, stat } from "node:fs/promises";
import { basename, dirname, join } from "node:path";

import {
  HERO_VARIANT_WIDTHS,
  heroVariantFilename,
} from "@howardism/article-contract/hero";
import sharp from "sharp";

/**
 * Measured on the existing corpus: q82 lands ~12x under the source PNG while
 * holding the illustrations' hard edges. Lossless WebP only manages ~1.5x, and
 * q88 costs ~40% more bytes for no visible gain on flat shading.
 */
const WEBP_QUALITY = 82;
/** Densest libwebp search — each hero is encoded once and then committed. */
const WEBP_EFFORT = 6;
const WEBP_OUTLIER_BYTES = 250_000;
const WEBP_OUTLIER_QUALITY = 72;

// The `export { default as heroImage } from "../assets/<slug>.png";` line every
// emitted MDX carries. Captures everything up to the extension, plus the closing
// quote, so only the extension is swapped.
const HERO_PNG_IMPORT_RE =
  /(?<head>export\s*\{\s*default as heroImage\s*\}\s*from\s*["']\.\.\/assets\/[^"']+)\.png(?<quote>["'])/u;

export interface TranscodeResult {
  pngBytes: number;
  webpBytes: number;
}

/** Transcode a hero PNG to WebP, returning both byte counts for reporting. */
export async function pngToWebp(
  pngPath: string,
  webpPath: string
): Promise<TranscodeResult> {
  const { size: pngBytes } = await stat(pngPath);
  const { size: initialBytes } = await sharp(pngPath)
    .webp({ quality: WEBP_QUALITY, effort: WEBP_EFFORT })
    .toFile(webpPath);
  let webpBytes = initialBytes;
  if (initialBytes > WEBP_OUTLIER_BYTES) {
    const lowerQualityPath = `${webpPath}.q${WEBP_OUTLIER_QUALITY}.tmp`;
    try {
      const { size: lowerBytes } = await sharp(pngPath)
        .webp({ quality: WEBP_OUTLIER_QUALITY, effort: WEBP_EFFORT })
        .toFile(lowerQualityPath);
      if (lowerBytes < initialBytes) {
        await rename(lowerQualityPath, webpPath);
        webpBytes = lowerBytes;
      }
    } finally {
      await rm(lowerQualityPath, { force: true });
    }
  }
  return { pngBytes, webpBytes };
}

/**
 * Write the downscaled `<hero>-<width>.webp` twins beside `webpPath`, encoded
 * from `sourcePath` — the PNG when the importer still has it, else the hero
 * WebP itself. Phones get these through the hero's `srcset` instead of the
 * 1600px original: on the sample corpus the 800px twin is a median 25KB and
 * the 1200px one 48KB, against the original's 114KB. Deterministic, so
 * re-running overwrites.
 */
export async function writeHeroVariants(
  sourcePath: string,
  webpPath: string
): Promise<string[]> {
  return await Promise.all(
    HERO_VARIANT_WIDTHS.map(async (width) => {
      const variant = heroVariantFilename(basename(webpPath), width);
      if (variant === null) {
        throw new Error(`Hero variants need a .webp hero, got ${webpPath}`);
      }
      const variantPath = join(dirname(webpPath), variant);
      await sharp(sourcePath)
        .resize({ width, withoutEnlargement: true })
        .webp({ quality: WEBP_QUALITY, effort: WEBP_EFFORT })
        .toFile(variantPath);
      return variantPath;
    })
  );
}

/**
 * Backfill the variants of an existing hero WebP, encoding from the WebP
 * itself. Returns false without touching anything when every variant already
 * exists, so the importer and `images:webp` can call it on every run.
 */
export async function ensureHeroVariants(webpPath: string): Promise<boolean> {
  const present = await Promise.all(
    HERO_VARIANT_WIDTHS.map((width) => {
      const variant = heroVariantFilename(basename(webpPath), width);
      return variant === null
        ? Promise.resolve(false)
        : Bun.file(join(dirname(webpPath), variant)).exists();
    })
  );
  if (present.every(Boolean)) {
    return false;
  }
  await writeHeroVariants(webpPath, webpPath);
  return true;
}

/**
 * Point an MDX article's hero import at the WebP twin. Returns the source
 * unchanged when the line is already `.webp` (or absent), so the migration and
 * the importer are both safe to re-run.
 */
export function rewriteHeroImportToWebp(raw: string): string {
  return raw.replace(HERO_PNG_IMPORT_RE, "$1.webp$2");
}
