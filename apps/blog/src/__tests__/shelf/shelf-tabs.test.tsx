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
import { createAgent } from "@ui-sdk/react/agent";
import { renderToString } from "react-dom/server";
import { ClearReadingData } from "@/app/(blog)/shelf/clear-reading-data";
import { ContinueReading } from "@/app/(blog)/shelf/continue-reading";
import { ShelfStats } from "@/app/(blog)/shelf/shelf-stats";
import { ShelfTabs } from "@/app/(blog)/shelf/shelf-tabs";
import {
  clearReadingData,
  getHistory,
  recordProgress,
  resetReadingStoreCache,
} from "@/lib/reading-store";
import { resetShelfManifestCache } from "@/lib/shelf-manifest";
import type { ShelfManifestEntry } from "@/lib/shelf-rows";

mock.module("next/navigation", () => ({
  useRouter: () => ({
    push: () => undefined,
    replace: () => undefined,
    back: () => undefined,
    prefetch: () => undefined,
  }),
}));

afterEach(() => {
  cleanup();
  globalThis.fetch = previousFetch;
  localStorage.clear();
  resetShelfManifestCache();
  resetReadingStoreCache();
});

const DAY_MS = 24 * 3_600_000;

const manifest: ShelfManifestEntry[] = [
  {
    slug: "alpha",
    title: "Alpha Article",
    label: "Agent Systems",
    href: "/articles/alpha",
    archived: false,
    domain: "agent-systems",
    kindPrefix: "C",
    readingTime: 8,
    tags: ["agents"],
  },
  {
    slug: "beta",
    title: "Beta Article",
    label: "Alignment & Safety",
    href: "/articles/beta",
    archived: false,
    domain: "alignment-and-safety",
    kindPrefix: "S",
    readingTime: 14,
    tags: [],
  },
  {
    slug: "gamma",
    title: "Gamma Article",
    label: "Entities",
    href: "/articles/gamma",
    archived: true,
    kindPrefix: "E",
    readingTime: 5,
    tags: [],
  },
];

let previousFetch: typeof fetch;
const fetchManifest = mock<() => Promise<Response>>();
beforeEach(() => {
  previousFetch = globalThis.fetch;
  fetchManifest.mockReset();
  fetchManifest.mockImplementation(() =>
    Promise.resolve(Response.json(manifest))
  );
  globalThis.fetch = fetchManifest as unknown as typeof fetch;
});

const HISTORY_KEY = "howardism:reading-history";
const SAVED_KEY = "howardism:reading-saved";
const CLEAR_KEY = "howardism:reading-cleared";
const ROW_TITLE = /Alpha Article/iu;
const BETA_TITLE = /Beta Article/iu;
const GAMMA_TITLE = /Gamma Article/iu;
const EMPTY_STATE = /fills itself as you read/iu;
const TAB_EMPTY_STATE = /nothing on your shelf yet/iu;
const FILTERED_EMPTY = /nothing on your shelf under/iu;
const TOMBSTONE = /no longer available/iu;
const ARCHIVED_TAG = /archived/iu;
const REMOVE_ALPHA = /remove alpha article from shelf/iu;
const DISMISS_GHOST = /dismiss ghost-slug/iu;
const REMOVED_NOTICE = /removed “Alpha Article” from your reading history/iu;
const PROGRESS_SORT = /^progress$/iu;
const BROWSE_LINK = /browse all articles/iu;
const AGENT_SYSTEMS_CHIP = /agent systems/iu;
const ALL_CHIP = /^all/iu;
const CLEAR_DATA = /clear reading data/iu;
const CONFIRM_CLEAR = /confirm clear/iu;
const HISTORY_TAB = /^history/iu;
const SAVED_TAB = /^saved/iu;
const CONTINUE_READING = /continue reading/iu;
const RETRY = /try again/iu;
const LOAD_ERROR = /could not load your shelf/iu;
const VIEW_BOOKS = /books/iu;
const HISTORY_SHELF = /reading history/iu;
const SAVED_SHELF = /saved articles/iu;
const COMPARE_ALPHA = /select alpha article to compare/iu;
const DISMISS_UNDO = /^dismiss$/iu;
const agent = createAgent();

function seedHistory(
  entries: { slug: string; pct: number; ageMs?: number; firstAgeMs?: number }[]
): void {
  localStorage.setItem(
    HISTORY_KEY,
    JSON.stringify(
      entries.map((entry) => ({
        slug: entry.slug,
        pct: entry.pct,
        lastReadAt: Date.now() - (entry.ageMs ?? 0),
        firstReadAt: Date.now() - (entry.firstAgeMs ?? entry.ageMs ?? 0),
      }))
    )
  );
}

function seedSaved(slugs: string[]): void {
  localStorage.setItem(
    SAVED_KEY,
    JSON.stringify(
      slugs.map((slug, index) => ({ slug, savedAt: 1000 - index }))
    )
  );
}

describe("ShelfTabs history tab", () => {
  it("renders a history row linking to the top of the article", async () => {
    seedHistory([{ slug: "alpha", pct: 0.6 }]);
    render(<ShelfTabs />);

    const link = await waitFor(() =>
      screen.getByRole("link", { name: ROW_TITLE })
    );
    expect(link.getAttribute("href")).toBe("/articles/alpha");
  });

  it("clears shelf lists immediately after explicit confirmation", async () => {
    seedHistory([{ slug: "alpha", pct: 0.6 }]);
    seedSaved(["beta"]);
    render(
      <>
        <ClearReadingData />
        <ShelfStats />
        <ContinueReading />
        <ShelfTabs />
      </>
    );
    await screen.findByRole("button", { name: REMOVE_ALPHA });
    await screen.findByText("notes read");
    await screen.findByRole("region", { name: CONTINUE_READING });
    expect(fetchManifest).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: CLEAR_DATA }));
    expect(localStorage.getItem(HISTORY_KEY)).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: CONFIRM_CLEAR }));
    await waitFor(() => expect(screen.getByText(EMPTY_STATE)).not.toBeNull());
    await waitFor(() => expect(screen.queryByText("notes read")).toBeNull());
    expect(
      screen.queryAllByRole("region", { name: CONTINUE_READING })
    ).toHaveLength(0);
    expect(localStorage.getItem(HISTORY_KEY)).toBeNull();
    expect(localStorage.getItem(SAVED_KEY)).toBeNull();
  });

  it("requires human approval when an SDK agent confirms clearing data", async () => {
    seedHistory([{ slug: "alpha", pct: 0.6 }]);
    render(<ClearReadingData />);

    await act(async () => {
      const result = await agent.act({
        steps: [{ ref: "Clear reading data", action: "press" }],
      });
      expect(result.ok, result.error?.message).toBe(true);
    });
    expect(screen.getByRole("button", { name: CONFIRM_CLEAR })).not.toBeNull();

    const result = await agent.act({
      steps: [{ ref: "Confirm clear", action: "press" }],
    });
    expect(result.ok).toBe(false);
    expect(result.error?.message).toContain("Needs a person");
    expect(localStorage.getItem(HISTORY_KEY)).not.toBeNull();
  });

  it("switches tabs and their panels with the arrow keys", async () => {
    seedHistory([{ slug: "alpha", pct: 0.6 }]);
    seedSaved(["beta"]);
    render(<ShelfTabs />);

    const history = await screen.findByRole("tab", { name: HISTORY_TAB });
    const saved = screen.getByRole("tab", { name: SAVED_TAB });
    const historyPanel = screen.getByRole("tabpanel", { name: HISTORY_TAB });
    expect(history.getAttribute("aria-controls")).toBe(historyPanel.id);
    expect(history.getAttribute("aria-selected")).toBe("true");

    history.focus();
    fireEvent.keyDown(history, { key: "ArrowRight" });

    expect(document.activeElement).toBe(saved);
    expect(saved.getAttribute("aria-selected")).toBe("true");
    expect(saved.getAttribute("aria-controls")).toBe(
      screen.getByRole("tabpanel", { name: SAVED_TAB }).id
    );
    expect(screen.queryByRole("tabpanel", { name: HISTORY_TAB })).toBeNull();
  });

  it("offers only an invitation when nothing is read or saved", async () => {
    render(
      <>
        <ShelfStats />
        <ContinueReading />
        <ShelfTabs />
      </>
    );

    await waitFor(() => expect(screen.getByText(EMPTY_STATE)).not.toBeNull());
    expect(fetchManifest).not.toHaveBeenCalled();
    expect(screen.queryByRole("radio", { name: PROGRESS_SORT })).toBeNull();
    expect(screen.queryByRole("button", { name: ALL_CHIP })).toBeNull();
    expect(
      screen.getByRole("link", { name: BROWSE_LINK }).getAttribute("href")
    ).toBe("/articles");
  });

  it("shows failures and retries the shared manifest request", async () => {
    seedHistory([{ slug: "alpha", pct: 0.6 }]);
    fetchManifest
      .mockResolvedValueOnce(Response.json([], { status: 503 }))
      .mockRejectedValueOnce(new Error("offline"));
    render(
      <>
        <ShelfStats />
        <ContinueReading />
        <ShelfTabs />
      </>
    );

    expect(screen.getByText("Loading your shelf…").getAttribute("role")).toBe(
      "status"
    );
    await screen.findByText(LOAD_ERROR);
    expect(fetchManifest).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: RETRY }));
    expect(screen.getByText("Loading your shelf…").getAttribute("role")).toBe(
      "status"
    );
    await screen.findByText(LOAD_ERROR);
    expect(fetchManifest).toHaveBeenCalledTimes(2);

    fireEvent.click(screen.getByRole("button", { name: RETRY }));
    await screen.findByRole("button", { name: REMOVE_ALPHA });
    expect(screen.getByText("notes read")).not.toBeNull();
    expect(
      screen.getByRole("region", { name: CONTINUE_READING })
    ).not.toBeNull();
    expect(fetchManifest).toHaveBeenCalledTimes(3);
  });

  it("starts fetching when an empty shelf gains a read and stays empty after clearing during the request", async () => {
    const response = Promise.withResolvers<Response>();
    fetchManifest.mockReturnValueOnce(response.promise);
    render(<ShelfTabs />);
    expect(screen.getByText(EMPTY_STATE)).not.toBeNull();
    expect(fetchManifest).not.toHaveBeenCalled();

    act(() => recordProgress("alpha", 0.6));
    expect(screen.getByText("Loading your shelf…").getAttribute("role")).toBe(
      "status"
    );
    act(() => clearReadingData());
    expect(screen.getByText(EMPTY_STATE)).not.toBeNull();

    await act(() => {
      response.resolve(Response.json(manifest));
      return response.promise;
    });
    expect(screen.queryAllByRole("link", { name: ROW_TITLE })).toHaveLength(0);

    act(() => recordProgress("alpha", 0.6));
    expect(screen.getByRole("link", { name: ROW_TITLE })).not.toBeNull();
    expect(fetchManifest).toHaveBeenCalledTimes(1);
  });

  it("hydrates empty server markup before showing stored reads", async () => {
    seedHistory([{ slug: "alpha", pct: 0.6 }]);
    const element = (
      <>
        <ShelfStats />
        <ContinueReading />
        <ShelfTabs />
      </>
    );
    const container = document.createElement("div");
    document.body.append(container);
    container.innerHTML = renderToString(element);
    const onRecoverableError = mock();
    expect(container.innerHTML).toBe("");
    expect(fetchManifest).not.toHaveBeenCalled();

    render(element, { container, hydrate: true, onRecoverableError });

    await screen.findByRole("button", { name: REMOVE_ALPHA });
    expect(onRecoverableError).not.toHaveBeenCalled();
    expect(fetchManifest).toHaveBeenCalledTimes(1);
  });

  it("opens Saved when only bookmarks exist and lets the reader switch to empty History", async () => {
    seedSaved(["alpha"]);
    render(<ShelfTabs />);

    const saved = await screen.findByRole("tab", { name: SAVED_TAB });
    expect(saved.getAttribute("aria-selected")).toBe("true");
    expect(
      screen.getByRole("link", { name: "Alpha Article" }).getAttribute("href")
    ).toBe("/articles/alpha");

    fireEvent.click(screen.getByRole("tab", { name: HISTORY_TAB }));
    await waitFor(() =>
      expect(screen.getByText(TAB_EMPTY_STATE)).not.toBeNull()
    );
    expect(screen.queryByText(EMPTY_STATE)).toBeNull();
  });

  it("removes a row when its remove control is clicked", async () => {
    seedHistory([{ slug: "alpha", pct: 0.6 }]);
    render(<ShelfTabs />);

    const remove = await waitFor(() =>
      screen.getByRole("button", { name: REMOVE_ALPHA })
    );
    fireEvent.click(remove);

    await waitFor(() =>
      expect(screen.queryByRole("link", { name: ROW_TITLE })).toBeNull()
    );
    expect(JSON.parse(localStorage.getItem(HISTORY_KEY) ?? "[]")).toEqual([]);
  });

  it("offers an undo that puts the removed read back", async () => {
    const seeded = [
      { slug: "alpha", pct: 0.6 },
      { slug: "beta", pct: 0.4, ageMs: 3_600_000 },
    ];
    seedHistory(seeded);
    const seededStored = localStorage.getItem(HISTORY_KEY);
    render(<ShelfTabs />);

    const remove = await waitFor(() =>
      screen.getByRole("button", { name: REMOVE_ALPHA })
    );
    fireEvent.click(remove);

    const status = await screen.findByText(REMOVED_NOTICE);
    expect(status.getAttribute("role")).toBe("status");
    expect(screen.getByRole("button", { name: "Undo" })).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));

    await waitFor(() => expect(screen.queryByText(ROW_TITLE)).not.toBeNull());
    expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
    expect(localStorage.getItem(HISTORY_KEY)).toBe(seededStored);
  });

  it("keeps the empty shelf and the undo together after removing the only read", async () => {
    seedHistory([{ slug: "alpha", pct: 0.6 }]);
    render(<ShelfTabs />);

    const remove = await waitFor(() =>
      screen.getByRole("button", { name: REMOVE_ALPHA })
    );
    fireEvent.click(remove);

    expect(await screen.findByText(EMPTY_STATE)).not.toBeNull();
    const undo = await screen.findByRole("button", { name: "Undo" });
    expect(screen.getByText(REMOVED_NOTICE)).not.toBeNull();
    fireEvent.click(undo);

    await waitFor(() => expect(screen.queryByText(ROW_TITLE)).not.toBeNull());
    expect(screen.queryByText(EMPTY_STATE)).toBeNull();
  });

  it("drops the undo when reading data is cleared", async () => {
    seedHistory([
      { slug: "alpha", pct: 0.6 },
      { slug: "beta", pct: 0.4, ageMs: 3_600_000 },
    ]);
    render(
      <>
        <ClearReadingData />
        <ShelfTabs />
      </>
    );

    const remove = await waitFor(() =>
      screen.getByRole("button", { name: REMOVE_ALPHA })
    );
    fireEvent.click(remove);
    const undo = await screen.findByRole("button", { name: "Undo" });
    expect(undo).not.toBeNull();

    fireEvent.click(screen.getByRole("button", { name: CLEAR_DATA }));
    fireEvent.click(screen.getByRole("button", { name: CONFIRM_CLEAR }));

    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "Undo" })).toBeNull()
    );
    expect(screen.getByText(EMPTY_STATE)).not.toBeNull();
  });

  it("drops the undo when another tab clears the reading data", async () => {
    seedHistory([
      { slug: "alpha", pct: 0.6 },
      { slug: "beta", pct: 0.4, ageMs: 3_600_000 },
    ]);
    render(<ShelfTabs />);

    const remove = await waitFor(() =>
      screen.getByRole("button", { name: REMOVE_ALPHA })
    );
    fireEvent.click(remove);
    const undo = await screen.findByRole("button", { name: "Undo" });
    expect(undo).not.toBeNull();

    // Another tab ran "Clear reading data": its storage event lands here.
    act(() => {
      localStorage.removeItem(HISTORY_KEY);
      localStorage.setItem(CLEAR_KEY, `${Date.now()}:other-tab`);
      window.dispatchEvent(new StorageEvent("storage", { key: CLEAR_KEY }));
    });

    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "Undo" })).toBeNull()
    );
  });

  it("refuses an undo when another tab cleared without a storage event", async () => {
    seedHistory([
      { slug: "alpha", pct: 0.6 },
      { slug: "beta", pct: 0.4, ageMs: 3_600_000 },
    ]);
    render(<ShelfTabs />);

    const remove = await waitFor(() =>
      screen.getByRole("button", { name: REMOVE_ALPHA })
    );
    fireEvent.click(remove);
    const undo = await screen.findByRole("button", { name: "Undo" });
    expect(undo).not.toBeNull();

    // The other tab's clear marker changes with no event for this tab.
    localStorage.removeItem(HISTORY_KEY);
    localStorage.setItem(CLEAR_KEY, `${Date.now()}:quiet-clear`);

    fireEvent.click(undo);

    // The undo is refused: the stored history stays as the other tab's clear
    // left it (the key removed outright), so nothing was written back.
    expect(localStorage.getItem(HISTORY_KEY)).toBeNull();
  });

  it("focuses the Undo button when the notice appears and the shelf after undo or dismiss", async () => {
    seedHistory([
      { slug: "alpha", pct: 0.6 },
      { slug: "beta", pct: 0.4, ageMs: 3_600_000 },
    ]);
    render(<ShelfTabs />);

    const remove = await waitFor(() =>
      screen.getByRole("button", { name: REMOVE_ALPHA })
    );
    fireEvent.click(remove);

    const undo = await screen.findByRole("button", { name: "Undo" });
    expect(document.activeElement).toBe(undo);
    expect(
      screen
        .getByText(REMOVED_NOTICE)
        .closest("div")
        ?.parentElement?.querySelector("button[aria-describedby]")
    ).not.toBeNull();
    // The accessible description of the Undo button names the removed read.
    const describedBy = undo.getAttribute("aria-describedby");
    expect(describedBy).not.toBeNull();
    const paragraph = document.getElementById(describedBy ?? "");
    expect(paragraph?.textContent).toContain("Alpha Article");

    // Focusing the wrapper must not scroll the page (preventScroll).
    const focusSpy = spyOn(HTMLElement.prototype, "focus");
    try {
      fireEvent.click(undo);
      await waitFor(() => expect(screen.queryByText(ROW_TITLE)).not.toBeNull());
      expect(document.activeElement).not.toBe(document.body);
      expect(
        focusSpy.mock.calls.some(
          (call) =>
            (call[0] as FocusOptions | undefined)?.preventScroll === true
        )
      ).toBe(true);
      // The focus target is the named shelf group, not a nameless div.
      expect(document.activeElement).toBe(
        screen.getByRole("region", { name: "Your shelf" })
      );

      fireEvent.click(screen.getByRole("button", { name: REMOVE_ALPHA }));
      const dismiss = await screen.findByRole("button", {
        name: DISMISS_UNDO,
      });
      fireEvent.click(dismiss);
      await waitFor(() =>
        expect(screen.queryByRole("button", { name: "Undo" })).toBeNull()
      );
      expect(document.activeElement).not.toBe(document.body);
      expect(document.activeElement).toBe(
        screen.getByRole("region", { name: "Your shelf" })
      );
      // Dismiss leaves the removed read out of the stored history.
      expect(getHistory().map((entry) => entry.slug)).not.toContain("alpha");
      expect(JSON.parse(localStorage.getItem(HISTORY_KEY) ?? "[]")).toEqual(
        getHistory()
      );
    } finally {
      focusSpy.mockRestore();
    }
  });

  it("does not offer an undo for a read the reader reopened", async () => {
    seedHistory([
      { slug: "alpha", pct: 0.6 },
      { slug: "beta", pct: 0.4, ageMs: 3_600_000 },
    ]);
    render(<ShelfTabs />);

    const remove = await waitFor(() =>
      screen.getByRole("button", { name: REMOVE_ALPHA })
    );
    fireEvent.click(remove);
    const undo = await screen.findByRole("button", { name: "Undo" });
    expect(undo).not.toBeNull();

    // The reader reopens the article, so the removed slug is back in history.
    act(() => recordProgress("alpha", 0.7));

    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "Undo" })).toBeNull()
    );
    expect(getHistory()[0]?.slug).toBe("alpha");
    expect(getHistory()[0]?.pct).toBe(0.7);
  });

  it("withdraws the undo for good when another tab re-adds the removed slug", async () => {
    seedHistory([
      { slug: "alpha", pct: 0.6 },
      { slug: "beta", pct: 0.4, ageMs: 3_600_000 },
    ]);
    render(<ShelfTabs />);

    const remove = await waitFor(() =>
      screen.getByRole("button", { name: REMOVE_ALPHA })
    );
    fireEvent.click(remove);
    const undo = await screen.findByRole("button", { name: "Undo" });
    expect(undo).not.toBeNull();

    // Another tab re-adds the removed read to the stored history.
    act(() => {
      localStorage.setItem(
        HISTORY_KEY,
        JSON.stringify([
          { slug: "alpha", pct: 0.7, lastReadAt: 2, firstReadAt: 1 },
          { slug: "beta", pct: 0.4, lastReadAt: 1, firstReadAt: 1 },
        ])
      );
      window.dispatchEvent(new StorageEvent("storage", { key: HISTORY_KEY }));
    });
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "Undo" })).toBeNull()
    );

    // The withdrawal is permanent: remove the re-added read the same way and
    // the old notice must not come back with its stale entry.
    act(() => {
      localStorage.setItem(
        HISTORY_KEY,
        JSON.stringify([
          { slug: "beta", pct: 0.4, lastReadAt: 1, firstReadAt: 1 },
        ])
      );
      window.dispatchEvent(new StorageEvent("storage", { key: HISTORY_KEY }));
    });
    expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
  });

  it("keeps a selection until its article disappears from both lists", async () => {
    seedHistory([
      { slug: "alpha", pct: 0.6 },
      { slug: "beta", pct: 0.4 },
      { slug: "gamma", pct: 0.5 },
    ]);
    seedSaved(["alpha"]);
    render(<ShelfTabs />);

    const checkbox = (title: string) =>
      screen.getByRole("checkbox", {
        name: `Select ${title} Article to compare`,
      });
    fireEvent.click(await screen.findByRole("button", { name: "Compare" }));
    fireEvent.click(checkbox("Alpha"));
    fireEvent.click(checkbox("Beta"));
    fireEvent.click(checkbox("Gamma"));
    expect(screen.getByRole("button", { name: "Compare (3) →" })).toBeDefined();

    act(() => {
      seedHistory([
        { slug: "beta", pct: 0.4 },
        { slug: "gamma", pct: 0.5 },
      ]);
      window.dispatchEvent(new StorageEvent("storage", { key: HISTORY_KEY }));
    });
    expect(screen.getByRole("button", { name: "Compare (3) →" })).toBeDefined();

    act(() => {
      localStorage.removeItem(SAVED_KEY);
      window.dispatchEvent(new StorageEvent("storage", { key: SAVED_KEY }));
    });
    expect(screen.getByRole("button", { name: "Compare (2) →" })).toBeDefined();

    act(() => recordProgress("alpha", 0.6));
    expect(
      screen.getByRole("checkbox", {
        checked: false,
        name: "Select Alpha Article to compare",
      })
    ).toBeDefined();
    fireEvent.click(checkbox("Alpha"));
    expect(screen.getByRole("button", { name: "Compare (3) →" })).toBeDefined();
  });

  it("tags an archived read and still links it", async () => {
    seedHistory([{ slug: "gamma", pct: 0.5 }]);
    render(<ShelfTabs />);

    await waitFor(() => expect(screen.getByText(ARCHIVED_TAG)).not.toBeNull());
    expect(
      screen.getByRole("link", { name: GAMMA_TITLE }).getAttribute("href")
    ).toBe("/articles/gamma");
  });

  it("links straight to the most recent unfinished section from the homepage", async () => {
    seedHistory([
      { slug: "beta", pct: 0.98 },
      { slug: "alpha", pct: 0.5 },
    ]);
    localStorage.setItem(
      "howardism:reading:alpha",
      JSON.stringify({ headingId: "trade offs", pct: 0.5 })
    );

    render(<ContinueReading compact />);
    const link = await screen.findByRole("link", { name: CONTINUE_READING });
    expect(link.textContent).toContain("Alpha Article");
    expect(link.getAttribute("href")).toBe("/articles/alpha#trade%20offs");
  });

  it("links to the article when the saved position cannot be read", async () => {
    seedHistory([{ slug: "alpha", pct: 0.5 }]);
    localStorage.setItem("howardism:reading:alpha", "{");

    render(<ContinueReading compact />);
    const link = await screen.findByRole("link", { name: CONTINUE_READING });
    expect(link.getAttribute("href")).toBe("/articles/alpha");
  });

  it("offers no continue-reading card for a read past the resume offer", async () => {
    seedHistory([{ slug: "alpha", pct: 0.93 }]);
    render(<ContinueReading />);

    await waitFor(() => expect(fetchManifest).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole("region", { name: CONTINUE_READING })).toBeNull();
  });

  it("renders a dismissible tombstone for a slug that no longer resolves", async () => {
    seedHistory([{ slug: "ghost-slug", pct: 0.7 }]);
    render(<ShelfTabs />);

    await waitFor(() => expect(screen.getByText(TOMBSTONE)).not.toBeNull());
    expect(screen.queryByRole("link")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: DISMISS_GHOST }));
    await waitFor(() => expect(screen.queryByText(TOMBSTONE)).toBeNull());
  });

  it("groups recent history under recency headers", async () => {
    seedHistory([
      { slug: "alpha", pct: 0.6 },
      { slug: "beta", pct: 0.4, ageMs: 3 * DAY_MS },
    ]);
    render(<ShelfTabs />);

    await waitFor(() => expect(screen.getByText("Today")).not.toBeNull());
    expect(screen.getByText("Earlier this week")).not.toBeNull();
  });

  it("drops the group headers when sorting by progress", async () => {
    seedHistory([
      { slug: "alpha", pct: 0.3 },
      { slug: "beta", pct: 0.9, ageMs: 3 * DAY_MS },
    ]);
    render(<ShelfTabs />);
    await screen.findByRole("link", { name: ROW_TITLE });

    fireEvent.click(screen.getByRole("radio", { name: PROGRESS_SORT }));

    expect(screen.queryByText("Today")).toBeNull();
    const links = screen.getAllByRole("link");
    expect(links[0]?.textContent).toContain("Beta Article");
    expect(links[1]?.textContent).toContain("Alpha Article");
  });

  it("keeps each row's marker fixed when the sort changes", async () => {
    seedHistory([
      { slug: "beta", pct: 0.3, firstAgeMs: 5 * DAY_MS },
      { slug: "alpha", pct: 0.9, ageMs: 3 * DAY_MS, firstAgeMs: 10 * DAY_MS },
    ]);
    render(<ShelfTabs />);
    await screen.findByRole("link", { name: ROW_TITLE });

    // Accession order is first-read order: alpha (older) is 01, beta is 02.
    expect(screen.getByText("C01")).not.toBeNull();
    expect(screen.getByText("S02")).not.toBeNull();

    fireEvent.click(screen.getByRole("radio", { name: PROGRESS_SORT }));

    expect(screen.getAllByRole("link")[0]?.textContent).toContain(
      "Alpha Article"
    );
    expect(screen.getByText("C01")).not.toBeNull();
    expect(screen.getByText("S02")).not.toBeNull();
  });

  it("filters the list by domain chip and back to all", async () => {
    seedHistory([
      { slug: "alpha", pct: 0.6 },
      { slug: "beta", pct: 0.4 },
    ]);
    render(<ShelfTabs />);
    await screen.findByRole("link", { name: ROW_TITLE });

    fireEvent.click(screen.getByRole("button", { name: AGENT_SYSTEMS_CHIP }));
    expect(screen.queryByRole("link", { name: BETA_TITLE })).toBeNull();
    expect(screen.getByRole("link", { name: ROW_TITLE })).not.toBeNull();

    fireEvent.click(screen.getByRole("button", { name: ALL_CHIP }));
    expect(screen.getByRole("link", { name: BETA_TITLE })).not.toBeNull();
  });

  it("shows a domain-specific empty state when the filter matches nothing", async () => {
    seedHistory([
      { slug: "alpha", pct: 0.6 },
      { slug: "beta", pct: 0.4 },
    ]);
    render(<ShelfTabs />);
    await screen.findByRole("link", { name: ROW_TITLE });

    fireEvent.click(screen.getByRole("button", { name: AGENT_SYSTEMS_CHIP }));
    fireEvent.click(screen.getByRole("button", { name: REMOVE_ALPHA }));

    await waitFor(() =>
      expect(screen.getByText(FILTERED_EMPTY)).not.toBeNull()
    );
  });
});

describe("ShelfTabs books view", () => {
  it("replaces the history rows with books when the view is Books", async () => {
    seedHistory([
      { slug: "alpha", pct: 0.6 },
      { slug: "beta", pct: 0.4 },
      { slug: "gamma", pct: 0.5 },
    ]);
    render(<ShelfTabs />);
    await screen.findByRole("link", { name: ROW_TITLE });

    fireEvent.click(screen.getByRole("radio", { name: VIEW_BOOKS }));

    const shelf = await screen.findByRole("list", { name: HISTORY_SHELF });
    const links = screen.getAllByRole("link");
    expect(links).toHaveLength(3);
    expect(
      screen.getByRole("link", { name: ROW_TITLE }).getAttribute("href")
    ).toBe("/articles/alpha");
    expect(
      screen.getByRole("link", { name: BETA_TITLE }).getAttribute("href")
    ).toBe("/articles/beta");
    expect(
      screen.getByRole("link", { name: GAMMA_TITLE }).getAttribute("href")
    ).toBe("/articles/gamma");
    expect(shelf.querySelectorAll("a")).toHaveLength(3);
    expect(links[0]?.closest("li")?.parentElement).toBe(shelf);
  });

  it("shows the saved articles as books on the Saved tab", async () => {
    seedSaved(["alpha", "beta"]);
    seedHistory([{ slug: "alpha", pct: 0.6 }]);
    render(<ShelfTabs />);
    fireEvent.click(await screen.findByRole("tab", { name: SAVED_TAB }));

    fireEvent.click(screen.getByRole("radio", { name: VIEW_BOOKS }));

    expect(
      await screen.findByRole("list", { name: SAVED_SHELF })
    ).not.toBeNull();
    expect(
      screen.getByRole("link", { name: ROW_TITLE }).getAttribute("href")
    ).toBe("/articles/alpha");
    expect(
      screen.getByRole("link", { name: BETA_TITLE }).getAttribute("href")
    ).toBe("/articles/beta");
  });

  it("pressing Compare returns to the rows even in Books view", async () => {
    seedHistory([{ slug: "alpha", pct: 0.6 }]);
    render(<ShelfTabs />);
    await screen.findByRole("link", { name: ROW_TITLE });

    fireEvent.click(screen.getByRole("radio", { name: VIEW_BOOKS }));
    await screen.findByRole("list", { name: HISTORY_SHELF });

    fireEvent.click(screen.getByRole("button", { name: "Compare" }));

    await waitFor(() =>
      expect(
        screen.getByRole("checkbox", { name: COMPARE_ALPHA })
      ).not.toBeNull()
    );
    expect(screen.queryByRole("list", { name: HISTORY_SHELF })).toBeNull();
  });

  it("names the unavailable history entries under the books", async () => {
    seedHistory([
      { slug: "alpha", pct: 0.6 },
      { slug: "ghost-slug", pct: 0.7 },
    ]);
    render(<ShelfTabs />);
    await screen.findByRole("link", { name: ROW_TITLE });

    fireEvent.click(screen.getByRole("radio", { name: VIEW_BOOKS }));
    await screen.findByRole("list", { name: HISTORY_SHELF });

    await screen.findByText("1 unavailable article is listed there.", {
      exact: false,
    });
  });

  it("leaves Books view and restores the checkboxes when Compare is chosen again", async () => {
    seedHistory([
      { slug: "alpha", pct: 0.6 },
      { slug: "beta", pct: 0.4 },
    ]);
    render(<ShelfTabs />);
    await screen.findByRole("link", { name: ROW_TITLE });

    fireEvent.click(screen.getByRole("radio", { name: VIEW_BOOKS }));
    await screen.findByRole("list", { name: HISTORY_SHELF });

    fireEvent.click(screen.getByRole("button", { name: "Compare" }));
    await waitFor(() =>
      expect(
        screen.getByRole("checkbox", { name: COMPARE_ALPHA })
      ).not.toBeNull()
    );

    fireEvent.click(screen.getByRole("radio", { name: VIEW_BOOKS }));
    await screen.findByRole("list", { name: HISTORY_SHELF });
    expect(screen.queryByRole("checkbox", { name: COMPARE_ALPHA })).toBeNull();
  });
});
