import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { readdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { articleVisibility } from "@howardism/article-contract";
import {
  parseArticlesMeta,
  parseLocalizedArticlesMeta,
} from "@howardism/article-contract/manifests/articles-meta";
import {
  ContentBuildMarkerSchema,
  ContentLockSchema,
} from "@howardism/article-contract/manifests/content-release";
import type { EditionManifest } from "@howardism/article-contract/manifests/edition";
import { EditionManifestSchema } from "@howardism/article-contract/manifests/edition";
import {
  parseReleaseHistory,
  RELEASE_HISTORY_MANIFEST,
} from "@howardism/article-contract/manifests/release-history";
import { contentPaths } from "../content/paths";
import { sha256 } from "../content/release";

const FULL_ASSET = "howardism-full.howardism";
const EDITION_FILE = "edition.json";
const IMAGE = /\.(?:apng|avif|bmp|gif|ico|jpe?g|jxl|png|svg|tiff?|webp)$/iu;

type Downloads = EditionManifest["releases"][number]["downloads"];

function previousDownloads(
  prior: EditionManifest[],
  currentNo: number,
  releaseSha256: string
): Map<number, Downloads> {
  const byRelease = new Map<number, Downloads>();
  for (const manifest of prior) {
    const { no, releaseSha256: digest } = manifest.current;
    if (no > currentNo) {
      throw new Error(`Unexpected future edition ${no} (current ${currentNo})`);
    }
    if (no === currentNo && digest !== releaseSha256) {
      throw new Error(
        `Edition ${no} releaseSha256 differs from content.lock.json: ${digest} vs ${releaseSha256}`
      );
    }
    const downloads = manifest.releases.find(
      (release) => release.no === no
    )?.downloads;
    if (downloads) {
      byRelease.set(
        no,
        no === currentNo
          ? downloads
          : downloads.filter(({ name }) => name !== FULL_ASSET)
      );
    }
  }
  return byRelease;
}

async function assetDownload(
  assetsDir: string,
  baseUrl: string,
  name: string
): Promise<Downloads[number]> {
  const hash = createHash("sha256");
  let bytes = 0;
  for await (const chunk of createReadStream(resolve(assetsDir, name))) {
    hash.update(chunk);
    bytes += chunk.length;
  }
  return { name, url: `${baseUrl}/${name}`, bytes, sha256: hash.digest("hex") };
}

export async function buildEdition(
  repository: string,
  assetsDir: string | undefined,
  prior: EditionManifest[],
  blogDir = resolve("apps/blog")
): Promise<EditionManifest> {
  const paths = contentPaths(resolve(blogDir, "src"));
  const out = resolve(blogDir, "out");
  const [rawEn, rawZh, rawHistory, rawMarker, rawLock, assets] =
    await Promise.all([
      Bun.file(paths.manifest("articles-meta.json")).json(),
      Bun.file(paths.manifest("articles-meta.zh-TW.json")).json(),
      Bun.file(paths.manifest(RELEASE_HISTORY_MANIFEST)).json(),
      Bun.file(resolve(out, ".well-known/howardism-content.json")).json(),
      Bun.file(resolve(blogDir, "content.lock.json")).json(),
      readdir(paths.assets, { withFileTypes: true }),
    ]);
  const { releaseSha256 } = ContentLockSchema.parse(rawLock);
  const marker = ContentBuildMarkerSchema.parse(rawMarker);
  if (marker.releaseSha256 !== releaseSha256) {
    throw new Error(
      `Build marker releaseSha256 differs from content.lock.json: ${marker.releaseSha256} vs ${releaseSha256}`
    );
  }
  const { releases } = parseReleaseHistory(rawHistory);
  const current = releases.at(-1);
  if (!current) {
    throw new Error(`${RELEASE_HISTORY_MANIFEST} has no releases`);
  }
  const { no } = current;
  const en = parseArticlesMeta(rawEn).articles;
  const zh = parseLocalizedArticlesMeta(rawZh).articles;
  const publicSlugs = new Set(
    en
      .filter(
        ({ meta }) => !meta.archived && articleVisibility(meta) === "public"
      )
      .map(({ slug }) => slug)
  );
  const isPublic = (slug: string): boolean => publicSlugs.has(slug);
  const downloads = previousDownloads(prior, no, releaseSha256);
  if (assetsDir !== undefined) {
    const baseUrl = `https://github.com/${repository}/releases/download/content-${no}`;
    const names = [
      `issue-${no}.howardism`,
      `howardism-${no}-markdown.zip`,
      FULL_ASSET,
    ];
    downloads.set(
      no,
      await Promise.all(
        names.map((name) => assetDownload(assetsDir, baseUrl, name))
      )
    );
  }

  const edition = EditionManifestSchema.parse({
    schemaVersion: 1,
    current: {
      no,
      releaseSha256,
      counts: {
        en: en.length,
        "zh-TW": zh.length,
        images: assets.filter(
          (entry) => entry.isFile() && IMAGE.test(entry.name)
        ).length,
      },
    },
    releases: releases.map((release) => ({
      no: release.no,
      date: release.date,
      new: release.new.filter(isPublic),
      revised: release.revised.filter(isPublic),
      downloads: downloads.get(release.no) ?? [],
    })),
  });
  const json = `${JSON.stringify(edition, null, 2)}\n`;
  if (assetsDir !== undefined) {
    const sums = (downloads.get(no) ?? []).map(
      (download) => `${download.sha256}  ${download.name}`
    );
    sums.push(`${sha256(json)}  ${EDITION_FILE}`);
    await writeFile(resolve(assetsDir, EDITION_FILE), json);
    await writeFile(resolve(assetsDir, "SHA256SUMS"), `${sums.join("\n")}\n`);
  }
  await writeFile(resolve(out, EDITION_FILE), json);
  return edition;
}
