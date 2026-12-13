import { expect, test } from "bun:test";
import { EditionManifestSchema } from "@howardism/article-contract/manifests/edition";
import { checkDownloads } from "./releases";

const snapshot = "howardism-full.howardism";
const digest = "d".repeat(64);
const downloads = [
  "issue-2.howardism",
  "howardism-2-markdown.zip",
  snapshot,
].map((name) => ({
  bytes: 123,
  name,
  sha256: digest,
  url: `https://github.com/owner/blog/releases/download/content-2/${name}`,
}));
const edition = EditionManifestSchema.parse({
  schemaVersion: 1,
  current: {
    no: 2,
    releaseSha256: digest,
    counts: { en: 1, "zh-TW": 1, images: 1 },
  },
  releases: [
    { no: 2, date: "2026-10-21", new: ["slug"], revised: [], downloads },
  ],
});
const current = {
  tag_name: "content-2",
  draft: false,
  assets: downloads.map(({ name, bytes, sha256 }) => ({
    name,
    size: bytes,
    digest: `sha256:${sha256}`,
  })),
};
const previous = { ...current, tag_name: "content-1" };

test("only a verified replacement allows the previous snapshot to be removed", () => {
  expect(checkDownloads(edition, [previous, current])).toEqual([previous]);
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
