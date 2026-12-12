import { afterEach, beforeEach, describe, expect, it, mock } from "bun:test";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { ContinueReading } from "@/app/(blog)/shelf/continue-reading";
import { ShelfTabs } from "@/app/(blog)/shelf/shelf-tabs";
import { essayReadingKey, resetReadingStoreCache } from "@/lib/reading-store";
import { resetShelfManifestCache } from "@/lib/shelf-manifest";
import type { ShelfManifestEntry } from "@/lib/shelf-rows";

const pushed: string[] = [];

mock.module("next/navigation", () => ({
  useRouter: () => ({
    push: (href: string) => pushed.push(href),
    replace: () => undefined,
    back: () => undefined,
    prefetch: () => undefined,
  }),
}));

const COMPARE_BUTTON = /compare \(\d+\)/iu;
const ALPHA_LINK = /Alpha/iu;
const ONE_SELECTED = /1 selected/u;
const TWO_SELECTED = /2 selected/u;
const THREE_SELECTED = /3 selected/u;
const SAVED_TAB = /^saved/iu;
const HISTORY_TAB = /^history/iu;
const ESSAY_LINK = /Essay Alpha/u;
const essayKey = essayReadingKey("a");
const essayTitle = "Essay Alpha";

const manifest: ShelfManifestEntry[] = ["a", "b", "c", "d", "e"].map(
  (slug, index) => ({
    slug,
    title: ["Alpha", "Beta", "Gamma", "Delta", "Echo"][index] ?? slug,
    label: "AI",
    href: `/articles/${slug}`,
    archived: false,
    kindPrefix: "C",
    readingTime: 8,
    tags: [],
  })
);
manifest.push({
  archived: false,
  href: "/essays/a",
  kindPrefix: "S",
  label: "Essay",
  readingTime: 4,
  slug: essayKey,
  tags: [],
  title: essayTitle,
});

// ShelfTabs no longer takes a manifest prop — it fetches
// /shelf/manifest.json (see lib/shelf-manifest.ts) once there's history or a
// saved list to resolve.
// Installed per test and restored afterwards so the mock (and its call
// history) never leaks into other test files sharing this process.
let previousFetch: typeof fetch;
beforeEach(() => {
  previousFetch = globalThis.fetch;
  globalThis.fetch = mock(() =>
    Promise.resolve(Response.json(manifest))
  ) as unknown as typeof fetch;
});

function seedHistory(slugs: string[]): void {
  localStorage.setItem(
    "howardism:reading-history",
    JSON.stringify(
      slugs.map((slug, index) => ({
        slug,
        pct: 0.5,
        lastReadAt: 1000 - index,
        firstReadAt: 1000 - index,
      }))
    )
  );
}

function seedSaved(slugs: string[]): void {
  localStorage.setItem(
    "howardism:reading-saved",
    JSON.stringify(
      slugs.map((slug, index) => ({ slug, savedAt: 1000 - index }))
    )
  );
}

const checkbox = (title: string) =>
  screen.getByRole("checkbox", { name: `Select ${title} to compare` });

/** Enter compare mode via the controls-bar toggle (off by default). */
async function enterCompareMode(): Promise<void> {
  fireEvent.click(await screen.findByRole("button", { name: "Select" }));
}

afterEach(() => {
  cleanup();
  localStorage.clear();
  pushed.length = 0;
  resetShelfManifestCache();
  resetReadingStoreCache();
  globalThis.fetch = previousFetch;
});

describe("Shelf compare selection", () => {
  it("shows essays in resume, history and saved while keeping article compare available", async () => {
    seedHistory(["a", essayKey]);
    seedSaved([essayKey]);
    render(
      <>
        <ContinueReading />
        <ShelfTabs />
      </>
    );

    const resume = await screen.findByRole("region", {
      name: "Continue reading",
    });
    const essayCard = within(resume).getByRole("link", {
      name: ESSAY_LINK,
    });
    expect(essayCard.getAttribute("href")).toBe("/essays/a");
    const history = screen.getByRole("tabpanel", { name: HISTORY_TAB });
    expect(
      within(history)
        .getByRole("link", { name: essayTitle })
        .getAttribute("href")
    ).toBe("/essays/a");

    await enterCompareMode();
    expect(checkbox("Alpha")).toBeTruthy();
    expect(
      within(history).queryByRole("checkbox", {
        name: `Select ${essayTitle} to compare`,
      })
    ).toBeNull();
    fireEvent.click(screen.getByRole("tab", { name: SAVED_TAB }));
    const saved = screen.getByRole("tabpanel", { name: SAVED_TAB });
    expect(
      within(saved).getByRole("link", { name: essayTitle }).getAttribute("href")
    ).toBe("/essays/a");
    expect(within(saved).queryByRole("checkbox")).toBeNull();
  });

  it("only shows checkboxes while compare mode is on, clearing on exit", async () => {
    seedHistory(["a"]);
    render(<ShelfTabs />);

    await screen.findByRole("link", { name: ALPHA_LINK });
    expect(screen.queryByRole("checkbox")).toBeNull();

    await enterCompareMode();
    fireEvent.click(checkbox("Alpha"));
    expect(screen.getByText(ONE_SELECTED)).not.toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(screen.queryByText(ONE_SELECTED)).toBeNull();
  });

  it("keeps a selection across switching between History and Saved tabs", async () => {
    seedHistory(["a"]);
    seedSaved(["e"]);
    render(<ShelfTabs />);
    await enterCompareMode();

    fireEvent.click(
      await screen.findByRole("checkbox", { name: "Select Alpha to compare" })
    );
    expect(screen.getByText(ONE_SELECTED)).not.toBeNull();

    fireEvent.click(screen.getByRole("tab", { name: SAVED_TAB }));
    fireEvent.click(
      await screen.findByRole("checkbox", { name: "Select Echo to compare" })
    );
    expect(screen.getByText(TWO_SELECTED)).not.toBeNull();

    fireEvent.click(screen.getByRole("tab", { name: HISTORY_TAB }));
    await waitFor(() =>
      expect(checkbox("Alpha").getAttribute("aria-checked")).toBe("true")
    );
  });

  it("caps the selection at three and prevents a fourth", async () => {
    seedHistory(["a", "b", "c", "d"]);
    render(<ShelfTabs />);
    await enterCompareMode();

    fireEvent.click(
      await screen.findByRole("checkbox", { name: "Select Alpha to compare" })
    );
    fireEvent.click(checkbox("Beta"));
    fireEvent.click(checkbox("Gamma"));
    expect(screen.getByText(THREE_SELECTED)).not.toBeNull();

    const fourth = checkbox("Delta");
    expect(fourth.hasAttribute("disabled")).toBe(true);
    fireEvent.click(fourth);
    expect(screen.getByText(THREE_SELECTED)).not.toBeNull();
  });

  it("navigates to the compare route built from the selection", async () => {
    seedHistory(["a", "b"]);
    render(<ShelfTabs />);
    await enterCompareMode();

    fireEvent.click(
      await screen.findByRole("checkbox", { name: "Select Alpha to compare" })
    );
    fireEvent.click(checkbox("Beta"));
    fireEvent.click(screen.getByRole("button", { name: COMPARE_BUTTON }));

    expect(pushed).toEqual(["/compare?ids=a,b"]);
  });
});
