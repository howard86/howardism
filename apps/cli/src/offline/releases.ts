import { appendFile, copyFile, mkdir, rename } from "node:fs/promises";
import { join } from "node:path";
import { ContentLockSchema } from "@howardism/article-contract/manifests/content-release";
import type { EditionManifest } from "@howardism/article-contract/manifests/edition";
import { EditionManifestSchema } from "@howardism/article-contract/manifests/edition";
import { parseReleaseHistory } from "@howardism/article-contract/manifests/release-history";
import { $ } from "bun";
import { z } from "zod";
import { runWithConcurrency } from "../concurrency";
import { sha256 } from "../content/release";
import { buildOffline } from "./build";
import type { EditionPublication } from "./edition";
import {
  buildEdition,
  fingerprintAsset,
  releaseDownloadNames,
} from "./edition";
import { writeMarkdownZip } from "./markdown";

const directory = "reader-bundles";
const snapshot = "howardism-full.howardism";
const contentTag = /^content-(?<no>[1-9]\d*)(?:-[1-9]\d*-[1-9]\d*)?$/u;
const trailingNewline = /\n$/u;
const releaseSchema = z.object({
  tag_name: z.string(),
  draft: z.boolean(),
  target_commitish: z.string().optional(),
  assets: z.array(
    z.object({
      name: z.string(),
      size: z.number(),
      digest: z.string().nullable().optional(),
    })
  ),
});
type Release = z.infer<typeof releaseSchema>;

function errorDetail(error: unknown): string {
  if (error instanceof $.ShellError) {
    return error.stderr.toString().trim() || error.message;
  }
  return error instanceof Error ? error.message : String(error);
}

async function inventory(repository: string) {
  const endpoint = `repos/${repository}/releases?per_page=100`;
  try {
    const pages = await $`gh api --paginate --slurp ${endpoint}`.json();
    return z
      .array(z.array(releaseSchema))
      .parse(pages)
      .flat()
      .filter((release) => contentTag.test(release.tag_name));
  } catch (error) {
    throw new Error(
      `Could not read release inventory for ${repository}: ${errorDetail(error)}`,
      { cause: error }
    );
  }
}

const LIST_LAG_DELAYS_MS = [1000, 2000, 4000, 8000, 16_000];

/**
 * GitHub's release list can lag behind a create or publish. Reload it until
 * `ready` accepts it or the delays run out, then return the last list so the
 * caller can report what is still wrong.
 */
export async function pollReleases(
  load: () => Promise<Release[]>,
  ready: (releases: Release[]) => boolean,
  delays: readonly number[] = LIST_LAG_DELAYS_MS
): Promise<Release[]> {
  const releases = await load();
  const [delay, ...rest] = delays;
  if (delay === undefined || ready(releases)) {
    return releases;
  }
  await Bun.sleep(delay);
  return pollReleases(load, ready, rest);
}

async function publishedReleases(repository: string) {
  return (await inventory(repository)).filter(({ draft }) => !draft);
}

async function downloadAsset(
  repository: string,
  release: Release,
  name: string
) {
  const tag = release.tag_name;
  try {
    return await $`gh release download ${tag} -R ${repository} -p ${name} -O -`.text();
  } catch (error) {
    throw new Error(
      `Could not download ${name} from ${tag}: ${errorDetail(error)}`,
      { cause: error }
    );
  }
}

function parseEdition(data: string, tag: string) {
  try {
    return EditionManifestSchema.parse(JSON.parse(data));
  } catch (error) {
    throw new Error(`Invalid edition.json on ${tag}: ${errorDetail(error)}`, {
      cause: error,
    });
  }
}

function checkDownloadUrl(
  tag: string,
  name: string,
  expected: string,
  actual: string
) {
  if (actual !== expected) {
    throw new Error(
      `Invalid download for ${name} on ${tag}: expected ${expected}, observed ${actual}`
    );
  }
}

async function readEdition(repository: string, release: Release) {
  const tag = release.tag_name;
  const data = await downloadAsset(repository, release, "edition.json");
  const edition = parseEdition(data, tag);
  const { no, publication } = edition.current;
  const manifestTag = publication?.tag ?? `content-${no}`;
  if (Number(contentTag.exec(tag)?.groups?.no) !== no || manifestTag !== tag) {
    throw new Error(
      `Wrong edition.json on ${tag}: expected issue and tag to match the release, observed issue ${no} with tag ${manifestTag}`
    );
  }
  checkAsset(release, "edition.json", Buffer.byteLength(data), sha256(data));
  const entry = edition.releases.find((item) => item.no === no);
  const base = `https://github.com/${repository}/releases/download/${tag}`;
  for (const name of [
    `issue-${no}.howardism`,
    `howardism-${no}-markdown.zip`,
  ]) {
    const download = entry?.downloads.find((item) => item.name === name);
    if (!download) {
      throw new Error(
        `Invalid edition.json on ${tag}: missing download ${name}`
      );
    }
    checkDownloadUrl(tag, name, `${base}/${name}`, download.url);
    checkAsset(release, name, download.bytes, download.sha256);
  }
  const full = entry?.downloads.find(({ name }) => name === snapshot);
  if (full) {
    checkDownloadUrl(tag, snapshot, `${base}/${snapshot}`, full.url);
  }
  return edition;
}

async function preflight(repository: string) {
  const releases = await publishedReleases(repository);
  const results = await runWithConcurrency(releases, 4, async (release) => {
    try {
      const edition = await readEdition(repository, release);
      if (release.assets.some(({ name }) => name === snapshot)) {
        const full = edition.releases
          .find(({ no }) => no === edition.current.no)
          ?.downloads.find(({ name }) => name === snapshot);
        if (!full) {
          throw new Error(
            `Invalid release asset ${snapshot} on ${release.tag_name}: missing manifest entry`
          );
        }
        checkAsset(release, snapshot, full.bytes, full.sha256);
      }
      return null;
    } catch (error) {
      return errorDetail(error);
    }
  });
  const failures = results.filter((result) => result !== null);
  if (failures.length) {
    throw new Error(failures.join("\n"));
  }
  console.log(
    `Edition preflight passed for ${repository} (${releases.length} published content releases)`
  );
}

function matchesAsset(
  release: Release,
  name: string,
  bytes: number,
  digest: string
) {
  const asset = release.assets.find((file) => file.name === name);
  return asset?.size === bytes && asset.digest === `sha256:${digest}`;
}

function checkAsset(
  release: Release,
  name: string,
  bytes: number,
  digest: string
) {
  if (!matchesAsset(release, name, bytes, digest)) {
    const asset = release.assets.find((file) => file.name === name);
    const observed = asset
      ? `${asset.size} bytes and ${asset.digest ?? "missing digest"}`
      : "missing asset";
    throw new Error(
      `Invalid release asset ${name} on ${release.tag_name}: expected ${bytes} bytes and sha256:${digest}, observed ${observed}`
    );
  }
}

function currentDownloads(edition: EditionManifest) {
  const { no } = edition.current;
  const entry = edition.releases.find((release) => release.no === no);
  const names = releaseDownloadNames(no);
  if (entry?.downloads.length !== names.length) {
    throw new Error(`Expected ${names.length} downloads for issue ${no}`);
  }
  return names.map((name) => {
    const download = entry.downloads.find((file) => file.name === name);
    if (!download) {
      throw new Error(`Invalid release asset ${name}`);
    }
    return download;
  });
}

function checkChecksumList(
  downloads: ReturnType<typeof currentDownloads>,
  editionHash: string,
  sums: string,
  tag: string
): void {
  const expected = new Set(
    downloads.map(({ name, sha256: hash }) => `${hash}  ${name}`)
  );
  expected.add(`${editionHash}  edition.json`);
  const lines = sums.replace(trailingNewline, "").split("\n");
  if (
    lines.length !== expected.size ||
    !lines.every((line) => expected.delete(line))
  ) {
    throw new Error(`Invalid SHA256SUMS for ${tag}`);
  }
}

export function checkSums(
  release: Release,
  edition: EditionManifest,
  sums: string
) {
  checkAsset(release, "SHA256SUMS", Buffer.byteLength(sums), sha256(sums));
  const manifest = release.assets.find(({ name }) => name === "edition.json");
  if (!manifest?.digest?.startsWith("sha256:")) {
    throw new Error("Invalid release asset edition.json");
  }
  checkChecksumList(
    currentDownloads(edition),
    manifest.digest.slice(7),
    sums,
    release.tag_name
  );
}

export async function verifyReleaseFiles(
  assetsDir: string,
  edition: EditionManifest
): Promise<string[]> {
  const downloads = currentDownloads(edition);
  const editionPath = join(assetsDir, "edition.json");
  const sumsPath = join(assetsDir, "SHA256SUMS");
  const [{ sha256: editionHash }, sumsBytes] = await Promise.all([
    fingerprintAsset(editionPath),
    Bun.file(sumsPath).arrayBuffer(),
  ]);
  checkChecksumList(
    downloads,
    editionHash,
    Buffer.from(sumsBytes).toString("utf8"),
    edition.current.publication?.tag ?? `content-${edition.current.no}`
  );
  const paths = await Promise.all(
    downloads.map(async (download) => {
      const path = join(assetsDir, download.name);
      const actual = await fingerprintAsset(path);
      if (
        actual.bytes !== download.bytes ||
        actual.sha256 !== download.sha256
      ) {
        throw new Error(`Invalid release asset ${download.name}`);
      }
      return path;
    })
  );
  return [...paths, editionPath, sumsPath];
}

function signingKey(kid: string, publicKey: string): string {
  return sha256(JSON.stringify([kid, publicKey]));
}

interface PublishedEdition {
  edition: EditionManifest;
  release: Release;
}

function loadChecksums(repository: string, release: Release) {
  return downloadAsset(repository, release, "SHA256SUMS");
}

export async function planEdition(
  published: PublishedEdition[],
  no: number,
  digest: string,
  trustedKeys: ReadonlySet<string>,
  loadSums: (release: Release) => Promise<string>
) {
  const trusted = (edition: EditionManifest) =>
    !!edition.current.publication &&
    trustedKeys.has(edition.current.publication.signingKey);
  const candidates = published.filter(({ edition, release }) => {
    if (
      edition.current.no !== no ||
      edition.current.releaseSha256 !== digest ||
      !trusted(edition) ||
      edition.current.publication?.bundleVersion !== 2
    ) {
      return false;
    }
    const full = edition.releases
      .find((entry) => entry.no === no)
      ?.downloads.find(({ name }) => name === snapshot);
    return (
      full &&
      matchesAsset(release, full.name, full.bytes, full.sha256) &&
      release.assets.some(({ name }) => name === "SHA256SUMS")
    );
  });
  const checked = await runWithConcurrency(
    candidates,
    4,
    async ({ edition, release }) => {
      const sums = await loadSums(release);
      return validChecksums(release, edition, sums) ? edition : undefined;
    }
  );
  const reused = checked.find((edition) => edition !== undefined);
  const prior = published.map(({ edition }) =>
    trusted(edition)
      ? edition
      : {
          ...edition,
          releases: edition.releases.map((entry) => ({
            ...entry,
            downloads: entry.downloads.filter(({ name }) =>
              name.endsWith(".zip")
            ),
          })),
        }
  );
  return { prior, reused };
}

function validChecksums(
  release: Release,
  edition: EditionManifest,
  sums: string
) {
  try {
    checkSums(release, edition, sums);
    return true;
  } catch {
    return false;
  }
}

async function prepare(repository: string) {
  const history = parseReleaseHistory(
    await Bun.file("apps/blog/src/data/release-history.json").json()
  );
  const keys = z
    .record(z.string(), z.string())
    .parse(JSON.parse(process.env.OFFLINE_PUBLIC_KEYS || "{}"));
  const enabled = Object.keys(keys).length > 0;
  const latest = history.releases.at(-1);
  if (!(latest && enabled)) {
    if (enabled) {
      await buildOffline({ indexOnly: true });
    }
    if (latest) {
      await buildEdition(repository, []);
    }
    return;
  }
  const { releaseSha256 } = ContentLockSchema.parse(
    await Bun.file("apps/blog/content.lock.json").json()
  );
  const releases = await publishedReleases(repository);
  const published = await runWithConcurrency(releases, 4, async (release) => ({
    release,
    edition: await readEdition(repository, release),
  }));
  const { prior, reused } = await planEdition(
    published,
    latest.no,
    releaseSha256,
    new Set(Object.entries(keys).map(([kid, key]) => signingKey(kid, key))),
    (release) => loadChecksums(repository, release)
  );
  const previousPublication = reused?.current.publication;
  const create = !previousPublication;
  const names = await buildOffline({ indexOnly: !create });
  await mkdir(directory);
  let publication: EditionPublication;
  if (reused && previousPublication) {
    publication = previousPublication;
    await buildEdition(repository, prior, { source: { reused } });
    await copyFile(
      "apps/blog/out/edition.json",
      join(directory, "edition.json")
    );
  } else {
    const kid = z.string().parse(process.env.OFFLINE_KID);
    publication = {
      bundleVersion: 2,
      tag: `content-${latest.no}-${process.env.GITHUB_RUN_ID}-${process.env.GITHUB_RUN_ATTEMPT}`,
      signingKey: signingKey(kid, keys[kid]),
    };
    await Promise.all(
      names.map((name) =>
        rename(join("apps/blog/out/offline", name), join(directory, name))
      )
    );
    await writeMarkdownZip(
      join(directory, `howardism-${latest.no}-markdown.zip`)
    );
    await buildEdition(repository, prior, {
      source: { assetsDir: directory, publication },
    });
  }
  if (process.env.GITHUB_OUTPUT) {
    await appendFile(
      process.env.GITHUB_OUTPUT,
      `tag=${publication.tag}\ncreate=${create}\n`
    );
  }
}

export function checkDownloads(edition: EditionManifest, releases: Release[]) {
  const { no, publication } = edition.current;
  const latest = releases.find(
    (release) => release.tag_name === (publication?.tag ?? `content-${no}`)
  );
  const current = edition.releases.find((entry) => entry.no === no);
  if (!latest || latest.draft || !current) {
    throw new Error(`Missing published issue ${no}`);
  }
  for (const name of releaseDownloadNames(no)) {
    const expected = current.downloads.find((file) => file.name === name);
    if (!expected) {
      throw new Error(`Invalid release asset ${name}`);
    }
    checkAsset(latest, name, expected.bytes, expected.sha256);
  }
  return releases.filter(
    (release) =>
      !release.draft &&
      release !== latest &&
      Number(contentTag.exec(release.tag_name)?.groups?.no) <= no &&
      release.assets.some((asset) => asset.name === snapshot)
  );
}

export function pendingUploads(
  release: Release,
  files: { name: string; bytes: number; sha256: string }[],
  commit: string
): string[] {
  if (release.target_commitish !== commit) {
    throw new Error(`Unexpected target for ${release.tag_name}`);
  }
  return files.flatMap(({ name, bytes, sha256: digest }) => {
    if (release.draft && !release.assets.some((asset) => asset.name === name)) {
      return [name];
    }
    checkAsset(release, name, bytes, digest);
    return [];
  });
}

async function createRelease(
  repository: string,
  publication: EditionPublication,
  commit: string,
  no: number,
  files: Parameters<typeof pendingUploads>[1],
  existing?: Release
) {
  const { tag } = publication;
  let release = existing;
  if (!release) {
    const refs =
      await $`gh api ${`repos/${repository}/git/matching-refs/tags/${tag}`}`.json();
    if (
      z
        .array(z.object({ ref: z.string() }))
        .parse(refs)
        .some(({ ref }) => ref === `refs/tags/${tag}`)
    ) {
      throw new Error(`Tag ${tag} already exists without a release`);
    }
    await $`gh release create ${tag} -R ${repository} --draft --target ${commit} --title ${`Issue ${no}`} --notes "Import the issue in Shelf or download the Markdown archive."`;
    const created = await pollReleases(
      () => inventory(repository),
      (releases) => releases.some(({ tag_name }) => tag_name === tag)
    );
    release = created.find(({ tag_name }) => tag_name === tag);
    if (!release) {
      throw new Error(`Could not find draft release ${tag}`);
    }
  }
  const pending = pendingUploads(release, files, commit);
  if (pending.length) {
    const paths = pending.map((name) => join(directory, name));
    await $`gh release upload ${tag} ${paths} -R ${repository}`;
  }
  if (release.draft) {
    await $`gh release edit ${tag} -R ${repository} --draft=false --latest=false`;
  }
}

async function publish(repository: string, prune: boolean) {
  const data = await Bun.file(join(directory, "edition.json")).text();
  const edition = EditionManifestSchema.parse(JSON.parse(data));
  const { publication, no } = edition.current;
  const commit = process.env.GITHUB_SHA;
  if (!(commit && publication && publication.tag === process.env.TAG)) {
    throw new Error("Unexpected content release target");
  }
  const { tag } = publication;
  let releases = await inventory(repository);
  if (!prune && process.env.CREATE === "true") {
    await verifyReleaseFiles(directory, edition);
    const sums = await Bun.file(join(directory, "SHA256SUMS")).text();
    const files = [
      ...currentDownloads(edition),
      {
        name: "edition.json",
        bytes: Buffer.byteLength(data),
        sha256: sha256(data),
      },
      {
        name: "SHA256SUMS",
        bytes: Buffer.byteLength(sums),
        sha256: sha256(sums),
      },
    ];
    await createRelease(
      repository,
      publication,
      commit,
      no,
      files,
      releases.find((release) => release.tag_name === tag)
    );
    releases = await pollReleases(
      () => inventory(repository),
      (listed) =>
        listed.some(
          (release) =>
            release.tag_name === tag &&
            !release.draft &&
            files.every((file) =>
              matchesAsset(release, file.name, file.bytes, file.sha256)
            )
        )
    );
  }
  const previous = checkDownloads(edition, releases);
  const current = releases.find((release) => release.tag_name === tag);
  if (!current) {
    throw new Error(`Missing release ${tag}`);
  }
  const remote = await readEdition(repository, current);
  if (
    remote.current.releaseSha256 !== edition.current.releaseSha256 ||
    remote.current.publication?.signingKey !== publication.signingKey
  ) {
    throw new Error(`Release digest mismatch for ${tag}`);
  }
  const sums = await loadChecksums(repository, current);
  checkSums(current, edition, sums);
  if (!(prune && previous.length)) {
    return;
  }
  const url = new URL("edition.json", z.url().parse(process.env.SITE_URL));
  const response = await fetch(url, {
    headers: { "Cache-Control": "no-cache" },
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) {
    throw new Error(
      `Could not verify deployed edition: HTTP ${response.status}`
    );
  }
  const deployed = EditionManifestSchema.parse(await response.json());
  const deployedTag = deployed.current.publication?.tag;
  if (deployedTag !== tag) {
    console.warn(
      `Skipping prune: expected deployed tag ${tag}, observed ${deployedTag ?? "no publication tag"}`
    );
    return;
  }
  await runWithConcurrency(previous, 1, async (release) => {
    await $`gh release delete-asset ${release.tag_name} ${snapshot} -R ${repository} --yes`;
  });
  if (checkDownloads(edition, await inventory(repository)).length) {
    throw new Error("Superseded full snapshot still published");
  }
}

if (import.meta.main) {
  const [, , command] = process.argv;
  try {
    const repository = process.env.GITHUB_REPOSITORY;
    if (!repository) {
      throw new Error("Set GITHUB_REPOSITORY to the GitHub owner/repo");
    }
    if (command === "publish" || command === "prune") {
      await publish(repository, command === "prune");
    } else if (command === "preflight") {
      await preflight(repository);
    } else {
      await prepare(repository);
    }
  } catch (error) {
    console.error(
      `Edition ${command ?? "prepare"} failed: ${errorDetail(error)}`
    );
    process.exitCode = 1;
  }
}
