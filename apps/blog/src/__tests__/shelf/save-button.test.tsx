import { afterEach, beforeEach, describe, expect, it, mock } from "bun:test";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { ShelfTabs } from "@/app/(blog)/shelf/shelf-tabs";
import { SaveButton } from "@/components/save-button";
import { isSaved, resetReadingStoreCache } from "@/lib/reading-store";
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

const SAVE = /save for later/iu;
const SAVED = /saved for later/iu;
const ALPHA_TITLE = /Alpha Article/iu;
const EMPTY_SAVED = /nothing saved yet/iu;
const SAVED_TAB = /^saved/iu;
const SIXTY_PCT = /60%/u;

const manifest: ShelfManifestEntry[] = [
  {
    slug: "alpha",
    title: "Alpha Article",
    label: "AI Engineering",
    href: "/articles/alpha",
    archived: false,
    kindPrefix: "C",
    readingTime: 8,
    tags: [],
  },
];

let previousFetch: typeof fetch;
beforeEach(() => {
  previousFetch = globalThis.fetch;
  globalThis.fetch = mock(() =>
    Promise.resolve(Response.json(manifest))
  ) as unknown as typeof fetch;
});

function seedSaved(): void {
  localStorage.setItem(
    "howardism:reading-saved",
    JSON.stringify([{ slug: "alpha", savedAt: Date.now() }])
  );
}

async function openSavedTab(): Promise<void> {
  fireEvent.click(await screen.findByRole("tab", { name: SAVED_TAB }));
}

describe("SaveButton", () => {
  it("toggles saved state on click and persists it", async () => {
    render(<SaveButton slug="alpha" />);

    const button = screen.getByRole("button", { name: SAVE });
    expect(button.getAttribute("aria-pressed")).toBe("false");

    fireEvent.click(button);

    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: SAVED }).getAttribute("aria-pressed")
      ).toBe("true")
    );
    expect(isSaved("alpha")).toBe(true);
  });

  it("reflects an already-saved article on mount", async () => {
    seedSaved();
    render(<SaveButton slug="alpha" />);

    await waitFor(() =>
      expect(screen.getByRole("button", { name: SAVED })).not.toBeNull()
    );
  });

  it("keeps sibling buttons for the same article in sync", () => {
    render(
      <>
        <fieldset>
          <legend>First location</legend>
          <SaveButton slug="alpha" />
        </fieldset>
        <fieldset>
          <legend>Second location</legend>
          <SaveButton slug="alpha" />
        </fieldset>
        <SaveButton slug="beta" />
      </>
    );

    const first = within(screen.getByRole("group", { name: "First location" }));
    const second = within(
      screen.getByRole("group", { name: "Second location" })
    );
    fireEvent.click(first.getByRole("button", { name: SAVE }));
    expect(screen.getAllByRole("button", { name: SAVED })).toHaveLength(2);
    expect(screen.getAllByRole("button", { name: SAVE })).toHaveLength(1);

    fireEvent.click(second.getByRole("button", { name: SAVED }));
    expect(screen.getAllByRole("button", { name: SAVE })).toHaveLength(3);
  });

  it("hydrates unsaved server markup and then reflects browser storage", () => {
    seedSaved();
    const element = <SaveButton slug="alpha" />;
    const container = document.createElement("div");
    document.body.append(container);
    container.innerHTML = renderToString(element);
    const onRecoverableError = mock();
    expect(
      container.querySelector("button")?.getAttribute("aria-pressed")
    ).toBe("false");

    render(element, { container, hydrate: true, onRecoverableError });

    expect(screen.getByRole("button", { name: SAVED })).not.toBeNull();
    expect(onRecoverableError).not.toHaveBeenCalled();
  });
});

describe("ShelfTabs saved tab", () => {
  it("lists saved articles and drops a row when unsaved", async () => {
    seedSaved();
    render(<ShelfTabs />);
    await openSavedTab();

    const link = await waitFor(() =>
      screen.getByRole("link", { name: ALPHA_TITLE })
    );
    expect(link.getAttribute("href")).toBe("/articles/alpha");

    fireEvent.click(screen.getByRole("button", { name: SAVED }));
    await waitFor(() => expect(screen.queryByText(ALPHA_TITLE)).toBeNull());
  });

  it("shows the empty state when nothing is saved but something was read", async () => {
    // The tabs only render once the shelf holds something; a wholly empty
    // shelf shows the invitation instead, so seed a read to reach this state.
    localStorage.setItem(
      "howardism:reading-history",
      JSON.stringify([
        { slug: "alpha", pct: 0.6, lastReadAt: Date.now(), firstReadAt: 1 },
      ])
    );
    render(<ShelfTabs />);
    await openSavedTab();
    await waitFor(() => expect(screen.getByText(EMPTY_SAVED)).not.toBeNull());
  });

  it("carries reading progress onto a saved row that was also read", async () => {
    seedSaved();
    localStorage.setItem(
      "howardism:reading-history",
      JSON.stringify([{ slug: "alpha", pct: 0.6, lastReadAt: Date.now() }])
    );
    render(<ShelfTabs />);
    await openSavedTab();

    await screen.findByRole("link", { name: ALPHA_TITLE });
    expect(screen.getAllByText(SIXTY_PCT).length).toBeGreaterThan(0);
  });
});
