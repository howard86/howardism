import { appendFile, copyFile, mkdir, rename } from "node:fs/promises";
import { join } from "node:path";
import type { EditionManifest } from "@howardism/article-contract/manifests/edition";
import { EditionManifestSchema } from "@howardism/article-contract/manifests/edition";
import { parseReleaseHistory } from "@howardism/article-contract/manifests/release-history";
import { $ } from "bun";
import { z } from "zod";
import { runWithConcurrency } from "../concurrency";
import { sha256 } from "../content/release";
import { buildOffline } from "./build";
import { buildEdition } from "./edition";
import { writeMarkdownZip } from "./markdown";

const directory = "reader-bundles";
const snapshot = "howardism-full.howardism";
const contentTag = /^content-[1-9]\d*$/u;
const releaseSchema = z.object({
  tag_name: z.string(),
  draft: z.boolean(),
  assets: z.array(
    z.object({
      name: z.string(),
      size: z.number(),
      digest: z.string().nullable().optional(),
    })
  ),
});
type Release = z.infer<typeof releaseSchema>;

async function inventory(repository: string) {
  const endpoint = `repos/${repository}/releases?per_page=100`;
  const pages = await $`gh api --paginate --slurp ${endpoint}`.json();
  return z
    .array(z.array(releaseSchema))
    .parse(pages)
    .flat()
    .filter((release) => contentTag.test(release.tag_name));
}

async function readEdition(repository: string, release: Release) {
  if (release.draft) {
    throw new Error(`Unfinished release ${release.tag_name}`);
  }
  const data =
    await $`gh release download ${release.tag_name} -R ${repository} -p edition.json -O -`.text();
  const edition = EditionManifestSchema.parse(JSON.parse(data));
  if (`content-${edition.current.no}` !== release.tag_name) {
    throw new Error(`Wrong edition on ${release.tag_name}`);
  }
  checkAsset(release, "edition.json", Buffer.byteLength(data), sha256(data));
  const { no } = edition.current;
  const entry = edition.releases.find((item) => item.no === no);
  for (const name of [
    `issue-${no}.howardism`,
    `howardism-${no}-markdown.zip`,
  ]) {
    const file = entry?.downloads.find((item) => item.name === name);
    if (
      file?.url !==
      `https://github.com/${repository}/releases/download/content-${no}/${name}`
    ) {
      throw new Error(`Invalid download for ${name}`);
    }
    checkAsset(release, name, file.bytes, file.sha256);
  }
  return edition;
}

function checkAsset(
  release: Release,
  name: string,
  bytes: number,
  digest: string
) {
  const asset = release.assets.find((file) => file.name === name);
  if (asset?.size !== bytes || asset.digest !== `sha256:${digest}`) {
    throw new Error(`Invalid release asset ${name}`);
  }
}

async function prepare(repository: string) {
  const history = parseReleaseHistory(
    await Bun.file("apps/blog/src/data/release-history.json").json()
  );
  const latest = history.releases.at(-1);
  if (!latest) {
    throw new Error("No content release to publish");
  }
  const enabled =
    Object.keys(JSON.parse(process.env.OFFLINE_PUBLIC_KEYS || "{}")).length > 0;
  const releases = enabled ? await inventory(repository) : [];
  const prior = await runWithConcurrency(releases, 4, (release) =>
    readEdition(repository, release)
  );
  const create =
    enabled && !prior.some((edition) => edition.current.no === latest.no);
  if (enabled) {
    await mkdir(directory);
    const names = await buildOffline({ indexOnly: !create });
    if (create) {
      await Promise.all(
        names.map((name) =>
          rename(join("apps/blog/out/offline", name), join(directory, name))
        )
      );
      await writeMarkdownZip(
        join(directory, `howardism-${latest.no}-markdown.zip`)
      );
    }
  }
  await buildEdition(repository, create ? directory : undefined, prior);
  if (enabled && !create) {
    await copyFile(
      "apps/blog/out/edition.json",
      join(directory, "edition.json")
    );
  }
  if (enabled && process.env.GITHUB_OUTPUT) {
    await appendFile(
      process.env.GITHUB_OUTPUT,
      `tag=content-${latest.no}\ncreate=${create}\n`
    );
  }
}

export function checkDownloads(edition: EditionManifest, releases: Release[]) {
  const { no } = edition.current;
  const latest = releases.find(
    (release) => release.tag_name === `content-${no}`
  );
  const current = edition.releases.find((entry) => entry.no === no);
  if (!latest || latest.draft || !current) {
    throw new Error(`Missing published issue ${no}`);
  }
  for (const name of [
    `issue-${no}.howardism`,
    `howardism-${no}-markdown.zip`,
    snapshot,
  ]) {
    const expected = current.downloads.find((file) => file.name === name);
    if (!expected) {
      throw new Error(`Invalid release asset ${name}`);
    }
    checkAsset(latest, name, expected.bytes, expected.sha256);
  }
  return releases.filter(
    (release) =>
      !release.draft &&
      Number(release.tag_name.slice(8)) < no &&
      release.assets.some((asset) => asset.name === snapshot)
  );
}

async function publish(repository: string, prune: boolean) {
  const edition = EditionManifestSchema.parse(
    await Bun.file(join(directory, "edition.json")).json()
  );
  const tag = `content-${edition.current.no}`;
  const commit = process.env.GITHUB_SHA;
  if (!(commit && tag === process.env.TAG)) {
    throw new Error("Unexpected content release target");
  }
  if (!prune && process.env.CREATE === "true") {
    const refs =
      await $`gh api ${`repos/${repository}/git/matching-refs/tags/${tag}`}`.json();
    if (
      z
        .array(z.object({ ref: z.string() }))
        .parse(refs)
        .some(({ ref }) => ref === `refs/tags/${tag}`)
    ) {
      throw new Error(`Tag ${tag} already exists`);
    }
    await $`gh release create ${tag} reader-bundles/*.howardism reader-bundles/*.zip reader-bundles/edition.json reader-bundles/SHA256SUMS -R ${repository} --target ${commit} --title ${`Issue ${edition.current.no}`} --latest=false --notes "Import the issue in Shelf or download the Markdown archive."`;
  }
  const releases = await inventory(repository);
  const previous = checkDownloads(edition, releases);
  const current = releases.find((release) => release.tag_name === tag);
  if (
    !current ||
    releases.some(
      (release) => Number(release.tag_name.slice(8)) > edition.current.no
    )
  ) {
    throw new Error(`Unexpected release head for ${tag}`);
  }
  const remote = await readEdition(repository, current);
  if (remote.current.releaseSha256 !== edition.current.releaseSha256) {
    throw new Error(`Release digest mismatch for ${tag}`);
  }
  if (!prune) {
    return;
  }
  await runWithConcurrency(previous, 1, async (release) => {
    await $`gh release delete-asset ${release.tag_name} ${snapshot} -R ${repository} --yes`;
  });
}

if (import.meta.main) {
  const repository = z.string().min(1).parse(process.env.GITHUB_REPOSITORY);
  const [, , command] = process.argv;
  if (command === "publish" || command === "prune") {
    await publish(repository, command === "prune");
  } else {
    await prepare(repository);
  }
}
