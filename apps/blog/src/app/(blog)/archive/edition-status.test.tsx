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

import { ArchiveDownload } from "./archives-links";
import { resetEditionManifestCache } from "./edition-manifest";
import { EditionStatus } from "./edition-status";

const originalKeys = { ...offlineKeys };
const UNKNOWN_ISSUE = /Issue 2/u;
const SAVED_STATUS = /saved offline/u;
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

test("shares one manifest request and counts distinct saved articles per issue", async () => {
  const fetchManifest = spyOn(globalThis, "fetch").mockResolvedValue(
    Response.json(manifest)
  );
  const list = spyOn(offlineStore, "listOffline").mockResolvedValue([
    { slug: "alpha", archived: true },
    { slug: "unrelated", archived: false },
  ]);

  const { container } = render(
    <>
      <EditionStatus no={4} />
      <EditionStatus no={3} />
      <EditionStatus no={2} />
      <ArchiveDownload base={DOWNLOAD_BASE} no={4} />
    </>
  );

  const summary = await screen.findByText("Issue 4 · 1/3 saved offline");
  const details = summary.closest("details");
  expect(details?.open).toBe(false);
  fireEvent.click(summary);
  expect(details?.open).toBe(true);
  expect(
    within(details ?? container)
      .getAllByRole("link")
      .map((link) => link.textContent)
  ).toEqual(["beta", "gamma"]);
  expect(
    screen.getByRole("link", { name: "Download issue 4" }).getAttribute("href")
  ).toBe(ISSUE_DOWNLOAD);
  expect(screen.getByRole("link", { name: "gamma" }).getAttribute("href")).toBe(
    "/articles/gamma"
  );
  expect(screen.getByText("Issue 3 · 1/1 saved offline")).toBeTruthy();
  expect(screen.queryByText(UNKNOWN_ISSUE)).toBeNull();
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
  expect(await screen.findByText("Issue 4 · 3/3 saved offline")).toBeTruthy();
  expect(container.querySelector("details")).toBeNull();
  expect(fetchManifest).toHaveBeenCalledTimes(1);
});

test.each([
  ["a failed response", () => new Response(null, { status: 404 })],
  ["an invalid manifest", () => Response.json({ schemaVersion: 1 })],
])("shows unavailable status for %s", async (_name, response) => {
  spyOn(globalThis, "fetch").mockResolvedValue(response());
  spyOn(offlineStore, "listOffline").mockResolvedValue([]);

  render(<EditionStatus no={4} />);

  expect(
    await screen.findByText("Issue 4 · Offline status unavailable")
  ).toBeTruthy();
  expect(screen.queryByText(SAVED_STATUS)).toBeNull();
});

test("recovers from an offline-store read failure on the next offline event", async () => {
  spyOn(globalThis, "fetch").mockResolvedValue(Response.json(manifest));
  const list = spyOn(offlineStore, "listOffline").mockRejectedValue(
    new Error("Cache storage unavailable")
  );
  render(<EditionStatus no={4} />);

  expect(
    await screen.findByText("Issue 4 · Offline status unavailable")
  ).toBeTruthy();

  list.mockResolvedValue([]);
  act(() => {
    window.dispatchEvent(new Event(OFFLINE_EVENT));
  });
  expect(await screen.findByText("Issue 4 · 0/3 saved offline")).toBeTruthy();
});

test.each(["online", OFFLINE_EVENT])(
  "retries a failed manifest request on %s while the archive stays mounted",
  async (event) => {
    const fetchManifest = spyOn(globalThis, "fetch")
      .mockRejectedValueOnce(new Error("Network unavailable"))
      .mockResolvedValueOnce(Response.json(manifest));
    spyOn(offlineStore, "listOffline").mockResolvedValue([]);
    render(
      <>
        <EditionStatus no={4} />
        <EditionStatus no={3} />
      </>
    );

    expect(
      await screen.findByText("Issue 4 · Offline status unavailable")
    ).toBeTruthy();
    act(() => {
      window.dispatchEvent(new Event(event));
      window.dispatchEvent(new Event(event));
    });

    expect(await screen.findByText("Issue 4 · 0/3 saved offline")).toBeTruthy();
    expect(screen.getByText("Issue 3 · 0/1 saved offline")).toBeTruthy();
    expect(fetchManifest).toHaveBeenCalledTimes(2);
  }
);

test("hides offline status and skips reads on unsigned builds", () => {
  clearSigningKeys();
  const fetchManifest = spyOn(globalThis, "fetch");
  const list = spyOn(offlineStore, "listOffline");
  const { container } = render(<EditionStatus no={4} />);

  expect(container.firstChild).toBeNull();
  expect(fetchManifest).not.toHaveBeenCalled();
  expect(list).not.toHaveBeenCalled();
});
