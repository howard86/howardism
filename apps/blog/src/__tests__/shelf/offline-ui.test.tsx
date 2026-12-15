import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  mock,
  spyOn,
} from "bun:test";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";

import { ArchiveDownload } from "@/app/(blog)/archive/archives-links";
import { resetEditionManifestCache } from "@/app/(blog)/archive/edition-manifest";
import { ShelfOffline } from "@/app/(blog)/shelf/shelf-offline";
import { SaveOfflineButton } from "@/components/offline-actions";
import { offlineKeys } from "@/lib/offline-keys";
import * as offlineStore from "@/lib/offline-store";
import {
  OFFLINE_EVENT,
  OFFLINE_PROGRESS,
  OFFLINE_WORKER_PATH,
} from "@/lib/offline-worker";
import { resetReadingStoreCache } from "@/lib/reading-store";
import { resetShelfManifestCache } from "@/lib/shelf-manifest";

const keys = { ...offlineKeys };
const previousStorage = Object.getOwnPropertyDescriptor(navigator, "storage");
const previousServiceWorker = Object.getOwnPropertyDescriptor(
  navigator,
  "serviceWorker"
);
const previousCrypto = Object.getOwnPropertyDescriptor(window, "crypto");
const previousFetch = globalThis.fetch;
const originalUrl = window.location.href;
const { happyDOM } = window as unknown as {
  happyDOM: { setURL: (url: string) => void };
};

beforeEach(() => happyDOM.setURL("https://reader.example/"));

function enableOffline(controlled = true) {
  offlineKeys["ui-test"] = "test-key";
  const workers = Object.assign(new EventTarget(), {
    controller: controlled
      ? {
          postMessage: mock(),
          scriptURL: new URL(OFFLINE_WORKER_PATH, location.origin).href,
        }
      : null,
  });
  Object.defineProperty(navigator, "serviceWorker", {
    configurable: true,
    value: workers,
  });
  return workers;
}

afterEach(() => {
  cleanup();
  happyDOM.setURL(originalUrl);
  mock.restore();
  globalThis.fetch = previousFetch;
  if (previousStorage) {
    Object.defineProperty(navigator, "storage", previousStorage);
  } else {
    Reflect.deleteProperty(navigator, "storage");
  }
  if (previousServiceWorker) {
    Object.defineProperty(navigator, "serviceWorker", previousServiceWorker);
  } else {
    Reflect.deleteProperty(navigator, "serviceWorker");
  }
  if (previousCrypto) {
    Object.defineProperty(window, "crypto", previousCrypto);
  } else {
    Reflect.deleteProperty(window, "crypto");
  }
  for (const key of Object.keys(offlineKeys)) {
    delete offlineKeys[key];
  }
  Object.assign(offlineKeys, keys);
  localStorage.clear();
  resetReadingStoreCache();
  resetShelfManifestCache();
  resetEditionManifestCache();
});

describe("offline reading UI", () => {
  it("hides save controls and bundle links without signing keys", () => {
    for (const key of Object.keys(offlineKeys)) {
      delete offlineKeys[key];
    }
    render(
      <>
        <SaveOfflineButton slug="alpha" />
        <SaveOfflineButton slugs={["alpha", "beta"]} />
        <ArchiveDownload full local no={18} />
      </>
    );
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("requests persistence and saves an individual article from its button", async () => {
    enableOffline();
    const persist = mock(() => Promise.reject(new Error("Storage denied")));
    Object.defineProperty(navigator, "storage", {
      configurable: true,
      value: { persist },
    });
    const save = spyOn(offlineStore, "saveOffline").mockResolvedValue({});
    render(<SaveOfflineButton slug="alpha" />);

    fireEvent.click(screen.getByRole("button", { name: "Save offline" }));

    expect(await screen.findByText("Article saved offline.")).toBeTruthy();
    expect(persist).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith("alpha");
  });

  it("waits for the offline worker to control the page before saving", async () => {
    const workers = enableOffline(false);
    const save = spyOn(offlineStore, "saveOffline").mockResolvedValue({});
    render(<SaveOfflineButton slug="alpha" />);

    const button = screen.getByRole<HTMLButtonElement>("button", {
      name: "Save offline",
    });
    expect(button.disabled).toBe(true);
    fireEvent.click(button);
    expect(save).not.toHaveBeenCalled();
    expect(screen.queryByText("Article saved offline.")).toBeNull();

    act(() => {
      workers.controller = {
        postMessage: mock(),
        scriptURL: new URL(OFFLINE_WORKER_PATH, location.origin).href,
      };
      workers.dispatchEvent(new Event("controllerchange"));
    });
    expect(button.disabled).toBe(false);
    fireEvent.click(button);
    expect(await screen.findByText("Article saved offline.")).toBeTruthy();
    expect(save).toHaveBeenCalledWith("alpha");
  });

  it("saves release slugs and links to the issue, Markdown and full downloads", async () => {
    enableOffline();
    const save = spyOn(offlineStore, "saveOfflineMany").mockResolvedValue({});
    render(
      <>
        <SaveOfflineButton slugs={["alpha", "beta"]} />
        <ArchiveDownload full local no={18} />
        <ArchiveDownload local no={18} />
      </>
    );

    fireEvent.click(screen.getByRole("button", { name: "Save offline" }));

    expect(
      await screen.findByText("This release is saved offline.")
    ).toBeTruthy();
    expect(save).toHaveBeenCalledWith(["alpha", "beta"]);
    expect(screen.getAllByRole("link")).toHaveLength(3);
    expect(
      screen
        .getByRole("link", { name: "Download issue 18" })
        .getAttribute("href")
    ).toBe("/offline/issue-18.howardism");
    expect(
      screen
        .getByRole("link", { name: "Full Markdown ZIP · Issue 18" })
        .getAttribute("href")
    ).toBe("/offline/howardism-18-markdown.zip");
    expect(
      screen
        .getByRole("link", { name: "Download full archive" })
        .getAttribute("href")
    ).toBe("/offline/howardism-full.howardism");
  });

  it("uses deployed download URLs and hides unavailable signed bundles", async () => {
    enableOffline();
    const base = "https://github.com/owner/blog/releases/download";
    const sha256 = "f".repeat(64);
    const download = (tag: string, name: string) => ({
      name,
      url: `${base}/${tag}/${name}`,
      bytes: 100,
      sha256,
    });
    const latest = download("content-18-400-2", "howardism-full.howardism");
    const older = download("content-17-390-1", "howardism-17-markdown.zip");
    globalThis.fetch = mock(() =>
      Promise.resolve(
        Response.json({
          schemaVersion: 1,
          current: {
            no: 18,
            releaseSha256: sha256,
            counts: { en: 1, "zh-TW": 0, images: 1 },
          },
          releases: [
            {
              no: 17,
              date: "2026-10-01",
              new: [],
              revised: [],
              downloads: [older],
            },
            {
              no: 18,
              date: "2026-11-01",
              new: [],
              revised: [],
              downloads: [latest],
            },
          ],
        })
      )
    ) as unknown as typeof fetch;
    render(
      <>
        <ArchiveDownload base={base} no={17} />
        <ArchiveDownload base={base} local no={18} />
        <ArchiveDownload base={base} full local no={18} />
      </>
    );

    expect(
      (
        await screen.findByRole("link", { name: "Download full archive" })
      ).getAttribute("href")
    ).toBe(latest.url);
    expect(
      screen
        .getByRole("link", { name: "Full Markdown ZIP · Issue 17" })
        .getAttribute("href")
    ).toBe(older.url);
    expect(
      screen.queryByRole("link", { name: "Download issue 17" })
    ).toBeNull();
    expect(
      screen.queryByRole("link", { name: "Download issue 18" })
    ).toBeNull();
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
  });

  it("disables save, import and export when SubtleCrypto is unavailable", () => {
    enableOffline();
    Object.defineProperty(window, "crypto", { configurable: true, value: {} });
    const list = spyOn(offlineStore, "listOffline");
    render(
      <>
        <SaveOfflineButton slug="alpha" />
        <ShelfOffline trailingSlash />
      </>
    );
    expect(
      screen.getByRole<HTMLButtonElement>("button", { name: "Save offline" })
        .disabled
    ).toBe(true);
    expect(
      screen.getByRole<HTMLButtonElement>("button", { name: "Export shelf" })
        .disabled
    ).toBe(true);
    expect(
      screen.getByRole<HTMLInputElement>("checkbox", {
        name: "Include reading history",
      }).disabled
    ).toBe(true);
    expect(
      screen.getByLabelText<HTMLInputElement>("Import .howardism").disabled
    ).toBe(true);
    expect(list).not.toHaveBeenCalled();
  });

  it("filters offline copies by title or slug and clears an empty search", async () => {
    enableOffline();
    const entries = [
      { slug: "alpha", archived: false, title: "First article" },
      { slug: "beta", archived: false, title: "Second article" },
    ];
    spyOn(offlineStore, "listOffline").mockResolvedValue(entries);
    spyOn(globalThis, "fetch").mockResolvedValue(Response.json(entries));
    render(<ShelfOffline trailingSlash />);
    expect(await screen.findByText("2 articles on this device")).toBeTruthy();
    expect(await screen.findByText("First article")).toBeTruthy();
    const input = screen.getByRole("searchbox", {
      name: "Search offline articles",
    });
    fireEvent.change(input, { target: { value: " FIRST " } });
    expect(screen.queryByText("Second article")).toBeNull();
    fireEvent.change(input, { target: { value: "beta" } });
    expect(screen.getByText("Second article")).toBeTruthy();
    expect(screen.queryByText("First article")).toBeNull();
    fireEvent.change(input, { target: { value: "missing" } });
    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
    expect(screen.getByText("First article")).toBeTruthy();
    expect(screen.getByText("Second article")).toBeTruthy();
  });

  it("imports a bundle, refreshes archived links on sync, and exports history only when included", async () => {
    globalThis.fetch = mock(() =>
      Promise.resolve(Response.json([]))
    ) as unknown as typeof fetch;
    const list = spyOn(offlineStore, "listOffline").mockResolvedValue([]);
    const imported = spyOn(offlineStore, "importOffline").mockResolvedValue({
      history: [{ slug: "alpha", lastReadAt: 30, pct: 0.5 }],
      updated: 1,
    });
    const exported = spyOn(offlineStore, "exportOffline").mockResolvedValue(
      new Blob(["bundle"])
    );
    const clickDownload = spyOn(
      HTMLAnchorElement.prototype,
      "click"
    ).mockImplementation(() => undefined);
    render(<ShelfOffline trailingSlash />);
    expect(
      await screen.findByText("No articles saved offline yet.")
    ).toBeTruthy();
    expect(
      screen.getByRole("link", { name: "release archive" }).getAttribute("href")
    ).toBe("/archive#downloads");
    expect(
      screen.getByRole<HTMLButtonElement>("button", { name: "Export shelf" })
        .disabled
    ).toBe(true);
    const includeHistory = screen.getByRole<HTMLInputElement>("checkbox", {
      name: "Include reading history",
      description:
        "Reading history includes which articles you read, when you first and last read them, and how far you got.",
    });
    expect(includeHistory.checked).toBe(true);

    expect(
      screen.getByRole("region", { name: "Offline reading" }).getAttribute("id")
    ).toBe("offline-reading");
    const file = new File(["bundle"], "shelf.howardism");
    fireEvent.change(screen.getByLabelText("Import .howardism"), {
      target: { files: [file] },
    });
    expect(await screen.findByText("1 offline article updated.")).toBeTruthy();
    expect(imported).toHaveBeenCalledWith(file);

    list.mockResolvedValue([{ slug: "alpha", archived: true }]);
    act(() => {
      window.dispatchEvent(
        new CustomEvent(OFFLINE_EVENT, { detail: { updated: 2 } })
      );
    });
    const archivedLink = await screen.findByRole("link", { name: "alpha" });
    expect(archivedLink.getAttribute("href")).toBe("/articles/alpha/");
    expect(screen.getByText("archived")).toBeTruthy();
    expect(screen.getByText("2 offline articles updated.")).toBeTruthy();

    const exportButton = screen.getByRole("button", { name: "Export shelf" });
    fireEvent.click(exportButton);
    await waitFor(() => expect(clickDownload).toHaveBeenCalledTimes(1));
    expect(exported).toHaveBeenCalledWith([
      { slug: "alpha", firstReadAt: 30, lastReadAt: 30, pct: 0.5 },
    ]);

    fireEvent.click(includeHistory);
    expect(includeHistory.checked).toBe(false);
    fireEvent.click(exportButton);
    await waitFor(() => expect(clickDownload).toHaveBeenCalledTimes(2));
    expect(exported).toHaveBeenLastCalledWith([]);
  });

  it("clears the Data Saver pause when keep-all is disabled", async () => {
    enableOffline();
    spyOn(offlineStore, "listOffline").mockResolvedValue([]);
    const policy = spyOn(offlineStore, "getOfflinePolicy").mockResolvedValue({
      keepAll: true,
    });
    const set = spyOn(offlineStore, "setKeepAll").mockResolvedValue();
    render(<ShelfOffline trailingSlash />);

    const toggle = await screen.findByRole<HTMLInputElement>("checkbox", {
      name: "Keep every issue on this device",
      description:
        "New issues download automatically. Remove an article to keep it off this device.",
    });
    await waitFor(() => expect(toggle.checked).toBe(true));

    act(() => {
      window.dispatchEvent(
        new CustomEvent(OFFLINE_EVENT, { detail: { paused: true, updated: 0 } })
      );
    });
    expect(screen.getByText("Paused: Data Saver is on.")).toBeTruthy();
    policy.mockResolvedValue({ keepAll: false });
    fireEvent.click(toggle);
    await waitFor(() => expect(set).toHaveBeenCalledWith(false));
    await waitFor(() => expect(toggle.checked).toBe(false));
    expect(screen.queryByText("Paused: Data Saver is on.")).toBeNull();
  });

  it("requests sync and adds a notice when a save or import enables keep-all", async () => {
    const { controller } = enableOffline();
    spyOn(offlineStore, "saveOffline").mockResolvedValue({
      keepAllEnabled: true,
    });
    spyOn(offlineStore, "listOffline").mockResolvedValue([]);
    spyOn(offlineStore, "importOffline").mockResolvedValue({
      history: [],
      keepAllEnabled: true,
      updated: 2,
    });
    const notice =
      "New issues will be kept on this device. Change this on Shelf.";
    const { unmount } = render(<SaveOfflineButton slug="alpha" />);
    fireEvent.click(screen.getByRole("button", { name: "Save offline" }));
    expect(
      await screen.findByText(`Article saved offline. ${notice}`)
    ).toBeTruthy();
    expect(controller?.postMessage).toHaveBeenCalledTimes(1);
    expect(controller?.postMessage).toHaveBeenCalledWith({
      type: "refresh",
      afterCurrent: true,
    });
    controller?.postMessage.mockClear();
    unmount();

    render(<ShelfOffline trailingSlash />);
    fireEvent.change(screen.getByLabelText("Import .howardism"), {
      target: { files: [new File(["bundle"], "shelf.howardism")] },
    });
    expect(
      await screen.findByText(`2 offline articles updated. ${notice}`)
    ).toBeTruthy();
    expect(controller?.postMessage).toHaveBeenCalledTimes(1);
    expect(controller?.postMessage).toHaveBeenCalledWith({
      type: "refresh",
      afterCurrent: true,
    });
  });

  it("removes an offline article and shows progress and a Data Saver pause", async () => {
    enableOffline();
    const list = spyOn(offlineStore, "listOffline").mockResolvedValue([
      { slug: "alpha", archived: false },
    ]);
    spyOn(offlineStore, "getOfflinePolicy").mockResolvedValue({
      keepAll: true,
    });
    const remove = spyOn(offlineStore, "removeOffline")
      .mockRejectedValueOnce(new Error("Storage unavailable"))
      .mockResolvedValue();
    globalThis.fetch = mock(() =>
      Promise.resolve(Response.json([]))
    ) as unknown as typeof fetch;
    render(<ShelfOffline trailingSlash />);
    await screen.findByRole("link", { name: "alpha" });

    act(() => {
      window.dispatchEvent(
        new CustomEvent(OFFLINE_PROGRESS, { detail: { done: 25, total: 100 } })
      );
    });
    expect(screen.getByText("25%")).toBeTruthy();
    expect(screen.getByRole("progressbar").getAttribute("max")).toBe("100");
    act(() => {
      window.dispatchEvent(
        new CustomEvent(OFFLINE_EVENT, {
          detail: { paused: true, updated: 0 },
        })
      );
    });
    expect(screen.queryByText("25%")).toBeNull();
    expect(screen.getByText("Paused: Data Saver is on.")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Remove alpha" }));
    expect(
      await screen.findByText("Could not remove this article. Try again.")
    ).toBeTruthy();
    expect(
      screen.getByRole<HTMLButtonElement>("button", { name: "Remove alpha" })
        .disabled
    ).toBe(false);
    list.mockResolvedValue([]);
    fireEvent.click(screen.getByRole("button", { name: "Remove alpha" }));
    await waitFor(() => expect(remove).toHaveBeenCalledWith(["alpha"]));
    expect(
      await screen.findByText("No articles saved offline yet.")
    ).toBeTruthy();
  });

  it.each([
    [
      "Invalid offline manifest signature",
      "Invalid offline signature. Download a fresh bundle from Howardism.",
    ],
    [
      "Unknown offline signing key: attacker-controlled",
      "Unknown offline signing key. Download a current bundle from Howardism.",
    ],
    [
      "Invalid offline object: attacker-controlled",
      "Damaged or incomplete article data. Download a fresh bundle and try again.",
    ],
  ])("shows an actionable import failure for %s", async (error, feedback) => {
    spyOn(offlineStore, "listOffline").mockResolvedValue([]);
    spyOn(offlineStore, "importOffline").mockRejectedValue(new Error(error));
    render(<ShelfOffline trailingSlash />);

    fireEvent.change(screen.getByLabelText("Import .howardism"), {
      target: { files: [new File(["bundle"], "shelf.howardism")] },
    });

    expect(await screen.findByText(feedback)).toBeTruthy();
    expect(
      screen.queryByText("attacker-controlled", { exact: false })
    ).toBeNull();
  });
});
