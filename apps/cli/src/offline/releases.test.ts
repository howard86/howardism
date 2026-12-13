import { expect, mock, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { EditionManifestSchema } from "@howardism/article-contract/manifests/edition";
import { sha256 } from "../content/release";
import {
  checkDownloads,
  checkSums,
  pendingUploads,
  planEdition,
  verifyReleaseFiles,
} from "./releases";

const snapshot = "howardism-full.howardism";
const digest = "d".repeat(64);
const signingKey = "a".repeat(64);
const tag = "content-2-100-1";
const commit = "c".repeat(40);
const badAsset = /Invalid release asset/u;
const badTarget = /Unexpected target/u;
const downloads = [
  "issue-2.howardism",
  "howardism-2-markdown.zip",
  snapshot,
].map((name) => ({
  bytes: 123,
  name,
  sha256: digest,
  url: `https://github.com/owner/blog/releases/download/${tag}/${name}`,
}));
const edition = EditionManifestSchema.parse({
  schemaVersion: 1,
  current: {
    no: 2,
    releaseSha256: digest,
    publication: { bundleVersion: 2, tag, signingKey },
    counts: { en: 1, "zh-TW": 1, images: 1 },
  },
  releases: [
    { no: 2, date: "2026-10-21", new: ["slug"], revised: [], downloads },
  ],
});
const current = {
  tag_name: tag,
  target_commitish: commit,
  draft: false,
  assets: downloads.map(({ name, bytes, sha256: hash }) => ({
    name,
    size: bytes,
    digest: `sha256:${hash}`,
  })),
};
const previous = { ...current, tag_name: "content-1" };
const newer = { ...current, tag_name: "content-3-101-1" };

test("release checks require a complete, unique checksum list and a matching asset digest", () => {
  const lines = [
    ...downloads.map(({ name }) => `${digest}  ${name}`),
    `${digest}  edition.json`,
  ];
  const verify = (sums: string, hash = sha256(sums)) =>
    checkSums(
      {
        ...current,
        assets: [
          ...current.assets,
          { name: "edition.json", size: 100, digest: `sha256:${digest}` },
          {
            name: "SHA256SUMS",
            size: Buffer.byteLength(sums),
            digest: `sha256:${hash}`,
          },
        ],
      },
      edition,
      sums
    );
  const valid = `${lines.join("\n")}\n`;
  expect(() => verify(valid)).not.toThrow();
  expect(() => verify(valid, "invalid")).toThrow("Invalid release asset");
  expect(() => verify(lines.slice(1).join("\n"))).toThrow("Invalid SHA256SUMS");
  expect(() => verify(valid.replace(lines[0], lines[1]))).toThrow(
    "Invalid SHA256SUMS"
  );
});

test.each([
  "valid",
  "missing checksum",
  "duplicate checksum",
  "wrong edition checksum",
  "corrupt download",
] as const)(
  "checks transferred release files before publishing (%s)",
  async (scenario) => {
    const dir = await mkdtemp(join(tmpdir(), "release-files-"));
    try {
      const localDownloads = downloads.map((download) => ({
        ...download,
        bytes: Buffer.byteLength(download.name),
        sha256: sha256(download.name),
      }));
      const localEdition = {
        ...edition,
        releases: [{ ...edition.releases[0], downloads: localDownloads }],
      };
      const editionText = JSON.stringify(localEdition);
      const lines = [
        ...localDownloads.map(({ name, sha256: hash }) => `${hash}  ${name}`),
        `${sha256(editionText)}  edition.json`,
      ];
      if (scenario === "missing checksum") {
        lines.shift();
      } else if (scenario === "duplicate checksum") {
        lines[0] = lines[1];
      } else if (scenario === "wrong edition checksum") {
        lines[3] = `${digest}  edition.json`;
      }
      await Promise.all([
        ...localDownloads.map(({ name }) =>
          Bun.write(
            join(dir, name),
            scenario === "corrupt download" && name === snapshot
              ? name.toUpperCase()
              : name
          )
        ),
        Bun.write(join(dir, "edition.json"), editionText),
        Bun.write(join(dir, "SHA256SUMS"), `${lines.join("\n")}\n`),
      ]);

      const result = verifyReleaseFiles(dir, localEdition);
      if (scenario === "valid") {
        expect(await result).toEqual(
          [
            ...localDownloads.map(({ name }) => name),
            "edition.json",
            "SHA256SUMS",
          ].map((name) => join(dir, name))
        );
      } else {
        await expect(result).rejects.toThrow(
          scenario === "corrupt download"
            ? `Invalid release asset ${snapshot}`
            : "Invalid SHA256SUMS"
        );
      }
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }
);

test("only a verified replacement allows the previous snapshot to be removed", () => {
  expect(checkDownloads(edition, [previous, current])).toEqual([previous]);
  expect(checkDownloads(edition, [previous, current, newer])).toEqual([
    previous,
  ]);
  expect(checkDownloads(edition, [current])).toEqual([]);
  for (const assets of [
    current.assets.slice(0, 2),
    current.assets.map((asset) => ({ ...asset, size: 124 })),
    current.assets.map((asset) => ({ ...asset, digest: null })),
    current.assets.map((asset) => ({
      ...asset,
      digest: `sha256:${"a".repeat(64)}`,
    })),
  ]) {
    expect(() =>
      checkDownloads(edition, [previous, { ...current, assets }])
    ).toThrow("Invalid release asset");
  }
  expect(() =>
    checkDownloads(edition, [previous, { ...current, draft: true }])
  ).toThrow("Missing published issue");
});

function withChecksums(release: typeof current, sums: string) {
  return {
    ...release,
    assets: [
      ...release.assets,
      { name: "edition.json", size: 100, digest: `sha256:${digest}` },
      {
        name: "SHA256SUMS",
        size: Buffer.byteLength(sums),
        digest: `sha256:${sha256(sums)}`,
      },
    ],
  };
}

const validSums = [
  ...downloads.map(({ name }) => `${digest}  ${name}`),
  `${digest}  edition.json`,
].join("\n");

test("reuses only a trusted current-version snapshot for the pinned digest after verifying its checksums", async () => {
  const trusted = new Set([signingKey]);
  const load = mock(() => Promise.resolve(validSums));
  const published = [{ release: withChecksums(current, validSums), edition }];
  expect(
    (await planEdition(published, 2, signingKey, trusted, load)).reused
  ).toBeUndefined();
  expect(
    (await planEdition(published, 1, digest, trusted, load)).reused
  ).toBeUndefined();
  expect(
    (
      await planEdition(
        [
          {
            edition,
            release: { ...current, assets: current.assets.slice(0, 2) },
          },
        ],
        2,
        digest,
        trusted,
        load
      )
    ).reused
  ).toBeUndefined();

  const rotated = await planEdition(published, 2, digest, new Set(), load);
  expect(rotated.reused).toBeUndefined();
  expect(rotated.prior[0]?.releases[0]?.downloads).toEqual([downloads[1]]);
  const legacy = {
    ...edition,
    current: { ...edition.current, publication: { signingKey, tag } },
  };
  expect(
    (
      await planEdition(
        [{ release: published[0].release, edition: legacy }],
        2,
        digest,
        trusted,
        load
      )
    ).reused
  ).toBeUndefined();
  expect(load).not.toHaveBeenCalled();
  expect((await planEdition(published, 2, digest, trusted, load)).reused).toBe(
    edition
  );
  expect(load).toHaveBeenCalledTimes(1);
});

test("skips missing or invalid checksums and keeps historical downloads eligible", async () => {
  const trusted = new Set([signingKey]);
  const badSums = `${digest}  edition.json\n`;
  const bad = withChecksums(current, badSums);
  const load = mock(() => Promise.resolve(badSums));
  const invalid = [
    { edition, release: current },
    { edition, release: bad },
  ];
  const result = await planEdition(invalid, 2, digest, trusted, load);
  expect(result.reused).toBeUndefined();
  expect(result.prior).toEqual([edition, edition]);
  expect(load).toHaveBeenCalledTimes(1);

  const good = withChecksums(current, validSums);
  const fallback = await planEdition(
    [...invalid, { edition, release: good }],
    2,
    digest,
    trusted,
    (release) => Promise.resolve(release === good ? validSums : badSums)
  );
  expect(fallback.reused).toBe(edition);
  await expect(
    planEdition([{ edition, release: good }], 2, digest, trusted, () =>
      Promise.reject(new Error("Network down"))
    )
  ).rejects.toThrow("Network down");
});

test("retry verifies published assets and resumes only missing draft uploads", () => {
  expect(pendingUploads(current, downloads, commit)).toEqual([]);
  const partial = { ...current, assets: current.assets.slice(0, 1) };
  expect(
    pendingUploads({ ...partial, draft: true }, downloads, commit)
  ).toEqual(["howardism-2-markdown.zip", snapshot]);
  expect(() => pendingUploads(partial, downloads, commit)).toThrow(badAsset);
  expect(() => pendingUploads(current, downloads, "wrong-commit")).toThrow(
    badTarget
  );
});

test("edition contract rejects malformed checksums, dates, slugs and download origins", () => {
  const [issue] = edition.releases;
  for (const change of [
    { date: "2026-02-30" },
    { new: ["../hidden"] },
    { downloads: [{ ...downloads[0], sha256: "oops" }] },
    { downloads: [{ ...downloads[0], url: "https://elsewhere.example/file" }] },
  ]) {
    expect(
      EditionManifestSchema.safeParse({
        ...edition,
        releases: [{ ...issue, ...change }],
      }).success
    ).toBe(false);
  }
});
