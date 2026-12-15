import { afterEach, beforeEach, expect, mock, spyOn, test } from "bun:test";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";

import { offlineKeys } from "@/lib/offline-keys";
import * as offlineStore from "@/lib/offline-store";
import { OFFLINE_EVENT } from "@/lib/offline-worker";

import { ArchiveDownload, ArchiveDownloadStatus } from "./archives-links";
import { resetEditionManifestCache } from "./edition-manifest";
import { EditionStatus } from "./edition-status";

const originalKeys = { ...offlineKeys };
const issueSlugs = ["alpha", "beta", "gamma"];
const DOWNLOAD_BASE = "https://github.com/owner/blog/releases/download";
const ISSUE_DOWNLOAD = `${DOWNLOAD_BASE}/content-4/issue-4.howardism`;
const manifest = {
  schemaVersion: 1,
  current: {
    no: 4,
    releaseSha256: "a".repeat(64),
    counts: { en: 4, "zh-TW": 0, images: 0 },
  },
  releases: [
    {
      no: 4,
      date: "2026-12-01",
      new: ["alpha", "beta"],
      revised: ["beta", "gamma"],
      downloads: [
        {
          name: "issue-4.howardism",
          url: ISSUE_DOWNLOAD,
          bytes: 10,
          sha256: "b".repeat(64),
        },
      ],
    },
    {
      no: 3,
      date: "2026-11-01",
      new: ["alpha"],
      revised: [],
      downloads: [],
    },
  ],
};

function clearSigningKeys(): void {
  for (const key of Object.keys(offlineKeys)) {
    delete offlineKeys[key];
  }
}

beforeEach(() => {
  resetEditionManifestCache();
  offlineKeys["edition-test"] = "test-key";
});

afterEach(() => {
  cleanup();
  resetEditionManifestCache();
  mock.restore();
  clearSigningKeys();
  Object.assign(offlineKeys, originalKeys);
});

test("counts saved articles per issue and shares the remote download request", async () => {
  const fetchManifest = spyOn(globalThis, "fetch").mockResolvedValue(
    Response.json(manifest)
  );
  const list = spyOn(offlineStore, "listOffline").mockResolvedValue([
    { slug: "alpha", archived: true },
    { slug: "unrelated", archived: false },
  ]);

  const { container } = render(
    <>
      <EditionStatus
        no={4}
        slugs={issueSlugs}
        titles={{ beta: "About Beta" }}
      />
      <EditionStatus no={3} slugs={["alpha"]} />
      <ArchiveDownload base={DOWNLOAD_BASE} no={4} />
      <ArchiveDownload base={DOWNLOAD_BASE} no={3} />
    </>
  );

  const summary = await screen.findByText(
    "Issue 4 · 1/3 currently public articles on this device"
  );
  const details = summary.closest("details");
  expect(details?.open).toBe(false);
  fireEvent.click(summary);
  expect(details?.open).toBe(true);
  expect(
    within(details ?? container)
      .getAllByRole("link")
      .map((link) => link.textContent)
  ).toEqual(["About Beta", "gamma"]);
  expect(
    screen.getByRole("link", { name: "Download issue 4" }).getAttribute("href")
  ).toBe(ISSUE_DOWNLOAD);
  expect(screen.getByRole("link", { name: "gamma" }).getAttribute("href")).toBe(
    "/articles/gamma"
  );
  expect(
    screen.getByText("Issue 3 · 1/1 currently public articles on this device")
  ).toBeTruthy();
  expect(fetchManifest).toHaveBeenCalledTimes(1);
  expect(fetchManifest).toHaveBeenCalledWith("/edition.json", {
    cache: "no-cache",
  });
  expect(list).toHaveBeenCalledTimes(1);

  list.mockResolvedValue([
    { slug: "alpha", archived: true },
    { slug: "beta", archived: false },
    { slug: "gamma", archived: false },
  ]);
  act(() => {
    window.dispatchEvent(new Event(OFFLINE_EVENT));
  });
  expect(
    await screen.findByText(
      "Issue 4 · 3/3 currently public articles on this device"
    )
  ).toBeTruthy();
  expect(screen.queryByLabelText("Missing articles for Issue 4")).toBeNull();
  expect(fetchManifest).toHaveBeenCalledTimes(1);
});

test("shows one download failure and retries without waiting for saved counts", async () => {
  const initial = Promise.withResolvers<Response>();
  const retry = Promise.withResolvers<Response>();
  const fetchManifest = spyOn(globalThis, "fetch")
    .mockReturnValueOnce(initial.promise)
    .mockReturnValueOnce(retry.promise);
  spyOn(offlineStore, "listOffline").mockResolvedValue([
    { slug: "alpha", archived: false },
  ]);

  const { container } = render(
    <>
      <ArchiveDownloadStatus base={DOWNLOAD_BASE} />
      <ArchiveDownload base={DOWNLOAD_BASE} full no={4} />
      <ArchiveDownload base={DOWNLOAD_BASE} no={4} />
      <ArchiveDownload base={DOWNLOAD_BASE} no={3} />
      <EditionStatus no={4} slugs={issueSlugs} />
    </>
  );
  const archive = within(container);

  expect(archive.getAllByText("Loading archive downloads…")).toHaveLength(1);
  expect(
    await archive.findByText(
      "Issue 4 · 1/3 currently public articles on this device"
    )
  ).toBeTruthy();
  expect(fetchManifest).toHaveBeenCalledTimes(1);
  initial.resolve(new Response(null, { status: 503 }));
  expect(
    await archive.findByRole("button", { name: "Retry downloads" })
  ).toBeTruthy();
  expect(
    archive.getAllByText("Could not load archive downloads.")
  ).toHaveLength(1);
  expect(archive.queryByText("Issue downloads unavailable.")).toBeNull();

  fireEvent.click(archive.getByRole("button", { name: "Retry downloads" }));
  expect(archive.getAllByText("Loading archive downloads…")).toHaveLength(1);
  act(() => window.dispatchEvent(new Event("online")));
  expect(fetchManifest).toHaveBeenCalledTimes(2);
  retry.resolve(Response.json(manifest));

  expect(
    await archive.findByRole("link", { name: "Download issue 4" })
  ).toBeTruthy();
  expect(archive.getByText("Full reader snapshot unavailable.")).toBeTruthy();
  expect(archive.getByText("Issue downloads unavailable.")).toBeTruthy();
  expect(archive.getByText("Public MDX ZIP unavailable.")).toBeTruthy();
  expect(archive.queryByRole("status")).toBeNull();
  expect(
    archive.getByText("Issue 4 · 1/3 currently public articles on this device")
  ).toBeTruthy();
});

test("retries a failed manifest on return to the archive without retrying for new rows", async () => {
  const fetchManifest = spyOn(globalThis, "fetch")
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(Response.json(manifest));
  const archive = (
    <>
      <ArchiveDownloadStatus base={DOWNLOAD_BASE} />
      <ArchiveDownload base={DOWNLOAD_BASE} no={4} />
    </>
  );
  const { rerender, unmount } = render(archive);
  expect(
    await screen.findByText("Could not load archive downloads.")
  ).toBeTruthy();
  rerender(
    <>
      <ArchiveDownloadStatus base={DOWNLOAD_BASE} />
      <ArchiveDownload base={DOWNLOAD_BASE} no={4} />
      <ArchiveDownload base={DOWNLOAD_BASE} no={3} />
    </>
  );
  expect(fetchManifest).toHaveBeenCalledTimes(1);

  unmount();
  render(archive);
  expect(
    await screen.findByRole("link", { name: "Download issue 4" })
  ).toBeTruthy();
  expect(fetchManifest).toHaveBeenCalledTimes(2);
});

test("shows sizes and optional checksums only for validated download URLs", async () => {
  const zip = (no: number, bytes: number) => ({
    bytes,
    name: `howardism-${no}-markdown.zip`,
    sha256: "c".repeat(64),
    url: `${DOWNLOAD_BASE}/content-${no}/howardism-${no}-markdown.zip`,
  });
  const invalid = "d".repeat(64);
  spyOn(globalThis, "fetch").mockResolvedValue(
    Response.json({
      ...manifest,
      releases: [
        {
          ...manifest.releases[0],
          downloads: [
            zip(4, 1_500_000),
            {
              bytes: 200,
              name: "issue-4.howardism",
              sha256: invalid,
              url: "https://github.com/other/blog/releases/download/content-4/issue-4.howardism",
            },
          ],
        },
        {
          ...manifest.releases[1],
          downloads: [
            zip(3, 500),
            {
              bytes: 200,
              name: "issue-3.howardism",
              sha256: invalid,
              url: `${DOWNLOAD_BASE}/content-3/wrong.howardism`,
            },
          ],
        },
      ],
    })
  );

  const { container } = render(
    <>
      <ArchiveDownload base={DOWNLOAD_BASE} local no={4} />
      <ArchiveDownload base={DOWNLOAD_BASE} no={3} showImport />
    </>
  );

  const latest = await screen.findByRole("link", {
    description: "1.5 MB",
    name: "Full Markdown ZIP · Issue 4",
  });
  expect(latest.getAttribute("href")).toBe(zip(4, 1_500_000).url);
  expect(
    screen.getByRole("link", {
      description: "500 B",
      name: "Full Markdown ZIP · Issue 3",
    })
  ).toBeTruthy();
  expect(screen.getAllByRole("link")).toHaveLength(2);
  expect(screen.getAllByText("Issue bundle unavailable.")).toHaveLength(2);
  const details = container.querySelector("details");
  if (!details) {
    throw new Error("Expected checksum details");
  }
  expect(details?.open).toBe(false);
  fireEvent.click(within(details).getByText("SHA-256 checksums"));
  expect(details?.open).toBe(true);
  expect(within(details).getByText(zip(4, 1_500_000).sha256)).toBeTruthy();
  expect(screen.queryByText(invalid)).toBeNull();
});

test("offers Shelf import for a downloadable older issue with no current articles", async () => {
  const url = `${DOWNLOAD_BASE}/content-3/issue-3.howardism`;
  spyOn(globalThis, "fetch").mockResolvedValue(
    Response.json({
      ...manifest,
      releases: [
        manifest.releases[0],
        {
          ...manifest.releases[1],
          new: [],
          downloads: [
            {
              bytes: 10,
              name: "issue-3.howardism",
              sha256: "c".repeat(64),
              url,
            },
          ],
        },
      ],
    })
  );

  render(
    <>
      <ArchiveDownload base={DOWNLOAD_BASE} local no={4} />
      <ArchiveDownload base={DOWNLOAD_BASE} no={3} showImport />
      <ArchiveDownload base={DOWNLOAD_BASE} no={2} showImport />
    </>
  );

  const importLink = await screen.findByRole("link", {
    name: "Import issue 3 on Shelf",
  });
  expect(importLink.getAttribute("href")).toBe("/shelf#offline-reading");
  expect(
    screen.getByRole("link", { name: "Download issue 3" }).getAttribute("href")
  ).toBe(url);
  expect(screen.getByRole("link", { name: "Download issue 4" })).toBeTruthy();
  expect(
    screen.queryByRole("link", { name: "Import issue 4 on Shelf" })
  ).toBeNull();
  expect(screen.getByText("Issue downloads unavailable.")).toBeTruthy();
  expect(
    screen.queryByRole("link", { name: "Import issue 2 on Shelf" })
  ).toBeNull();
});

test("shows saved articles on a signed local export without an edition manifest", async () => {
  const fetchManifest = spyOn(globalThis, "fetch");
  spyOn(offlineStore, "listOffline").mockResolvedValue([
    { slug: "alpha", archived: false },
  ]);

  render(
    <>
      <EditionStatus no={4} slugs={issueSlugs} />
      <ArchiveDownloadStatus base="" />
      <ArchiveDownload base="" full local no={4} />
      <ArchiveDownload base="" local no={4} />
      <ArchiveDownload base="" no={3} showImport />
    </>
  );

  expect(
    await screen.findByText(
      "Issue 4 · 1/3 currently public articles on this device"
    )
  ).toBeTruthy();
  expect(
    screen.getByRole("link", { name: "Download issue 4" }).getAttribute("href")
  ).toBe("/offline/issue-4.howardism");
  expect(
    screen
      .getByRole("link", { name: "Download full archive" })
      .getAttribute("href")
  ).toBe("/offline/howardism-full.howardism");
  expect(screen.getByText("Issue downloads unavailable.")).toBeTruthy();
  expect(
    screen.queryByRole("link", { name: "Import issue 3 on Shelf" })
  ).toBeNull();
  expect(screen.queryByText("SHA-256 checksums")).toBeNull();
  expect(fetchManifest).not.toHaveBeenCalled();
});

test("skips saved counts and offline-store reads for an issue with zero articles", () => {
  const list = spyOn(offlineStore, "listOffline");
  const { container } = render(<EditionStatus no={4} slugs={[]} />);

  expect(container.firstChild).toBeNull();
  expect(list).not.toHaveBeenCalled();
});

test("recovers from an offline-store read failure on the next offline event", async () => {
  const list = spyOn(offlineStore, "listOffline").mockRejectedValue(
    new Error("Cache storage unavailable")
  );
  render(<EditionStatus no={4} slugs={issueSlugs} />);

  expect(
    await screen.findByText("Issue 4 · Offline status unavailable")
  ).toBeTruthy();

  list.mockResolvedValue([]);
  act(() => {
    window.dispatchEvent(new Event(OFFLINE_EVENT));
  });
  expect(
    await screen.findByText(
      "Issue 4 · 0/3 currently public articles on this device"
    )
  ).toBeTruthy();
});

test.each([
  ["online", () => Promise.reject(new Error("Network unavailable"))],
  [OFFLINE_EVENT, () => Promise.reject(new Error("Network unavailable"))],
  ["online", () => Promise.resolve(new Response(null, { status: 404 }))],
  [OFFLINE_EVENT, () => Promise.resolve(Response.json({ schemaVersion: 1 }))],
] as const)(
  "retries remote download discovery on %s without blocking offline status",
  async (event, request) => {
    const fetchManifest = spyOn(globalThis, "fetch")
      .mockImplementationOnce(
        Object.assign((): Promise<Response> => request(), {
          preconnect: globalThis.fetch.preconnect,
        })
      )
      .mockResolvedValueOnce(Response.json(manifest));
    spyOn(offlineStore, "listOffline").mockResolvedValue([]);
    await act(() => {
      render(
        <>
          <EditionStatus no={4} slugs={issueSlugs} />
          <ArchiveDownload base={DOWNLOAD_BASE} no={4} />
        </>
      );
      return Promise.resolve();
    });

    expect(
      await screen.findByText(
        "Issue 4 · 0/3 currently public articles on this device"
      )
    ).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Download issue 4" })).toBeNull();
    act(() => {
      window.dispatchEvent(new Event(event));
      window.dispatchEvent(new Event(event));
    });

    expect(
      await screen.findByRole("link", { name: "Download issue 4" })
    ).toBeTruthy();
    expect(fetchManifest).toHaveBeenCalledTimes(2);
  }
);

test("shows shared unsigned feedback and skips download and saved reads", () => {
  clearSigningKeys();
  const fetchManifest = spyOn(globalThis, "fetch");
  const list = spyOn(offlineStore, "listOffline");
  const { container } = render(
    <>
      <ArchiveDownloadStatus base={DOWNLOAD_BASE} />
      <ArchiveDownload base={DOWNLOAD_BASE} no={4} />
      <ArchiveDownload base={DOWNLOAD_BASE} no={3} />
      <EditionStatus no={4} slugs={issueSlugs} />
    </>
  );
  const archive = within(container);

  expect(
    archive.getAllByText(
      "Downloads and offline saving are unavailable on this version of the site."
    )
  ).toHaveLength(1);
  expect(archive.queryByRole("link")).toBeNull();
  expect(archive.queryByRole("status")).toBeNull();
  expect(fetchManifest).not.toHaveBeenCalled();
  expect(list).not.toHaveBeenCalled();
});
