import {
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  mock,
  spyOn,
} from "bun:test";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { createAgent } from "@ui-sdk/react/agent";
import { useState } from "react";
import {
  ArticleNavProvider,
  PublishArticleNav,
} from "@/components/article-nav-context";
import * as searchData from "@/components/search/search-data";
import { createNextNavigationMock } from "@/test-support/next-navigation-mock";

const pushed: string[] = [];
const agent = createAgent();

// Chip labels also appear as group headings, so match the button role by name.
const AGENT_SYSTEMS = /Agent Systems/u;
const CONCEPT = /Concept/u;
const THIS_ARTICLE = /This article/u;
const AGENT_LOOP = /Agent Loop Pattern/u;
const RLHF = /RLHF/u;

mock.module("next/navigation", () =>
  createNextNavigationMock({
    useRouter: () => ({
      push: (href: string) => pushed.push(href),
      replace: () => undefined,
      back: () => undefined,
      prefetch: () => undefined,
    }),
  })
);

mock.module("@/data/search-index.json", () => ({
  default: {
    generatedOn: "2026-01-01",
    entries: [
      {
        slug: "agent-loop-pattern",
        title: "Agent Loop Pattern",
        description: "Loops as a primitive.",
        tag: "Concept",
        domain: "agent-systems",
        tags: ["automation"],
        keywords: "harness orchestration",
      },
      {
        slug: "rlhf",
        title: "RLHF",
        description: "Human feedback.",
        tag: "Concept",
        domain: "model-capability-and-training",
        tags: ["alignment"],
        keywords: "safety evaluation",
      },
    ],
  },
}));

const { SearchPalette } = await import("@/components/search/search-palette");

class FakeHighlight {
  ranges: unknown[];
  constructor(...ranges: unknown[]) {
    this.ranges = ranges;
  }
}

function PaletteHarness({
  startOpen = true,
  withArticle = false,
}: {
  startOpen?: boolean;
  withArticle?: boolean;
}) {
  const [open, setOpen] = useState(startOpen);
  const palette = <SearchPalette onOpenChange={setOpen} open={open} />;
  return withArticle ? (
    <ArticleNavProvider>
      <PublishArticleNav headings={[]} slug="test-article" />
      <div data-article-body>
        <p>loop, loop, loop</p>
      </div>
      {palette}
    </ArticleNavProvider>
  ) : (
    <>
      <button onClick={() => setOpen(true)} type="button">
        Open search
      </button>
      {palette}
    </>
  );
}

beforeAll(() => {
  // Happy DOM doesn't implement scrolling the highlighted item into view.
  Element.prototype.scrollIntoView = () => undefined;
  (globalThis as unknown as { Highlight: unknown }).Highlight = FakeHighlight;
  Object.defineProperty(globalThis, "CSS", {
    configurable: true,
    value: { highlights: new Map() },
  });
});

afterEach(() => {
  cleanup();
  pushed.length = 0;
});

describe("SearchPalette", () => {
  it("announces loading, shows the empty message, and removes its box when results arrive", async () => {
    render(<PaletteHarness />);
    expect(screen.getByText("Loading articles…")).toBeDefined();
    await screen.findByText("Type to search, or pick a filter above.");

    const input = screen.getByRole("combobox", { name: "Search articles" });
    fireEvent.change(input, { target: { value: "zzzzz" } });
    await screen.findByText("No articles found.");

    fireEvent.change(input, { target: { value: "loop" } });
    await screen.findByRole("option", { name: AGENT_LOOP });
    expect(
      document.querySelector(
        '[data-slot="command-empty"], [data-slot="command-status"]'
      ) === null
    ).toBe(true);
  });

  it("shows the search error and retries the index on reopening", async () => {
    const load = spyOn(searchData, "loadSearchIndex").mockRejectedValueOnce(
      new Error("Couldn't fetch search index")
    );
    try {
      render(<PaletteHarness />);
      await screen.findByText("Couldn't load search. Close and try again.");

      const input = screen.getByRole("combobox", { name: "Search articles" });
      fireEvent.keyDown(input, { key: "Escape" });
      await waitFor(() =>
        expect(screen.queryByRole("dialog") === null).toBe(true)
      );
      fireEvent.click(screen.getByRole("button", { name: "Open search" }));
      await screen.findByText("Type to search, or pick a filter above.");
      expect(load).toHaveBeenCalledTimes(2);
    } finally {
      load.mockRestore();
    }
  });

  it("offers This article only when article navigation is present", async () => {
    render(<PaletteHarness />);
    await screen.findByText("Type to search, or pick a filter above.");
    expect(screen.queryByRole("button", { name: THIS_ARTICLE })).toBeNull();
    cleanup();
    render(<PaletteHarness withArticle />);
    expect(
      await screen.findByRole("button", { name: THIS_ARTICLE })
    ).toBeDefined();
  });

  it("finds in the article, transfers the live highlight to the bar, steps, and clears on Escape", async () => {
    render(<PaletteHarness withArticle />);
    const chip = await screen.findByRole("button", { name: THIS_ARTICLE });
    fireEvent.click(chip);
    const input = screen.getByPlaceholderText(
      "Search, or find in this article"
    );
    fireEvent.change(input, { target: { value: "loop" } });
    expect(await screen.findByText("3 matches")).toBeDefined();
    fireEvent.keyDown(input, { key: "Enter", isComposing: true });
    expect(screen.queryByLabelText("Find text in article") === null).toBe(true);
    fireEvent.keyDown(input, { key: "Enter" });
    const findInput = await screen.findByLabelText("Find text in article");
    await waitFor(() =>
      expect(findInput === document.activeElement).toBe(true)
    );
    expect(await screen.findByText("1 of 3")).toBeDefined();
    const { highlights } = CSS as unknown as {
      highlights: Map<string, unknown>;
    };
    const initial = highlights.get("article-find-active");
    fireEvent.keyDown(screen.getByLabelText("Find text in article"), {
      key: "Enter",
    });
    await screen.findByText("2 of 3");
    expect(highlights.get("article-find-active")).not.toBe(initial);
    fireEvent.keyDown(screen.getByLabelText("Find text in article"), {
      key: "Enter",
      shiftKey: true,
    });
    await screen.findByText("1 of 3");
    expect(highlights.has("article-find")).toBe(true);
    fireEvent.keyDown(screen.getByLabelText("Find text in article"), {
      key: "Escape",
    });
    await waitFor(() => expect(highlights.has("article-find")).toBe(false));
  });

  it("keeps ordinary article search results when no article scope is available", async () => {
    render(<PaletteHarness />);
    const input = await screen.findByPlaceholderText("Search articles…");
    fireEvent.change(input, { target: { value: "loop" } });
    expect(await screen.findByText("Agent Loop Pattern")).toBeDefined();
    expect(screen.queryByText("No matches in this article")).toBeNull();
  });
  it("prompts the user once the index has loaded", async () => {
    render(<SearchPalette onOpenChange={() => undefined} open />);
    await waitFor(() =>
      expect(
        screen.getByText("Type to search, or pick a filter above.")
      ).toBeDefined()
    );
  });

  it("offers the whole taxonomy as filters before anything is typed", async () => {
    render(<SearchPalette onOpenChange={() => undefined} open />);
    // An empty search box used to be a dead end; the chips are the way in.
    await waitFor(() =>
      expect(screen.getByRole("button", { name: AGENT_SYSTEMS })).toBeDefined()
    );
    expect(screen.getByRole("button", { name: CONCEPT })).toBeDefined();
  });

  it("browses a domain when a filter is picked with no query", async () => {
    render(<SearchPalette onOpenChange={() => undefined} open />);
    const chip = await screen.findByRole("button", { name: AGENT_SYSTEMS });
    fireEvent.click(chip);

    await waitFor(() =>
      expect(screen.getByText("Agent Loop Pattern")).toBeDefined()
    );
    // Only the scoped domain's article; the other one is filtered out.
    expect(screen.queryByText("RLHF")).toBeNull();
  });

  it("clears the filter when its chip is clicked again", async () => {
    render(<SearchPalette onOpenChange={() => undefined} open />);
    const chip = await screen.findByRole("button", { name: AGENT_SYSTEMS });
    fireEvent.click(chip);
    await waitFor(() =>
      expect(screen.getByText("Agent Loop Pattern")).toBeDefined()
    );

    fireEvent.click(screen.getByRole("button", { name: AGENT_SYSTEMS }));
    await waitFor(() =>
      expect(
        screen.getByText("Type to search, or pick a filter above.")
      ).toBeDefined()
    );
  });

  it("narrows a query's results to the picked filter", async () => {
    render(<SearchPalette onOpenChange={() => undefined} open />);
    const input = await screen.findByPlaceholderText("Search articles…");
    // A query broad enough to match both articles' kind.
    fireEvent.change(input, { target: { value: "concept" } });
    await waitFor(() => expect(screen.getByText("RLHF")).toBeDefined());

    fireEvent.click(screen.getByRole("button", { name: AGENT_SYSTEMS }));
    await waitFor(() => expect(screen.queryByText("RLHF")).toBeNull());
    expect(screen.getByText("Agent Loop Pattern")).toBeDefined();
  });

  it("filters to matching articles as the user types", async () => {
    render(<SearchPalette onOpenChange={() => undefined} open />);
    const input = await screen.findByPlaceholderText("Search articles…");
    fireEvent.change(input, { target: { value: "loop" } });

    await waitFor(() =>
      expect(screen.getByText("Agent Loop Pattern")).toBeDefined()
    );
    expect(screen.queryByText("RLHF")).toBeNull();
    // Highlighted out of the summary ("Loops as a primitive."), matched
    // case-insensitively but rendered as the summary spells it.
    expect(document.querySelector("mark")?.textContent).toBe("Loop");
  });

  it("navigates to the selected article on Enter", async () => {
    render(<SearchPalette onOpenChange={() => undefined} open />);
    const input = await screen.findByPlaceholderText("Search articles…");
    fireEvent.change(input, { target: { value: "agent loop" } });
    await waitFor(() =>
      expect(screen.getByText("Agent Loop Pattern")).toBeDefined()
    );

    fireEvent.keyDown(input, { key: "Enter" });
    await waitFor(() =>
      expect(pushed).toContain("/articles/agent-loop-pattern")
    );
  });

  it("keeps externally ranked results whose indexed keywords match", async () => {
    render(<PaletteHarness />);
    const input = await screen.findByRole("combobox", {
      name: "Search articles",
    });
    fireEvent.change(input, { target: { value: "orchestration" } });
    expect(
      await screen.findByRole("option", { name: AGENT_LOOP })
    ).toBeDefined();
    expect(screen.queryByRole("option", { name: RLHF })).toBeNull();
  });

  it("moves the highlight across named groups while keeping focus in the search field", async () => {
    render(<PaletteHarness />);
    const input = screen.getByRole("combobox", { name: "Search articles" });
    fireEvent.change(input, { target: { value: "concept" } });
    await screen.findByRole("group", { name: "Agent Systems" });
    const [first, second] = screen.getAllByRole("option");
    await waitFor(() =>
      expect(input.getAttribute("aria-activedescendant")).toBe(first.id)
    );
    expect(input === document.activeElement).toBe(true);

    fireEvent.keyDown(input, { key: "ArrowDown" });
    expect(input.getAttribute("aria-activedescendant")).toBe(second.id);
    fireEvent.keyDown(input, { key: "ArrowUp" });
    expect(input.getAttribute("aria-activedescendant")).toBe(first.id);
    fireEvent.keyDown(input, { key: "ArrowDown" });
    expect(input === document.activeElement).toBe(true);
    fireEvent.keyDown(input, { key: "Enter" });
    expect(pushed).toEqual(["/articles/rlhf"]);
  });

  it("handles Ctrl+J and Ctrl+Home/End without taking bare Home/End from the search field", async () => {
    render(<PaletteHarness />);
    const input = screen.getByRole("combobox", { name: "Search articles" });
    fireEvent.change(input, { target: { value: "concept" } });
    await screen.findByRole("group", { name: "Agent Systems" });
    const [first, last] = screen.getAllByRole("option");
    await waitFor(() =>
      expect(input.getAttribute("aria-activedescendant")).toBe(first.id)
    );

    expect(
      fireEvent.keyDown(input, { ctrlKey: true, key: "j", isComposing: true })
    ).toBe(true);
    expect(input.getAttribute("aria-activedescendant")).toBe(first.id);
    expect(fireEvent.keyDown(input, { ctrlKey: true, key: "j" })).toBe(false);
    expect(input.getAttribute("aria-activedescendant")).toBe(last.id);
    expect(fireEvent.keyDown(input, { key: "Home" })).toBe(true);
    expect(input.getAttribute("aria-activedescendant")).toBe(last.id);

    expect(fireEvent.keyDown(input, { ctrlKey: true, key: "Home" })).toBe(
      false
    );
    expect(input.getAttribute("aria-activedescendant")).toBe(first.id);
    expect(fireEvent.keyDown(input, { key: "End" })).toBe(true);
    expect(input.getAttribute("aria-activedescendant")).toBe(first.id);
    expect(fireEvent.keyDown(input, { ctrlKey: true, key: "End" })).toBe(false);
    expect(input.getAttribute("aria-activedescendant")).toBe(last.id);
    expect(document.activeElement === input).toBe(true);
  });

  it("highlights a hovered result and opens the clicked article", async () => {
    render(<PaletteHarness />);
    const input = screen.getByRole("combobox", { name: "Search articles" });
    fireEvent.change(input, { target: { value: "concept" } });
    await screen.findByRole("group", { name: "Agent Systems" });
    const [first, second] = screen.getAllByRole("option");
    await waitFor(() =>
      expect(input.getAttribute("aria-activedescendant")).toBe(first.id)
    );

    fireEvent.pointerMove(second, { pointerType: "mouse" });
    expect(second.hasAttribute("data-highlighted")).toBe(true);
    expect(input.getAttribute("aria-activedescendant")).toBe(second.id);
    fireEvent.click(screen.getByRole("option", { name: RLHF }));
    expect(pushed).toEqual(["/articles/rlhf"]);
  });

  it("focuses search on open, closes on Escape, and clears the query for the next open", async () => {
    render(<PaletteHarness startOpen={false} />);
    const trigger = screen.getByRole("button", { name: "Open search" });
    trigger.focus();
    fireEvent.click(trigger);
    const input = await screen.findByRole("combobox", {
      name: "Search articles",
    });
    await waitFor(() => expect(input === document.activeElement).toBe(true));
    fireEvent.change(input, { target: { value: "loop" } });
    await screen.findByRole("option", { name: AGENT_LOOP });

    fireEvent.keyDown(input, { key: "Escape" });
    await waitFor(() => {
      expect(screen.queryByRole("dialog") === null).toBe(true);
      expect(trigger === document.activeElement).toBe(true);
    });

    fireEvent.click(trigger);
    const reopened = await screen.findByRole<HTMLInputElement>("combobox", {
      name: "Search articles",
    });
    expect(reopened.value).toBe("");
    fireEvent.keyDown(reopened, { key: "Escape" });
    await waitFor(() =>
      expect(screen.queryByRole("dialog") === null).toBe(true)
    );
  });

  it("exposes the named search command and runs an article from its results", async () => {
    render(<PaletteHarness />);
    await screen.findByText("Type to search, or pick a filter above.");
    const command = agent
      .snapshot()
      .find((entry) => entry.component === "command" && !entry.offPage);
    expect(command).toMatchObject({
      actions: expect.arrayContaining(["setQuery", "run"]),
      label: "Search articles",
    });
    const typed = await agent.act({
      steps: [{ ref: "Search articles", action: "setQuery", args: ["loop"] }],
    });
    expect(typed.error?.message).toBeUndefined();
    expect(typed.ok).toBe(true);
    await screen.findByRole("option", { name: AGENT_LOOP });
    const item = agent
      .snapshot()
      .find((entry) => entry.ref === command?.ref)
      ?.items?.find((entry) => AGENT_LOOP.test(entry.label));
    expect(item?.value).toBe("agent-loop-pattern");
    const ran = await agent.act({
      steps: [
        {
          ref: "Search articles",
          action: "run",
          args: [item?.value],
        },
      ],
    });
    expect(ran.error?.message).toBeUndefined();
    expect(ran.ok).toBe(true);
    expect(pushed).toEqual(["/articles/agent-loop-pattern"]);
  });
});
