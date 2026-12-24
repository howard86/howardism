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
  within,
} from "@testing-library/react";

import { ArchiveDownload } from "@/app/(blog)/archive/archives-links";
import { ClearReadingData } from "@/app/(blog)/shelf/clear-reading-data";
import { ShelfOffline, shelfFilename } from "@/app/(blog)/shelf/shelf-offline";
import {
  importOfflineBundle,
  offlineImportError,
  SaveOfflineButton,
} from "@/components/offline-actions";
import { offlineKeys } from "@/lib/offline-keys";
import { resetStorageStatus } from "@/lib/offline-storage-status";
import * as offlineStore from "@/lib/offline-store";
import {
  OFFLINE_EVENT,
  OFFLINE_PROGRESS,
  OFFLINE_WORKER_PATH,
} from "@/lib/offline-worker";
import {
  registerOfflineWorker,
  resetOfflineWorkerSetup,
} from "@/lib/offline-worker-setup";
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
const sizeLabel = /^Article data before compression:/u;
const readingClearKey = "howardism:reading-cleared";
const { happyDOM } = window as unknown as {
  happyDOM: { setURL: (url: string) => void };
};

beforeEach(() => happyDOM.setURL("https://reader.example/"));

function summary(counts: {
  archived?: string[];
  history?: number;
  saved?: number;
  willEnableKeepAll?: boolean;
}) {
  return {
    archived: counts.archived ?? [],
    articles: {
      new: ["alpha", "beta"],
      skipped: ["gamma"],
      updated: ["delta"],
    },
    bytes: 1536,
    history: counts.history ?? 0,
    progress: 0,
    restored: [],
    saved: counts.saved ?? 0,
    scopes: ["issue:18", "site"],
    willEnableKeepAll: counts.willEnableKeepAll ?? false,
  };
}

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

function registerWorker(
  workers: EventTarget,
  register: () => Promise<unknown>
): Promise<void> {
  return registerOfflineWorker(
    Object.assign(workers, { register }) as unknown as ServiceWorkerContainer
  );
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
  resetStorageStatus();
  resetOfflineWorkerSetup();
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

  it("shows a progress line, not the unavailable notice, while the worker installs", async () => {
    const workers = enableOffline(false);
    const worker = Object.assign(new EventTarget(), { state: "installing" });
    const setup = registerWorker(workers, () =>
      Promise.resolve({ installing: worker })
    );
    const { container } = render(<SaveOfflineButton slug="alpha" />);
    await act(() => setup);

    const button = screen.getByRole<HTMLButtonElement>("button", {
      name: "Save offline",
    });
    const status = within(container).getByRole("status");
    expect(button.disabled).toBe(true);
    expect(status.textContent).toBe("Preparing the offline reader…");

    act(() => {
      workers.controller = {
        postMessage: mock(),
        scriptURL: new URL(OFFLINE_WORKER_PATH, location.origin).href,
      };
      workers.dispatchEvent(new Event("controllerchange"));
      worker.state = "activated";
      worker.dispatchEvent(new Event("statechange"));
    });
    expect(button.disabled).toBe(false);
    expect(status.textContent).toBe("");
  });

  it.each([
    [
      "the install fails",
      () => {
        const worker = Object.assign(new EventTarget(), {
          state: "installing",
        });
        queueMicrotask(() => {
          worker.state = "redundant";
          worker.dispatchEvent(new Event("statechange"));
        });
        return Promise.resolve({ installing: worker });
      },
    ],
    ["registration is rejected", () => Promise.reject(new Error("Blocked"))],
    [
      "an active worker does not control the page",
      () =>
        Promise.resolve({
          active: Object.assign(new EventTarget(), { state: "activated" }),
        }),
    ],
  ])("says the offline reader is unavailable when %s", async (_, register) => {
    const setup = registerWorker(enableOffline(false), register).catch(
      () => undefined
    );
    const { container } = render(<SaveOfflineButton slug="alpha" />);
    const status = within(container).getByRole("status");
    expect(status.textContent).toBe("Preparing the offline reader…");

    await act(() => setup);

    expect(status.textContent).toBe(
      "Offline reader is unavailable on this page. Reload while online and try again."
    );
    expect(
      screen.getByRole<HTMLButtonElement>("button", { name: "Save offline" })
        .disabled
    ).toBe(true);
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
    globalThis.fetch = mock(() =>
      Promise.resolve(Response.json(entries))
    ) as unknown as typeof fetch;
    render(<ShelfOffline trailingSlash />);
    expect(await screen.findByText("2 articles")).toBeTruthy();
    expect(
      await screen.findByRole("link", { name: "First article" })
    ).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Other" })).toBeNull();
    const input = screen.getByRole("searchbox", {
      name: "Search offline articles",
    });
    fireEvent.change(input, { target: { value: " FIRST " } });
    expect(screen.queryByRole("link", { name: "Second article" })).toBeNull();
    fireEvent.change(input, { target: { value: "beta" } });
    expect(screen.getByRole("link", { name: "Second article" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: "First article" })).toBeNull();
    fireEvent.change(input, { target: { value: "missing" } });
    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
    expect(screen.getByRole("link", { name: "First article" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Second article" })).toBeTruthy();
  });

  it("explains why export stays disabled with no offline articles", async () => {
    spyOn(offlineStore, "listOffline").mockResolvedValue([]);
    render(<ShelfOffline trailingSlash />);
    expect(
      await screen.findByText(
        "Save at least one article offline first. Reading data can only be exported alongside offline articles."
      )
    ).toBeTruthy();
    expect(
      screen.getByRole<HTMLButtonElement>("button", { name: "Export shelf" })
        .disabled
    ).toBe(true);
  });

  it("imports a bundle after a preview, refreshes archived links on sync, and exports reading state only when ticked", async () => {
    globalThis.fetch = mock(() =>
      Promise.resolve(Response.json([]))
    ) as unknown as typeof fetch;
    const list = spyOn(offlineStore, "listOffline").mockResolvedValue([]);
    spyOn(offlineStore, "estimateExport").mockResolvedValue(2048);
    const inspected = spyOn(offlineStore, "inspectOffline").mockResolvedValue(
      summary({ history: 1 })
    );
    const imported = spyOn(offlineStore, "importOffline").mockResolvedValue({
      history: [{ slug: "alpha", firstReadAt: 30, lastReadAt: 30, pct: 0.5 }],
      updated: 1,
    });
    const exported = spyOn(offlineStore, "exportOffline").mockResolvedValue(
      new Blob(["bundle"])
    );
    const downloads: string[] = [];
    const clickDownload = spyOn(
      HTMLAnchorElement.prototype,
      "click"
    ).mockImplementation(function click(this: HTMLAnchorElement) {
      downloads.push(this.download);
    });
    render(<ShelfOffline trailingSlash />);
    expect(
      await screen.findByText(
        "No articles saved offline yet. Save an article or a whole issue offline to keep a copy in this browser."
      )
    ).toBeTruthy();
    expect(
      screen.getByRole("link", { name: "release archive" }).getAttribute("href")
    ).toBe("/archive#downloads");
    expect(
      screen.getByRole<HTMLButtonElement>("button", { name: "Export shelf" })
        .disabled
    ).toBe(true);
    for (const [name, description] of [
      [
        "Include reading history",
        "Shares which articles you read, when you first and last read them, and how far you got.",
      ],
      [
        "Include saved list",
        "Shares the articles you saved for later and when you saved them.",
      ],
      [
        "Include reading position",
        "Shares where you stopped in each article you were reading.",
      ],
    ] as const) {
      expect(
        screen.getByRole<HTMLInputElement>("checkbox", { name, description })
          .checked
      ).toBe(false);
    }

    expect(
      screen.getByRole("region", { name: "Offline reading" }).getAttribute("id")
    ).toBe("offline-reading");
    const file = new File(["bundle"], "shelf.howardism");
    const input = screen.getByLabelText<HTMLInputElement>("Import .howardism");
    expect(input.accept).toBe(
      ".howardism,application/gzip,application/x-gzip,application/octet-stream"
    );
    fireEvent.change(input, { target: { files: [file] } });
    expect(await screen.findByText("New articles: 2")).toBeTruthy();
    expect(inspected).toHaveBeenCalledWith(file);
    expect(imported).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Import" }));
    expect(
      await screen.findByText(
        "1 offline article updated. Added 1 reading history entry."
      )
    ).toBeTruthy();
    expect(imported).toHaveBeenCalledWith(file, { allowKeepAll: false });
    expect(screen.queryByRole("group", { name: "Import preview" })).toBeNull();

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
    expect(
      await screen.findByText("Article data before compression: 2.0 KB")
    ).toBeTruthy();

    const exportButton = screen.getByRole("button", { name: "Export shelf" });
    fireEvent.click(exportButton);
    await waitFor(() => expect(clickDownload).toHaveBeenCalledTimes(1));
    expect(exported).toHaveBeenCalledWith({ extras: {} });
    expect(downloads).toEqual([shelfFilename()]);

    for (const name of [
      "Include reading history",
      "Include saved list",
      "Include reading position",
    ]) {
      fireEvent.click(screen.getByRole("checkbox", { name }));
    }
    fireEvent.click(exportButton);
    await waitFor(() => expect(clickDownload).toHaveBeenCalledTimes(2));
    expect(exported).toHaveBeenLastCalledWith({
      extras: {
        history: [{ slug: "alpha", firstReadAt: 30, lastReadAt: 30, pct: 0.5 }],
        progress: {},
        saved: [],
      },
    });
  });

  it("leaves everything unchanged when a preview is cancelled", async () => {
    spyOn(offlineStore, "listOffline").mockResolvedValue([]);
    spyOn(offlineStore, "inspectOffline").mockResolvedValue(
      summary({ archived: ["older"], saved: 3 })
    );
    const imported = spyOn(offlineStore, "importOffline");
    render(<ShelfOffline trailingSlash />);

    fireEvent.change(screen.getByLabelText("Import .howardism"), {
      target: { files: [new File(["bundle"], "shelf.howardism")] },
    });
    const preview = await screen.findByRole("group", {
      name: "Import preview",
    });
    expect(preview.textContent).toContain("New articles: 2");
    expect(preview.textContent).toContain("Updated articles: 1");
    expect(preview.textContent).toContain("Skipped, older or unchanged: 1");
    expect(preview.textContent).toContain(
      "Existing articles marked archived: 1"
    );
    expect(preview.textContent).toContain("Signed manifests: issue 18, site");
    expect(preview.textContent).toContain("File size: 1.5 KB");
    expect(preview.textContent).toContain("Reading history: not included");
    expect(preview.textContent).toContain("Saved list: 3");

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("group", { name: "Import preview" })).toBeNull();
    expect(imported).not.toHaveBeenCalled();
    expect(localStorage.length).toBe(0);
  });

  it("previews a file dropped on the import area", async () => {
    spyOn(offlineStore, "listOffline").mockResolvedValue([]);
    const inspected = spyOn(offlineStore, "inspectOffline").mockResolvedValue(
      summary({})
    );
    render(<ShelfOffline trailingSlash />);
    const file = new File(["bundle"], "shelf.howardism");

    fireEvent.drop(screen.getByText("Import .howardism"), {
      dataTransfer: { files: [file] },
    });

    expect(await screen.findByText("New articles: 2")).toBeTruthy();
    expect(inspected).toHaveBeenCalledWith(file);
  });

  it("keeps launched bundles in order through preview and import", async () => {
    type Consume = (params: {
      files: { getFile: () => Promise<File>; name: string }[];
    }) => void;
    let consume: Consume | undefined;
    Object.defineProperty(window, "launchQueue", {
      configurable: true,
      value: {
        setConsumer(next: Consume) {
          consume = next;
        },
      },
    });
    const first = new File(["a"], "first.howardism");
    const second = new File(["b"], "second.howardism");
    const third = new File(["c"], "third.howardism");
    const fourth = new File(["d"], "fourth.howardism");
    const inspection =
      Promise.withResolvers<offlineStore.OfflineBundleSummary>();
    const importing = Promise.withResolvers<offlineStore.ImportedOffline>();
    spyOn(offlineStore, "listOffline").mockResolvedValue([]);
    const inspected = spyOn(offlineStore, "inspectOffline")
      .mockReturnValueOnce(inspection.promise)
      .mockResolvedValueOnce(summary({ saved: 2 }))
      .mockRejectedValueOnce(new Error("Invalid reader bundle history"))
      .mockResolvedValue(summary({ saved: 2 }));
    const imported = spyOn(offlineStore, "importOffline").mockReturnValue(
      importing.promise
    );
    const { unmount } = render(<ShelfOffline trailingSlash />);
    const launch = (file: File) =>
      act(() => {
        consume?.({
          files: [{ getFile: () => Promise.resolve(file), name: file.name }],
        });
      });
    try {
      launch(first);
      await waitFor(() => expect(inspected).toHaveBeenCalledWith(first));
      launch(second);
      expect(inspected).toHaveBeenCalledTimes(1);
      inspection.resolve(summary({ saved: 1 }));
      expect(await screen.findByText("Saved list: 1")).toBeTruthy();
      fireEvent.click(screen.getByRole("button", { name: "Import" }));
      expect(imported).toHaveBeenCalledWith(first, { allowKeepAll: false });
      launch(third);
      launch(fourth);
      expect(inspected).toHaveBeenCalledTimes(1);
      expect(
        screen.getByLabelText<HTMLInputElement>("Import .howardism").disabled
      ).toBe(true);
      importing.resolve({ updated: 1 });
      expect(await screen.findByText("Saved list: 2")).toBeTruthy();
      expect(inspected).toHaveBeenLastCalledWith(second);
      fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
      const error = await screen.findByRole("alert");
      expect(error.textContent).toContain("third.howardism");
      expect(error.textContent).toContain("reading history is invalid");
      expect(inspected).toHaveBeenLastCalledWith(third);
      fireEvent.click(
        screen.getByRole("button", { name: "Dismiss file error" })
      );
      await waitFor(() => expect(inspected).toHaveBeenLastCalledWith(fourth));
      expect(screen.queryByRole("alert")).toBeNull();
      expect(imported).toHaveBeenCalledTimes(1);
    } finally {
      unmount();
      Reflect.deleteProperty(window, "launchQueue");
    }
  });

  it("shows saved articles while the size estimate is pending", async () => {
    const estimate = Promise.withResolvers<number>();
    spyOn(offlineStore, "listOffline").mockResolvedValue([
      { slug: "alpha", archived: false },
    ]);
    spyOn(globalThis, "fetch").mockResolvedValue(Response.json([]));
    spyOn(offlineStore, "estimateExport").mockReturnValue(estimate.promise);
    render(<ShelfOffline trailingSlash />);
    expect(await screen.findByRole("link", { name: "alpha" })).toBeTruthy();
    expect(screen.queryByText(sizeLabel)).toBeNull();
    estimate.resolve(1024);
    expect(
      await screen.findByText("Article data before compression: 1.0 KB")
    ).toBeTruthy();
  });

  it("exports only ticked articles and names the file by local date", async () => {
    const entries = [
      { slug: "alpha", archived: false },
      { slug: "beta", archived: false },
    ];
    const list = spyOn(offlineStore, "listOffline").mockResolvedValue(entries);
    spyOn(offlineStore, "removeOffline").mockImplementation(() => {
      list.mockResolvedValue(entries.slice(0, 1));
      return Promise.resolve();
    });
    spyOn(globalThis, "fetch").mockResolvedValue(Response.json([]));
    const estimate = spyOn(offlineStore, "estimateExport").mockResolvedValue(
      3 * 1024 * 1024
    );
    const exported = spyOn(offlineStore, "exportOffline").mockResolvedValue(
      new Blob(["bundle"])
    );
    spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(
      () => undefined
    );
    render(<ShelfOffline trailingSlash />);
    expect(
      await screen.findByText("Article data before compression: 3.0 MB")
    ).toBeTruthy();

    estimate.mockResolvedValue(1024);
    fireEvent.click(screen.getByRole("checkbox", { name: "beta" }));
    expect(
      await screen.findByText("Article data before compression: 1.0 KB")
    ).toBeTruthy();
    expect(estimate).toHaveBeenLastCalledWith(["alpha"]);
    fireEvent.click(screen.getByRole("button", { name: "Export shelf" }));
    await waitFor(() => expect(exported).toHaveBeenCalledTimes(1));
    expect(exported).toHaveBeenCalledWith({ extras: {}, slugs: ["alpha"] });
    expect(shelfFilename(new Date(2026, 0, 5, 23, 59))).toBe(
      "howardism-shelf-2026-01-05.howardism"
    );
    fireEvent.click(screen.getByRole("button", { name: "Remove beta" }));
    expect(await screen.findByText("Choose articles (1 of 1)")).toBeTruthy();
  });

  it("shares the prepared file synchronously from a separate click", async () => {
    spyOn(offlineStore, "listOffline").mockResolvedValue([
      { slug: "alpha", archived: false },
    ]);
    spyOn(globalThis, "fetch").mockResolvedValue(Response.json([]));
    const bundle = Promise.withResolvers<Blob>();
    spyOn(offlineStore, "exportOffline").mockReturnValue(bundle.promise);
    const { unmount } = render(<ShelfOffline trailingSlash />);
    expect(
      screen.queryByRole("button", { name: "Prepare to share" })
    ).toBeNull();
    unmount();

    const share = mock(() => Promise.resolve());
    const canShare = mock((_data: ShareData) => true);
    Object.defineProperty(navigator, "share", {
      configurable: true,
      value: share,
    });
    Object.defineProperty(navigator, "canShare", {
      configurable: true,
      value: canShare,
    });
    try {
      render(<ShelfOffline trailingSlash />);
      const button = await screen.findByRole<HTMLButtonElement>("button", {
        name: "Prepare to share",
      });
      await waitFor(() => expect(button.disabled).toBe(false));
      fireEvent.click(button);
      expect(share).not.toHaveBeenCalled();
      bundle.resolve(new Blob(["x"], { type: "application/gzip" }));
      const ready = await screen.findByRole("button", { name: "Share" });
      expect(share).not.toHaveBeenCalled();
      fireEvent.click(ready);
      expect(share).toHaveBeenCalledTimes(1);
      const file = canShare.mock.calls[0]?.[0].files?.[0];
      expect(file?.name).toBe(shelfFilename());
      expect(file?.type).toBe("application/gzip");
      expect(file?.size).toBe(1);
      expect(share).toHaveBeenCalledWith({
        files: [file],
        title: "Howardism shelf",
      });
      expect(await screen.findByText("Shelf shared.")).toBeTruthy();
    } finally {
      Reflect.deleteProperty(navigator, "share");
      Reflect.deleteProperty(navigator, "canShare");
    }
  });

  it("maps schema failures to specific messages", () => {
    expect(offlineImportError(new Error("Invalid reader bundle history"))).toBe(
      "This file's reading history is invalid."
    );
    expect(
      offlineImportError(new Error("Invalid reader bundle saved list"))
    ).toBe("This file's saved list is invalid.");
    expect(
      offlineImportError(new Error("Invalid reader bundle progress"))
    ).toBe("This file's reading positions are invalid.");
  });

  it("lets Cancel back out of the two-click clear", () => {
    localStorage.setItem(
      "howardism:reading-history",
      JSON.stringify([
        { firstReadAt: 1, lastReadAt: 2, pct: 0.5, slug: "alpha" },
      ])
    );
    render(<ClearReadingData />);

    fireEvent.click(screen.getByRole("button", { name: "Clear reading data" }));
    expect(
      screen.getByRole("button", { name: "Confirm clear" })
    ).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    expect(
      screen.getByRole("button", { name: "Clear reading data" })
    ).not.toBeNull();
    expect(localStorage.getItem("howardism:reading-history")).not.toBeNull();
    // Cancel moves focus back to the main button, not to the body.
    expect(document.activeElement).toBe(
      screen.getByRole("button", { name: "Clear reading data" })
    );
  });

  it.each([
    "during download",
    "during preparation",
    "after preparation",
    "in another tab",
    "in another tab before its storage event",
  ] as const)(
    "discards a file when reading data is cleared %s",
    async (timing) => {
      spyOn(offlineStore, "listOffline").mockResolvedValue([
        { slug: "alpha", archived: false },
      ]);
      spyOn(globalThis, "fetch").mockResolvedValue(Response.json([]));
      const bundle = Promise.withResolvers<Blob>();
      const exported = spyOn(offlineStore, "exportOffline").mockReturnValue(
        bundle.promise
      );
      const download = spyOn(
        HTMLAnchorElement.prototype,
        "click"
      ).mockImplementation(() => undefined);
      const history = [
        { firstReadAt: 1, lastReadAt: 2, pct: 0.5, slug: "alpha" },
      ];
      localStorage.setItem(
        "howardism:reading-history",
        JSON.stringify(history)
      );
      Object.defineProperty(navigator, "share", {
        configurable: true,
        value: mock(() => Promise.resolve()),
      });
      Object.defineProperty(navigator, "canShare", {
        configurable: true,
        value: mock(() => true),
      });
      const bundleFile = new Blob(["bundle"], { type: "application/gzip" });
      try {
        render(
          <>
            <ClearReadingData />
            <ShelfOffline trailingSlash />
          </>
        );
        const prepare = screen.getByRole<HTMLButtonElement>("button", {
          name:
            timing === "during download" ? "Export shelf" : "Prepare to share",
        });
        await waitFor(() => expect(prepare.disabled).toBe(false));
        fireEvent.click(
          screen.getByRole("checkbox", { name: "Include reading history" })
        );
        fireEvent.click(prepare);
        expect(exported).toHaveBeenCalledWith({ extras: { history } });
        if (timing !== "during download" && timing !== "during preparation") {
          bundle.resolve(bundleFile);
          await screen.findByRole("button", { name: "Share" });
        }
        if (timing.startsWith("in another tab")) {
          localStorage.removeItem("howardism:reading-history");
          localStorage.setItem(readingClearKey, "another-tab");
          if (timing === "in another tab") {
            act(() => {
              window.dispatchEvent(
                new StorageEvent("storage", { key: readingClearKey })
              );
            });
          } else {
            fireEvent.click(screen.getByRole("button", { name: "Share" }));
            expect(navigator.share).not.toHaveBeenCalled();
          }
        } else {
          fireEvent.click(
            screen.getByRole("button", { name: "Clear reading data" })
          );
          fireEvent.click(
            screen.getByRole("button", { name: "Confirm clear" })
          );
        }
        bundle.resolve(bundleFile);
        await waitFor(() => {
          expect(
            screen.getByRole<HTMLButtonElement>("button", {
              name: "Prepare to share",
            }).disabled
          ).toBe(false);
        });
        expect(screen.queryByRole("button", { name: "Share" })).toBeNull();
        expect(download).not.toHaveBeenCalled();
      } finally {
        Reflect.deleteProperty(navigator, "share");
        Reflect.deleteProperty(navigator, "canShare");
      }
    }
  );

  it("keeps reading data cleared when an in-flight import completes", async () => {
    spyOn(offlineStore, "listOffline").mockResolvedValue([]);
    spyOn(offlineStore, "inspectOffline").mockResolvedValue(
      summary({ saved: 1 })
    );
    const importing = Promise.withResolvers<offlineStore.ImportedOffline>();
    const imported = spyOn(offlineStore, "importOffline").mockReturnValue(
      importing.promise
    );
    render(
      <>
        <ClearReadingData />
        <ShelfOffline trailingSlash />
      </>
    );
    const file = new File(["bundle"], "shelf.howardism");
    fireEvent.change(screen.getByLabelText("Import .howardism"), {
      target: { files: [file] },
    });
    fireEvent.click(await screen.findByRole("button", { name: "Import" }));
    expect(imported).toHaveBeenCalledWith(file, { allowKeepAll: false });
    fireEvent.click(screen.getByRole("button", { name: "Clear reading data" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm clear" }));
    expect(localStorage.getItem(readingClearKey)).not.toBeNull();
    importing.resolve({
      history: [{ firstReadAt: 1, lastReadAt: 2, pct: 0.5, slug: "alpha" }],
      progress: { alpha: { headingId: "intro", pct: 0.5 } },
      saved: [{ savedAt: 1, slug: "alpha" }],
      updated: 1,
    });
    expect(
      await screen.findByText(
        "1 offline article updated. Reading data was cleared during import. Reading state was skipped."
      )
    ).toBeTruthy();
    expect(localStorage.getItem("howardism:reading-history")).toBeNull();
    expect(localStorage.getItem("howardism:reading-saved")).toBeNull();
    expect(localStorage.getItem("howardism:reading:alpha")).toBeNull();
  });

  it("reports that no reading history was included", async () => {
    spyOn(offlineStore, "importOffline").mockResolvedValue({ updated: 2 });
    expect(await importOfflineBundle(new Blob(["x"]), false)).toBe(
      "2 offline articles updated. No reading history included."
    );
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
    spyOn(offlineStore, "inspectOffline").mockResolvedValue(
      summary({ willEnableKeepAll: true })
    );
    const imported = spyOn(offlineStore, "importOffline").mockResolvedValue({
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
    const preview = await screen.findByRole("group", {
      name: "Import preview",
    });
    expect(preview).toBeTruthy();
    expect(preview.textContent).toContain(
      "automatically download the rest of the catalog"
    );
    expect(imported).not.toHaveBeenCalled();
    expect(controller?.postMessage).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Import" }));
    expect(imported).toHaveBeenCalledWith(expect.any(File), {
      allowKeepAll: true,
    });
    expect(
      await screen.findByText(
        `2 offline articles updated. ${notice} No reading history included.`
      )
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
      await screen.findByText(
        "No articles saved offline yet. Save an article or a whole issue offline to keep a copy in this browser."
      )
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
    spyOn(offlineStore, "inspectOffline").mockRejectedValue(new Error(error));
    render(<ShelfOffline trailingSlash />);

    fireEvent.change(screen.getByLabelText("Import .howardism"), {
      target: { files: [new File(["bundle"], "shelf.howardism")] },
    });

    expect(await screen.findByText(feedback)).toBeTruthy();
    expect(
      screen.queryByText("attacker-controlled", { exact: false })
    ).toBeNull();
  });

  describe("storage and issue groups", () => {
    function mockFetch(
      entries: {
        archived?: boolean;
        issues: number[];
        slug: string;
        title: string;
      }[] = [
        { slug: "alpha", issues: [2, 1], title: "Alpha" },
        { slug: "beta", issues: [1], title: "Beta" },
        { slug: "gamma", issues: [2], title: "Gamma" },
      ]
    ) {
      const fetchShell = mock((input: RequestInfo | URL) =>
        String(input) === "/shelf/manifest.json"
          ? Promise.resolve(Response.json(entries))
          : Promise.reject(new Error("Network unavailable"))
      );
      globalThis.fetch = fetchShell as unknown as typeof fetch;
      return fetchShell;
    }

    function mockStorage(persisted: boolean, usage = 1_500_000) {
      Object.defineProperty(navigator, "storage", {
        configurable: true,
        value: {
          estimate: () => Promise.resolve({ usage }),
          persisted: () => Promise.resolve(persisted),
        },
      });
    }

    it("shows count, site storage and protection, and the banner dismisses for the session", async () => {
      enableOffline();
      mockFetch();
      mockStorage(false);
      spyOn(offlineStore, "listOffline").mockResolvedValue([
        { slug: "alpha", archived: false },
        { slug: "gamma", archived: false },
      ]);
      const { unmount } = render(<ShelfOffline trailingSlash />);

      expect(
        await screen.findByText("2 articles · Site storage 1.5 MB")
      ).toBeTruthy();
      expect(
        await screen.findByText("The browser may clear this")
      ).toBeTruthy();
      expect(
        screen.getByText(
          "This browser may clear offline articles to free up space. Export a backup to keep a copy."
        )
      ).toBeTruthy();
      expect(
        screen
          .getByRole("link", { name: "Export a backup" })
          .getAttribute("href")
      ).toBe("#shelf-export");

      fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
      expect(screen.queryByText("Export a backup")).toBeNull();
      expect(sessionStorage.getItem("howardism:offline-banner-dismissed")).toBe(
        "1"
      );
      unmount();

      render(<ShelfOffline trailingSlash />);
      await screen.findByText("The browser may clear this");
      expect(screen.queryByText("Export a backup")).toBeNull();
    });

    it("reports protected storage without the banner", async () => {
      enableOffline();
      mockFetch();
      mockStorage(true);
      spyOn(offlineStore, "listOffline").mockResolvedValue([
        { slug: "alpha", archived: false },
      ]);
      render(<ShelfOffline trailingSlash />);

      expect(
        await screen.findByText("Protected from automatic clearing")
      ).toBeTruthy();
      expect(screen.queryByText("Export a backup")).toBeNull();
    });

    it("groups new and revised articles using only the offline Shelf manifest", async () => {
      enableOffline();
      const fetchShell = mockFetch();
      mockStorage(true);
      const list = spyOn(offlineStore, "listOffline").mockResolvedValue([
        { slug: "alpha", archived: false },
        { slug: "gamma", archived: false },
        { slug: "stray", archived: true },
      ]);
      const remove = spyOn(offlineStore, "removeOffline").mockResolvedValue();
      render(<ShelfOffline trailingSlash />);

      expect(
        await screen.findByRole("heading", { name: "Issue 2 · 2/2" })
      ).toBeTruthy();
      expect(
        screen.getByRole("heading", { name: "Issue 1 · 1/2" })
      ).toBeTruthy();
      expect(screen.getByRole("heading", { name: "Other" })).toBeTruthy();
      expect(screen.getByText("archived")).toBeTruthy();
      expect(fetchShell).toHaveBeenCalledTimes(1);

      fireEvent.change(
        screen.getByRole("searchbox", { name: "Search offline articles" }),
        { target: { value: "stray" } }
      );
      expect(
        screen.queryByRole("heading", { name: "Issue 1 · 1/2" })
      ).toBeNull();
      expect(screen.getByRole("heading", { name: "Other" })).toBeTruthy();
      fireEvent.change(
        screen.getByRole("searchbox", { name: "Search offline articles" }),
        { target: { value: "" } }
      );

      const removeIssue = screen.getByRole("button", {
        name: "Remove Issue 2",
      });
      removeIssue.focus();
      fireEvent.click(removeIssue);
      expect(
        screen.getByText("Remove 2 articles from this device?", {
          exact: false,
        })
      ).toBeTruthy();
      const cancel = screen.getByRole("button", { name: "Cancel" });
      expect(document.activeElement).toBe(cancel);
      fireEvent.click(cancel);
      expect(document.activeElement).toBe(
        screen.getByRole("button", { name: "Remove Issue 2" })
      );
      expect(remove).not.toHaveBeenCalled();

      list.mockResolvedValue([{ slug: "stray", archived: true }]);
      fireEvent.click(screen.getByRole("button", { name: "Remove Issue 2" }));
      fireEvent.click(
        screen.getByRole("button", { name: "Confirm remove Issue 2" })
      );
      await waitFor(() =>
        expect(remove).toHaveBeenCalledWith(["alpha", "gamma"])
      );
      await waitFor(() =>
        expect(
          screen.queryByRole("heading", { name: "Issue 1 · 1/2" })
        ).toBeNull()
      );
    });

    it("removes archived articles by issue even when the Shelf catalog omits them", async () => {
      enableOffline();
      mockFetch([
        { slug: "alpha", archived: true, issues: [1], title: "Alpha" },
        { slug: "unsaved", archived: true, issues: [1], title: "Unsaved" },
      ]);
      const list = spyOn(offlineStore, "listOffline").mockResolvedValue([
        { slug: "alpha", archived: true },
        { slug: "older-article", archived: true, issue: 1 },
      ]);
      const remove = spyOn(offlineStore, "removeOffline").mockImplementation(
        () => {
          list.mockResolvedValue([]);
          return Promise.resolve();
        }
      );
      render(<ShelfOffline trailingSlash />);

      const heading = await screen.findByRole("heading", {
        name: "Issue 1 · 2/2",
      });
      const issue = within(heading.closest("section") as HTMLElement);
      expect(await issue.findByRole("link", { name: "Alpha" })).toBeTruthy();
      expect(issue.getByRole("link", { name: "older-article" })).toBeTruthy();
      fireEvent.click(issue.getByRole("button", { name: "Remove Issue 1" }));
      fireEvent.click(
        issue.getByRole("button", { name: "Confirm remove Issue 1" })
      );
      await screen.findByText(
        "No articles saved offline yet. Save an article or a whole issue offline to keep a copy in this browser."
      );
      expect(remove).toHaveBeenCalledWith(["alpha", "older-article"]);
      expect(document.activeElement).toBe(
        screen.getByRole("heading", { name: "Offline reading" })
      );
    });

    it("keeps redirect-only maps removable without counting them as available offline", async () => {
      enableOffline();
      const slug = "moc-agent-systems";
      mockFetch([{ slug, issues: [1], title: "Agent systems" }]);
      const list = spyOn(offlineStore, "listOffline").mockResolvedValue([
        { slug, archived: false, redirectOnly: true },
      ]);
      const remove = spyOn(offlineStore, "removeOffline").mockResolvedValue();
      render(<ShelfOffline trailingSlash />);

      await screen.findByRole("heading", { name: "Issue 1 · 0/1" });
      expect(screen.getByText("0 articles")).toBeTruthy();
      fireEvent.click(
        screen.getByRole("button", { name: "Remove Agent systems" })
      );
      await waitFor(() => expect(remove).toHaveBeenCalledWith([slug]));

      list.mockResolvedValue([{ slug, archived: false }]);
      act(() => {
        window.dispatchEvent(new Event(OFFLINE_EVENT));
      });
      await screen.findByRole("heading", { name: "Issue 1 · 1/1" });
      expect(screen.getByText("1 article")).toBeTruthy();
    });

    it("keeps confirmed targets through a sync and offers a retry if removal fails", async () => {
      enableOffline();
      mockFetch();
      const list = spyOn(offlineStore, "listOffline").mockResolvedValue([
        { slug: "alpha", archived: false },
      ]);
      const remove = spyOn(offlineStore, "removeOffline").mockRejectedValueOnce(
        new Error("Storage unavailable")
      );
      remove.mockImplementation(() => {
        list.mockResolvedValue([{ slug: "gamma", archived: false }]);
        return Promise.resolve();
      });
      render(<ShelfOffline trailingSlash />);

      fireEvent.click(
        await screen.findByRole("button", { name: "Remove Issue 2" })
      );
      list.mockResolvedValue([
        { slug: "alpha", archived: false },
        { slug: "gamma", archived: false },
      ]);
      act(() => {
        window.dispatchEvent(new Event(OFFLINE_EVENT));
      });
      await screen.findByRole("heading", { name: "Issue 2 · 2/2" });
      expect(
        screen.getByText("Remove 1 article from this device?", { exact: false })
      ).toBeTruthy();

      const confirm = screen.getByRole("button", {
        name: "Confirm remove Issue 2",
      });
      fireEvent.click(confirm);
      expect((await screen.findByRole("alert")).textContent).toBe(
        "Could not remove these articles. Try again."
      );
      fireEvent.click(confirm);

      await screen.findByRole("heading", { name: "Issue 2 · 1/2" });
      expect(remove.mock.calls).toEqual([[["alpha"]], [["alpha"]]]);
      expect(screen.queryByRole("alert")).toBeNull();
      expect(screen.getByRole("link", { name: "Gamma" })).toBeTruthy();
    });

    it("updates the storage warning when persistence is granted after a save", async () => {
      enableOffline();
      mockFetch();
      const permission = Promise.withResolvers<boolean>();
      let granted = false;
      Object.defineProperty(navigator, "storage", {
        configurable: true,
        value: {
          persist: () => permission.promise,
          persisted: () => Promise.resolve(granted),
        },
      });
      spyOn(offlineStore, "saveOffline").mockResolvedValue({});
      spyOn(offlineStore, "listOffline").mockResolvedValue([
        { slug: "alpha", archived: false },
      ]);
      render(
        <>
          <SaveOfflineButton slug="alpha" />
          <ShelfOffline trailingSlash />
        </>
      );
      await screen.findByText("The browser may clear this");
      fireEvent.click(screen.getByRole("button", { name: "Save offline" }));
      await screen.findByText("Article saved offline.");

      granted = true;
      permission.resolve(true);
      await screen.findByText("Protected from automatic clearing");
      expect(screen.queryByText("Export a backup")).toBeNull();
    });
  });
});
