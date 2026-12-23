import { expect, mock, test } from "bun:test";
import { chmod, mkdir, mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { EditionManifestSchema } from "@howardism/article-contract/manifests/edition";
import { sha256 } from "../content/release";
import {
  checkDownloads,
  checkSums,
  pendingUploads,
  planEdition,
  pollReleases,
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

const editionText = JSON.stringify(edition);
const editionAsset = {
  name: "edition.json",
  size: Buffer.byteLength(editionText),
  digest: `sha256:${sha256(editionText)}`,
};
const publishedRelease = {
  ...current,
  assets: [...current.assets, editionAsset],
};
const remoteEdition = `${tag}/edition.json`;
const fakeGh = `#!/bin/sh
case "$*" in
  "api --paginate --slurp repos/owner/blog/releases?per_page=100")
    exec /bin/cat inventory.json ;;
  "release download "*" -R owner/blog -p "*" -O -")
    if [ -f "$3/$7" ]; then
      exec /bin/cat "$3/$7"
    fi
    printf 'fixture asset unavailable\\n' >&2
    exit 4 ;;
  *)
    printf 'unexpected gh command: %s\\n' "$*" >&2
    exit 99 ;;
esac
`;

async function runReleaseCli(
  args: string[],
  releases: (typeof publishedRelease)[][],
  files: Record<string, string> = {},
  env: Record<string, string> = {}
) {
  const root = await mkdtemp(join(tmpdir(), "edition-cli-"));
  try {
    await Promise.all(
      Object.entries({
        gh: fakeGh,
        "inventory.json": JSON.stringify(releases),
        "fetch.ts": `
          globalThis.fetch = async (url) => {
            if (String(url) !== "https://example.test/edition.json") {
              throw new Error("unexpected fetch: " + url);
            }
            return new Response(await Bun.file("deployed.json").text());
          };
        `,
        ...files,
      }).map(async ([name, content]) => {
        const path = join(root, name);
        await mkdir(dirname(path), { recursive: true });
        await Bun.write(path, content);
      })
    );
    await chmod(join(root, "gh"), 0o755);
    const before = await readdir(root, { recursive: true });
    const result = Bun.spawnSync(
      [
        process.execPath,
        "--no-env-file",
        "--preload",
        join(root, "fetch.ts"),
        join(import.meta.dir, "releases.ts"),
        ...args,
      ],
      {
        cwd: root,
        env: {
          PATH: root,
          GITHUB_OUTPUT: join(root, "github-output"),
          GITHUB_REPOSITORY: "owner/blog",
          GITHUB_SHA: commit,
          OFFLINE_PUBLIC_KEYS: '{"fixture":"public"}',
          SITE_URL: "https://example.test/",
          TAG: tag,
          ...env,
        },
      }
    );
    expect((await readdir(root, { recursive: true })).sort()).toEqual(
      before.sort()
    );
    return {
      exitCode: result.exitCode,
      stderr: result.stderr.toString(),
      stdout: result.stdout.toString(),
    };
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

test("preflight checks paginated published content releases and accepts retired full assets", async () => {
  const retired = {
    ...publishedRelease,
    assets: publishedRelease.assets.filter(({ name }) => name !== snapshot),
  };
  const result = await runReleaseCli(
    ["preflight"],
    [
      [
        { ...previous, draft: true },
        { ...previous, tag_name: "v1.0" },
      ],
      [retired],
    ],
    { [remoteEdition]: editionText }
  );
  expect(result.exitCode).toBe(0);
  expect(result.stderr).toBe("");
  expect(result.stdout).toContain("owner/blog (1 published content releases)");
});

test("preflight reports each failing tag, asset and observed problem", async () => {
  const wrongTag = "content-2-100-2";
  const malformedTag = "content-2-100-3";
  const result = await runReleaseCli(
    ["preflight"],
    [
      [
        previous,
        { ...publishedRelease, assets: publishedRelease.assets.slice(1) },
        { ...publishedRelease, tag_name: wrongTag },
        { ...publishedRelease, tag_name: malformedTag },
      ],
    ],
    {
      [remoteEdition]: editionText,
      [`${wrongTag}/edition.json`]: editionText,
      [`${malformedTag}/edition.json`]: "{}",
    }
  );
  expect(result.exitCode).toBe(1);
  expect(result.stderr).toContain(
    "Could not download edition.json from content-1: fixture asset unavailable"
  );
  expect(result.stderr).toContain(
    `Invalid release asset issue-2.howardism on ${tag}: expected`
  );
  expect(result.stderr).toContain("observed missing asset");
  expect(result.stderr).toContain(`Wrong edition.json on ${wrongTag}`);
  expect(result.stderr).toContain(`observed issue 2 with tag ${tag}`);
  expect(result.stderr).toContain(`Invalid edition.json on ${malformedTag}`);
});

test("preflight detects a present full snapshot with the wrong digest", async () => {
  const corrupted = {
    ...publishedRelease,
    assets: publishedRelease.assets.map((asset) =>
      asset.name === snapshot
        ? { ...asset, digest: `sha256:${signingKey}` }
        : asset
    ),
  };
  const result = await runReleaseCli(["preflight"], [[corrupted]], {
    [remoteEdition]: editionText,
  });
  expect(result.exitCode).toBe(1);
  expect(result.stderr).toContain(
    `Invalid release asset ${snapshot} on ${tag}`
  );
  expect(result.stderr).toContain(
    `observed 123 bytes and sha256:${signingKey}`
  );
});

test("preflight reports invalid inventory with the repository name", async () => {
  const result = await runReleaseCli(["preflight"], [], {
    "inventory.json": "{}",
  });
  expect(result.exitCode).toBe(1);
  expect(result.stderr).toContain(
    "Edition preflight failed: Could not read release inventory for owner/blog"
  );
});

test("edition preparation reports the failing historical tag and asset", async () => {
  const result = await runReleaseCli([], [[previous]], {
    "apps/blog/content.lock.json": JSON.stringify({
      schemaVersion: 1,
      releaseSha256: digest,
    }),
    "apps/blog/src/data/release-history.json": JSON.stringify({
      base: null,
      head: { bodies: {}, resolved: {}, sources: {} },
      notes: {},
      releases: [
        {
          date: "2026-10-21",
          new: ["slug"],
          no: 2,
          resolved: [],
          revised: [],
          sourcesGained: {},
        },
      ],
      schemaVersion: 1,
    }),
  });
  expect(result.exitCode).toBe(1);
  expect(result.stderr).toContain(
    "Edition prepare failed: Could not download edition.json from content-1: fixture asset unavailable"
  );
});

test.each(["content-2-100-2", "no publication tag"])(
  "prune logs the expected and observed deployed tags and skips deletion (%s)",
  async (observed) => {
    const sums = validSums.replace(
      `${digest}  edition.json`,
      `${sha256(editionText)}  edition.json`
    );
    const release = {
      ...publishedRelease,
      assets: [
        ...publishedRelease.assets,
        {
          name: "SHA256SUMS",
          size: Buffer.byteLength(sums),
          digest: `sha256:${sha256(sums)}`,
        },
      ],
    };
    const result = await runReleaseCli(["prune"], [[previous, release]], {
      [remoteEdition]: editionText,
      [`${tag}/SHA256SUMS`]: sums,
      "reader-bundles/edition.json": editionText,
      "deployed.json": JSON.stringify({
        ...edition,
        current: {
          ...edition.current,
          publication:
            observed === "no publication tag"
              ? undefined
              : { ...edition.current.publication, tag: observed },
        },
      }),
    });
    expect(result.exitCode).toBe(0);
    expect(result.stderr).toContain(
      `Skipping prune: expected deployed tag ${tag}, observed ${observed}`
    );
  }
);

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

// Each list call right after a create or publish still returns the old state.
const laggingGh = `#!/bin/sh
case "$*" in
  "api --paginate --slurp repos/owner/blog/releases?per_page=100")
    if [ -f "$STATE/lagging" ]; then
      /bin/rm "$STATE/lagging"
      exec /bin/cat "$STATE/before"
    fi
    exec /bin/cat "$STATE/now" ;;
  "api repos/owner/blog/git/matching-refs/tags/${tag}")
    printf '[]' ;;
  "release create ${tag} "*)
    /bin/cp "$STATE/now" "$STATE/before"
    /bin/cp draft.json "$STATE/now"
    : > "$STATE/lagging" ;;
  "release upload ${tag} "*) ;;
  "release edit ${tag} -R owner/blog --draft=false "*)
    /bin/cp "$STATE/now" "$STATE/before"
    /bin/cp published.json "$STATE/now"
    : > "$STATE/lagging" ;;
  "release download ${tag} -R owner/blog -p "*" -O -")
    exec /bin/cat "reader-bundles/$7" ;;
  *)
    printf 'unexpected gh command: %s\\n' "$*" >&2
    exit 99 ;;
esac
`;

test("publish waits for a release list that lags behind its own changes", async () => {
  const state = await mkdtemp(join(tmpdir(), "edition-state-"));
  try {
    await Bun.write(join(state, "now"), "[[]]");
    const localDownloads = downloads.map((download) => ({
      ...download,
      bytes: Buffer.byteLength(download.name),
      sha256: sha256(download.name),
    }));
    const manifest = JSON.stringify({
      ...edition,
      releases: [{ ...edition.releases[0], downloads: localDownloads }],
    });
    const sums = [
      ...localDownloads.map(({ name, sha256: hash }) => `${hash}  ${name}`),
      `${sha256(manifest)}  edition.json`,
    ].join("\n");
    const contents: Record<string, string> = {
      ...Object.fromEntries(downloads.map(({ name }) => [name, name])),
      "edition.json": manifest,
      SHA256SUMS: sums,
    };
    const assets = Object.entries(contents).map(([name, content]) => ({
      name,
      size: Buffer.byteLength(content),
      digest: `sha256:${sha256(content)}`,
    }));
    const result = await runReleaseCli(
      ["publish"],
      [],
      {
        gh: laggingGh,
        "draft.json": JSON.stringify([
          [{ ...current, draft: true, assets: [] }],
        ]),
        "published.json": JSON.stringify([[{ ...current, assets }]]),
        ...Object.fromEntries(
          Object.entries(contents).map(([name, content]) => [
            `reader-bundles/${name}`,
            content,
          ])
        ),
      },
      { CREATE: "true", STATE: state }
    );
    expect(result.stderr).toBe("");
    expect(result.exitCode).toBe(0);
  } finally {
    await rm(state, { recursive: true, force: true });
  }
}, 30_000);

test("release polling stops after its last delay and returns the final list", async () => {
  let calls = 0;
  const load = () => {
    calls += 1;
    return Promise.resolve([current]);
  };
  expect(await pollReleases(load, () => false, [0, 0])).toEqual([current]);
  expect(calls).toBe(3);
  await pollReleases(load, () => true, [0, 0]);
  expect(calls).toBe(4);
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
