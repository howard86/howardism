import { afterEach, beforeEach, describe, expect, it, mock } from "bun:test";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { ShelfTabs } from "@/app/(blog)/shelf/shelf-tabs";
import { resetReadingStoreCache } from "@/lib/reading-store";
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
  fireEvent.click(await screen.findByRole("button", { name: "Compare" }));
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
  it("shows the prompt and a disabled Compare button with nothing ticked", async () => {
    seedHistory(["a", "b"]);
    render(<ShelfTabs />);
    await screen.findByRole("link", { name: ALPHA_LINK });

    await enterCompareMode();

    expect(
      screen.getByText("Tick two or three articles to compare")
    ).not.toBeNull();
    const compare = screen.getByRole("button", { name: COMPARE_BUTTON });
    expect(compare.hasAttribute("disabled")).toBe(true);
    expect(screen.queryByRole("button", { name: "Clear" })).toBeNull();
  });

  it("only shows checkboxes while compare mode is on, clearing on exit", async () => {
    seedHistory(["a"]);
    render(<ShelfTabs />);

    await screen.findByRole("link", { name: ALPHA_LINK });
    expect(screen.queryByRole("checkbox")).toBeNull();

    await enterCompareMode();
    fireEvent.click(checkbox("Alpha"));
    expect(screen.getByText(ONE_SELECTED)).not.toBeNull();
    expect(
      screen
        .getByRole("button", { name: "Compare (1) →" })
        .hasAttribute("disabled")
    ).toBe(true);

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
