import { expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { EditionManifest } from "@howardism/article-contract/manifests/edition";
import { EMPTY_RELEASE_HISTORY } from "@howardism/article-contract/manifests/release-history";
import { buildEdition } from "./edition";

const repository = "owner/howardism";
const pinnedDigest = "a".repeat(64);
const previousDigest = "b".repeat(64);
const fullName = "howardism-full.howardism";
const assetNames = ["issue-2.howardism", "howardism-2-markdown.zip", fullName];
const publication = { tag: "content-2-123-1", signingKey: "f".repeat(64) };
const contentLock = "content.lock.json";
const buildMarker = "out/.well-known/howardism-content.json";
const output = "out/edition.json";
const day = "2026-01-01";
const followingDay = "2026-02-01";
const hidden = ["unlisted", "archived", "local", "removed", "wiki-changelog"];
const markerMismatch = /Build marker releaseSha256 differs/u;
const releaseMismatch = /Publication does not match edition 2/u;
const missingAsset = /ENOENT.*howardism-full\.howardism/u;

const hash = (bytes: string) =>
  createHash("sha256").update(bytes).digest("hex");

const download = (
  no: number,
  name: string,
  bytes = name,
  tag = `content-${no}`
) => ({
  name,
  url: `https://github.com/${repository}/releases/download/${tag}/${name}`,
  bytes: Buffer.byteLength(bytes),
  sha256: hash(bytes),
});

const olderIssue = download(1, "issue-1.howardism");
const olderFull = download(1, fullName);
const currentIssue = download(2, "issue-2.howardism");
const currentFull = download(2, fullName);

const previous: EditionManifest = {
  schemaVersion: 1,
  current: {
    no: 1,
    releaseSha256: previousDigest,
    counts: { en: 1, "zh-TW": 0, images: 1 },
  },
  releases: [
    {
      no: 1,
      date: day,
      new: ["first"],
      revised: [],
      downloads: [olderIssue, olderFull],
    },
    {
      no: 2,
      date: followingDay,
      new: [],
      revised: [],
      downloads: [currentIssue],
    },
  ],
};

const matching: EditionManifest = {
  ...previous,
  current: { ...previous.current, no: 2, releaseSha256: pinnedDigest },
  releases: [
    { ...previous.releases[0], downloads: [olderFull] },
    { ...previous.releases[1], downloads: [currentIssue, currentFull] },
  ],
};

async function fixture(
  run: (
    blogDir: string,
    put: (path: string, value: string) => Promise<void>
  ) => Promise<void>
) {
  const blogDir = await mkdtemp(join(tmpdir(), "edition-test-"));
  const put = async (path: string, value: string): Promise<void> => {
    const target = join(blogDir, path);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, value);
  };
  const meta = { title: "Article", description: "Description", date: day };
  try {
    await Promise.all([
      put(
        "src/data/articles-meta.json",
        JSON.stringify({
          generatedOn: day,
          articles: [
            { slug: "first" },
            { slug: "second", visibility: "public" },
            { slug: "unlisted", visibility: "unlisted" },
            { slug: "archived", archived: true },
            { slug: "moc-agent-systems", visibility: "public" },
            { slug: "moc-agent-security", visibility: "unlisted" },
            { slug: "moc-ai-coding-practice", archived: true },
            { slug: "wiki-changelog" },
          ].map(({ slug, ...fields }) => ({
            slug,
            sourceHash: "fixture",
            meta: {
              ...meta,
              readingTime: 1,
              imageAlt: "Hero",
              tag: "Essay",
              ...fields,
            },
          })),
        })
      ),
      put(
        "src/data/articles-meta.zh-TW.json",
        JSON.stringify({
          generatedOn: day,
          locale: "zh-TW",
          articles: ["first", "archived", "wiki-changelog"].map((slug) => ({
            slug,
            meta,
          })),
        })
      ),
      put(
        "src/data/release-history.json",
        JSON.stringify({
          ...EMPTY_RELEASE_HISTORY,
          releases: [
            { no: 1, date: day, new: ["first", ...hidden], revised: [] },
            {
              no: 2,
              date: followingDay,
              new: ["second", ...hidden],
              revised: [...hidden, "first"],
            },
          ].map((release) => ({ ...release, resolved: [], sourcesGained: {} })),
        })
      ),
      put(
        buildMarker,
        JSON.stringify({
          schemaVersion: 1,
          profile: "full",
          applicationCommit: "c".repeat(40),
          materializedTreeSha256: "d".repeat(64),
          releaseSha256: pinnedDigest,
        })
      ),
      put(
        contentLock,
        JSON.stringify({ schemaVersion: 1, releaseSha256: pinnedDigest })
      ),
      put("src/content/assets/hero.webp", "image"),
      put("src/content/assets/hero-small.png", "image variant"),
      put("src/content/assets/notes.txt", "other asset"),
    ]);
    await run(blogDir, put);
  } finally {
    await rm(blogDir, { recursive: true, force: true });
  }
}

test("release assets produce GitHub downloads and a checksum for the deployed manifest", async () => {
  await fixture(async (blogDir, put) => {
    const payload = (name: string) => `${name} 資料\n`;
    await Promise.all(
      assetNames.map((name) => put(`assets/${name}`, payload(name)))
    );
    const edition = await buildEdition(repository, [previous, matching], {
      blogDir,
      source: { assetsDir: join(blogDir, "assets"), publication },
    });
    const expectedDownloads = assetNames.map((name) =>
      download(2, name, payload(name), publication.tag)
    );

    expect(edition).toEqual({
      schemaVersion: 1,
      current: {
        no: 2,
        releaseSha256: pinnedDigest,
        publication,
        counts: { en: 5, "zh-TW": 2, images: 2 },
      },
      releases: [
        {
          no: 1,
          date: day,
          new: ["first"],
          revised: [],
          downloads: [olderIssue],
        },
        {
          no: 2,
          date: followingDay,
          new: ["second"],
          revised: ["first"],
          downloads: expectedDownloads,
        },
      ],
    });
    const json = await readFile(join(blogDir, "assets/edition.json"), "utf8");
    expect(JSON.parse(json)).toEqual(edition);
    expect(await readFile(join(blogDir, output), "utf8")).toBe(json);
    expect(await readFile(join(blogDir, "assets/SHA256SUMS"), "utf8")).toBe(
      `${expectedDownloads.map((entry) => `${entry.sha256}  ${entry.name}\n`).join("")}${hash(json)}  edition.json\n`
    );
  });
});

test("deploy reuses only each prior manifest's current downloads", async () => {
  await fixture(async (blogDir) => {
    const signed = await buildEdition(repository, [matching, previous], {
      blogDir,
      source: { reused: matching },
    });
    expect(signed.releases.map(({ downloads }) => downloads)).toEqual([
      [olderIssue],
      [currentIssue, currentFull],
    ]);
    expect(await Bun.file(join(blogDir, output)).json()).toEqual(signed);

    const unsigned = await buildEdition(repository, [previous], { blogDir });
    expect(unsigned.releases.map(({ downloads }) => downloads)).toEqual([
      [olderIssue],
      [],
    ]);
    expect(await Bun.file(join(blogDir, output)).json()).toEqual(unsigned);
  });
});

test("rejects a build marker that differs from the pinned release", async () => {
  await fixture(async (blogDir, put) => {
    await put(
      contentLock,
      JSON.stringify({ schemaVersion: 1, releaseSha256: previousDigest })
    );
    await expect(buildEdition(repository, [], { blogDir })).rejects.toThrow(
      markerMismatch
    );
    expect(await Bun.file(join(blogDir, output)).exists()).toBe(false);
  });
});

test("publishes the pinned edition even when other digests or newer issues exist", async () => {
  await fixture(async (blogDir, put) => {
    const conflict = {
      ...matching,
      current: { ...matching.current, releaseSha256: previousDigest },
    };
    const future = { ...matching, current: { ...matching.current, no: 3 } };
    await expect(
      buildEdition(repository, [], { blogDir, source: { reused: conflict } })
    ).rejects.toThrow(releaseMismatch);
    await Promise.all(assetNames.map((name) => put(`assets/${name}`, name)));
    const edition = await buildEdition(
      repository,
      [future, conflict, previous],
      {
        blogDir,
        source: { assetsDir: join(blogDir, "assets"), publication },
      }
    );
    expect(edition.current).toMatchObject({
      no: 2,
      releaseSha256: pinnedDigest,
    });
    expect(edition.releases.map(({ no }) => no)).toEqual([1, 2]);
    expect(edition.releases[1]?.downloads).toEqual(
      assetNames.map((name) => download(2, name, name, publication.tag))
    );
  });
});

test("a missing release asset leaves edition outputs unwritten", async () => {
  await fixture(async (blogDir, put) => {
    await Promise.all(
      assetNames.slice(0, 2).map((name) => put(`assets/${name}`, name))
    );
    await expect(
      buildEdition(repository, [], {
        blogDir,
        source: { assetsDir: join(blogDir, "assets"), publication },
      })
    ).rejects.toThrow(missingAsset);
    expect(await Bun.file(join(blogDir, "assets/SHA256SUMS")).exists()).toBe(
      false
    );
    expect(await Bun.file(join(blogDir, "assets/edition.json")).exists()).toBe(
      false
    );
    expect(await Bun.file(join(blogDir, output)).exists()).toBe(false);
  });
});
