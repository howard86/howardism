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
import { pagesArticleRoute } from "../../../blog/src/config/article-redirects";
import { contentPaths } from "../content/paths";
import { sha256 } from "../content/release";
import {
  editionArticlePaths,
  editionEnglishArticlePaths,
} from "../pages-export/edition-articles";

const FULL_ASSET = "howardism-full.howardism";
const EDITION_FILE = "edition.json";
const IMAGE = /\.(?:apng|avif|bmp|gif|ico|jpe?g|jxl|png|svg|tiff?|webp)$/iu;

type Downloads = EditionManifest["releases"][number]["downloads"];
export type EditionPublication = NonNullable<
  EditionManifest["current"]["publication"]
>;
type EditionSource =
  | { assetsDir: string; publication: EditionPublication }
  | { reused: EditionManifest };

export function releaseDownloadNames(no: number): string[] {
  return [`issue-${no}.howardism`, `howardism-${no}-markdown.zip`, FULL_ASSET];
}

function previousDownloads(prior: EditionManifest[]): Map<number, Downloads> {
  const byRelease = new Map<number, Downloads>();
  for (const manifest of prior) {
    const { no } = manifest.current;
    const downloads = manifest.releases.find(
      (release) => release.no === no
    )?.downloads;
    const issue = `issue-${no}.howardism`;
    const previous = byRelease.get(no);
    if (
      downloads &&
      (!previous ||
        (!previous.some(({ name }) => name === issue) &&
          downloads.some(({ name }) => name === issue)))
    ) {
      byRelease.set(
        no,
        downloads.filter(({ name }) => name !== FULL_ASSET)
      );
    }
  }
  return byRelease;
}

export async function fingerprintAsset(
  path: string
): Promise<Pick<Downloads[number], "bytes" | "sha256">> {
  const hash = createHash("sha256");
  let bytes = 0;
  for await (const chunk of createReadStream(path)) {
    hash.update(chunk);
    bytes += chunk.length;
  }
  return { bytes, sha256: hash.digest("hex") };
}

export async function buildEdition(
  repository: string,
  prior: EditionManifest[],
  {
    blogDir = resolve("apps/blog"),
    source,
  }: {
    blogDir?: string;
    source?: EditionSource;
  } = {}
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
        ({ meta, slug }) =>
          pagesArticleRoute(slug, "en") &&
          !meta.archived &&
          articleVisibility(meta) === "public"
      )
      .map(({ slug }) => slug)
  );
  const isPublic = (slug: string): boolean => publicSlugs.has(slug);
  const downloads = previousDownloads(prior);
  const publication =
    source &&
    ("reused" in source
      ? source.reused.current.publication
      : source.publication);
  if (source && "assetsDir" in source) {
    const baseUrl = `https://github.com/${repository}/releases/download/${source.publication.tag}`;
    downloads.set(
      no,
      await Promise.all(
        releaseDownloadNames(no).map(async (name) => ({
          name,
          url: `${baseUrl}/${name}`,
          ...(await fingerprintAsset(resolve(source.assetsDir, name))),
        }))
      )
    );
  } else if (source) {
    const { reused } = source;
    const entry = reused.releases.find((release) => release.no === no);
    if (
      reused.current.no !== no ||
      reused.current.releaseSha256 !== releaseSha256 ||
      !entry
    ) {
      throw new Error(`Publication does not match edition ${no}`);
    }
    downloads.set(no, entry.downloads);
  } else {
    downloads.delete(no);
  }

  const edition = EditionManifestSchema.parse({
    schemaVersion: 1,
    current: {
      no,
      releaseSha256,
      ...(publication && { publication }),
      counts: {
        en: editionEnglishArticlePaths(en).length,
        "zh-TW": editionArticlePaths("zh-TW", zh).length,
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
  if (source && "assetsDir" in source) {
    const sums = (downloads.get(no) ?? []).map(
      (download) => `${download.sha256}  ${download.name}`
    );
    sums.push(`${sha256(json)}  ${EDITION_FILE}`);
    await writeFile(resolve(source.assetsDir, EDITION_FILE), json);
    await writeFile(
      resolve(source.assetsDir, "SHA256SUMS"),
      `${sums.join("\n")}\n`
    );
  }
  await writeFile(resolve(out, EDITION_FILE), json);
  return edition;
}
