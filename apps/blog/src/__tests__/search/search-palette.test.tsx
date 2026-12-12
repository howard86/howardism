import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  mock,
  spyOn,
} from "bun:test";
import type { ArticleLocale } from "@howardism/article-contract";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { createAgent } from "@ui-sdk/react/agent";
import { useState } from "react";
import { ArticleNavProvider } from "@/components/article-nav-context";
import * as searchData from "@/components/search/search-data";
import { createNextNavigationMock } from "@/test-support/next-navigation-mock";

const pushed: string[] = [];
const agent = createAgent();

// Chip labels also appear as group headings, so match the button role by name.
const AGENT_SYSTEMS = /Agent Systems/u;
const CONCEPT = /Concept/u;
const THIS_ARTICLE = /This article/u;
const AGENT_LOOP = /Agent Loop Pattern/u;
const AGENT_LOOP_ZH = /代理迴圈模式/u;
const RLHF = /RLHF/u;
const SEARCH_NAME = "Search site";
const SEARCH_PLACEHOLDER = "Search the site…";
const readingPath: searchData.SearchPath = {
  id: "evaluation",
  title: { en: "Evaluation basics", "zh-TW": "評估入門" },
  notes: [{ en: "Start with the signal", "zh-TW": "先釐清衡量基準" }],
};
let loadPaths: ReturnType<typeof spyOn<typeof searchData, "loadSearchPaths">>;
let loadIndex: ReturnType<typeof spyOn<typeof searchData, "loadSearchIndex">>;
const articleEntries: searchData.SearchEntry[] = [
  {
    slug: "agent-loop-pattern",
    title: "Agent Loop Pattern",
    description: "Loops as a primitive.",
    tag: "Concept",
    domain: "agent-systems",
    tags: ["automation"],
    keywords: "harness orchestration signal",
    translation: {
      title: "代理迴圈模式",
      description: "將反覆執行視為基本操作。",
    },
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
];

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

const { SearchPalette } = await import("@/components/search/search-palette");

class FakeHighlight {
  ranges: unknown[];
  constructor(...ranges: unknown[]) {
    this.ranges = ranges;
  }
}

function PaletteHarness({
  lang,
  startOpen = true,
  withArticle = false,
}: {
  lang?: ArticleLocale;
  startOpen?: boolean;
  withArticle?: boolean;
}) {
  const [open, setOpen] = useState(startOpen);
  const palette = (
    <SearchPalette lang={lang} onOpenChange={setOpen} open={open} />
  );
  return (
    <ArticleNavProvider
      nav={withArticle ? { headings: [], slug: "test-article" } : null}
    >
      {withArticle ? (
        <div data-article-body>
          <p>loop, loop, loop</p>
        </div>
      ) : (
        <button onClick={() => setOpen(true)} type="button">
          Open search
        </button>
      )}
      {palette}
    </ArticleNavProvider>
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

beforeEach(() => {
  loadIndex = spyOn(searchData, "loadSearchIndex").mockResolvedValue(
    articleEntries
  );
  loadPaths = spyOn(searchData, "loadSearchPaths").mockResolvedValue([
    readingPath,
  ]);
});

afterEach(() => {
  cleanup();
  loadIndex.mockRestore();
  loadPaths.mockRestore();
  pushed.length = 0;
});

describe("SearchPalette", () => {
  it("announces loading, shows the empty message, and removes its box when results arrive", async () => {
    render(<PaletteHarness />);
    expect(screen.getByText("Loading search…")).toBeDefined();
    await screen.findByText("Type to search, or pick a filter above.");

    const input = screen.getByRole("combobox", { name: SEARCH_NAME });
    fireEvent.change(input, { target: { value: "zzzzz" } });
    await screen.findByText("No results found.");

    fireEvent.change(input, { target: { value: "loop" } });
    await screen.findByRole("option", { name: AGENT_LOOP });
    expect(
      document.querySelector(
        '[data-slot="command-empty"], [data-slot="command-status"]'
      ) === null
    ).toBe(true);
  });

  it("waits for the first open to load the index and retries on reopening", async () => {
    loadIndex.mockRejectedValueOnce(new Error("Couldn't fetch search index"));
    render(<PaletteHarness startOpen={false} />);
    const trigger = screen.getByRole("button", { name: "Open search" });
    expect(loadIndex).toHaveBeenCalledTimes(0);
    expect(loadPaths).toHaveBeenCalledTimes(0);
    fireEvent.click(trigger);
    await screen.findByText(
      "Couldn't load all search results. Close search and try again."
    );
    expect(loadPaths).toHaveBeenCalledTimes(1);

    const input = screen.getByRole("combobox", { name: SEARCH_NAME });
    fireEvent.keyDown(input, { key: "Escape" });
    await waitFor(() =>
      expect(screen.queryByRole("dialog") === null).toBe(true)
    );
    fireEvent.click(trigger);
    await screen.findByText("Type to search, or pick a filter above.");
    expect(loadIndex).toHaveBeenCalledTimes(2);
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
    const input = await screen.findByPlaceholderText(SEARCH_PLACEHOLDER);
    fireEvent.change(input, { target: { value: "loop" } });
    expect(await screen.findByText("Agent Loop Pattern")).toBeDefined();
    expect(screen.queryByText("No matches in this article")).toBeNull();
  });
  it("prompts the user once the index has loaded", async () => {
    render(<PaletteHarness />);
    await waitFor(() =>
      expect(
        screen.getByText("Type to search, or pick a filter above.")
      ).toBeDefined()
    );
  });

  it("offers the whole taxonomy as filters before anything is typed", async () => {
    render(<PaletteHarness />);
    // An empty search box used to be a dead end; the chips are the way in.
    await waitFor(() =>
      expect(screen.getByRole("button", { name: AGENT_SYSTEMS })).toBeDefined()
    );
    expect(screen.getByRole("button", { name: CONCEPT })).toBeDefined();
  });

  it("browses a domain when a filter is picked with no query", async () => {
    render(<PaletteHarness />);
    const chip = await screen.findByRole("button", { name: AGENT_SYSTEMS });
    fireEvent.click(chip);

    await waitFor(() =>
      expect(screen.getByText("Agent Loop Pattern")).toBeDefined()
    );
    // Only the scoped domain's article; the other one is filtered out.
    expect(screen.queryByText("RLHF")).toBeNull();
  });

  it("clears the filter when its chip is clicked again", async () => {
    render(<PaletteHarness />);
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
    render(<PaletteHarness />);
    const input = await screen.findByPlaceholderText(SEARCH_PLACEHOLDER);
    // A query broad enough to match both articles' kind.
    fireEvent.change(input, { target: { value: "concept" } });
    await waitFor(() => expect(screen.getByText("RLHF")).toBeDefined());

    fireEvent.click(screen.getByRole("button", { name: AGENT_SYSTEMS }));
    await waitFor(() => expect(screen.queryByText("RLHF")).toBeNull());
    expect(screen.getByText("Agent Loop Pattern")).toBeDefined();
  });

  it("filters to matching articles as the user types", async () => {
    render(<PaletteHarness />);
    const input = await screen.findByPlaceholderText(SEARCH_PLACEHOLDER);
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
    render(<PaletteHarness />);
    const input = await screen.findByPlaceholderText(SEARCH_PLACEHOLDER);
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
      name: SEARCH_NAME,
    });
    fireEvent.change(input, { target: { value: "orchestration" } });
    expect(
      await screen.findByRole("option", { name: AGENT_LOOP })
    ).toBeDefined();
    expect(screen.queryByRole("option", { name: RLHF })).toBeNull();
  });

  it("moves the highlight across named groups while keeping focus in the search field", async () => {
    render(<PaletteHarness />);
    const input = screen.getByRole("combobox", { name: SEARCH_NAME });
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
    const input = screen.getByRole("combobox", { name: SEARCH_NAME });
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
    const input = screen.getByRole("combobox", { name: SEARCH_NAME });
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
      name: SEARCH_NAME,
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
      name: SEARCH_NAME,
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
      label: SEARCH_NAME,
    });
    const typed = await agent.act({
      steps: [{ ref: SEARCH_NAME, action: "setQuery", args: ["loop"] }],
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
          ref: SEARCH_NAME,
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

describe("Bilingual article results", () => {
  it.each(["代理迴圈", "基本操作", "orchestration"])(
    "finds a translated article with %p and opens the Chinese route",
    async (query) => {
      render(<PaletteHarness lang="zh-TW" />);
      const input = screen.getByRole("combobox", { name: "搜尋本站" });
      fireEvent.change(input, { target: { value: query } });
      const result = await screen.findByRole("option", {
        name: AGENT_LOOP_ZH,
      });
      expect(result.querySelector("p")?.textContent).toBe(
        "將反覆執行視為基本操作。"
      );
      expect(result.querySelector("p")?.getAttribute("lang")).toBe("zh-TW");
      fireEvent.click(result);
      expect(pushed).toEqual(["/zh-TW/articles/agent-loop-pattern"]);
    }
  );

  it("matches a Chinese query in English and keeps the English title and route", async () => {
    render(<PaletteHarness />);
    const input = screen.getByRole("combobox", { name: SEARCH_NAME });
    fireEvent.change(input, { target: { value: "基本操作" } });
    const result = await screen.findByRole("option", { name: AGENT_LOOP });
    expect(result.querySelector("p")?.textContent).toBe(
      "Loops as a primitive."
    );
    fireEvent.click(result);
    expect(pushed).toEqual(["/articles/agent-loop-pattern"]);
  });

  it("falls back to English for an untranslated article in the Chinese palette", async () => {
    render(<PaletteHarness lang="zh-TW" />);
    const input = screen.getByRole("combobox", { name: "搜尋本站" });
    fireEvent.change(input, { target: { value: "RLHF" } });
    const result = await screen.findByRole("option", { name: RLHF });
    expect(result.querySelector("p")?.getAttribute("lang")).toBe("en");
    fireEvent.click(result);
    expect(pushed).toEqual(["/articles/rlhf"]);
  });
});

describe("Reading paths in the shared palette", () => {
  it.each([readingPath.title.en, readingPath.notes[0]?.en ?? ""])(
    "matches %p in English and opens the path from the Traditional Chinese palette",
    async (query) => {
      render(<PaletteHarness lang="zh-TW" />);
      expect(screen.getByRole("dialog").getAttribute("lang")).toBe("zh-TW");
      const input = screen.getByRole("combobox", { name: "搜尋本站" });
      fireEvent.change(input, { target: { value: query } });
      const result = await screen.findByRole("option", {
        name: `${readingPath.title["zh-TW"]} 閱讀路徑`,
      });
      await waitFor(() => {
        expect(input.getAttribute("aria-activedescendant")).toBe(result.id);
      });
      fireEvent.keyDown(input, { key: "Enter" });
      expect(pushed).toEqual(["/paths#evaluation"]);
    }
  );

  it("matches Chinese queries and displays English titles on the blog", async () => {
    render(<PaletteHarness />);
    const input = screen.getByRole("combobox", { name: SEARCH_NAME });
    fireEvent.change(input, { target: { value: "衡量基準" } });
    fireEvent.click(
      await screen.findByRole("option", {
        name: `${readingPath.title.en} Reading path`,
      })
    );
    expect(pushed).toEqual(["/paths#evaluation"]);
  });

  it("navigates both result sets with the same keyboard controls and keeps article facets", async () => {
    render(<PaletteHarness />);
    await screen.findByText("Type to search, or pick a filter above.");
    const input = screen.getByRole("combobox", { name: SEARCH_NAME });
    fireEvent.change(input, { target: { value: "signal" } });
    const article = await screen.findByRole("option", { name: AGENT_LOOP });
    await screen.findByRole("option", {
      name: `${readingPath.title.en} Reading path`,
    });
    await waitFor(() => {
      expect(input.getAttribute("aria-activedescendant")).toBe(article.id);
    });
    const last = screen.getAllByRole("option").at(-1);
    if (!last) {
      throw new Error("Expected a final search result");
    }
    fireEvent.keyDown(input, { ctrlKey: true, key: "End" });
    expect(input.getAttribute("aria-activedescendant")).toBe(last.id);
    fireEvent.keyDown(input, { ctrlKey: true, key: "Home" });
    expect(input.getAttribute("aria-activedescendant")).toBe(article.id);
    fireEvent.click(screen.getByRole("button", { name: AGENT_SYSTEMS }));
    expect(screen.getAllByRole("option")).toEqual([article]);
  });

  it("keeps article matches available when the path request fails", async () => {
    loadPaths.mockRejectedValueOnce(new Error("Search paths unavailable"));
    render(<PaletteHarness />);
    await screen.findByText(
      "Couldn't load all search results. Close search and try again."
    );
    const input = screen.getByRole("combobox", { name: SEARCH_NAME });
    fireEvent.change(input, { target: { value: "loop" } });
    fireEvent.click(await screen.findByRole("option", { name: AGENT_LOOP }));
    expect(pushed).toEqual(["/articles/agent-loop-pattern"]);
    expect(loadPaths).toHaveBeenCalledTimes(1);
  });

  it("follows a reading path hash on the current page and scrolls to it on repeat", async () => {
    const browser = window as unknown as {
      happyDOM: { setURL: (url: string) => void };
    };
    const original = window.location.href;
    browser.happyDOM.setURL("http://localhost/paths/");
    const scroll = mock();
    const target = document.createElement("section");
    target.id = readingPath.id;
    target.scrollIntoView = scroll;
    document.body.append(target);
    try {
      render(<PaletteHarness lang="en" startOpen={false} />);
      for (const attempt of [1, 2]) {
        fireEvent.click(screen.getByRole("button", { name: "Open search" }));
        const input = screen.getByRole("combobox", { name: SEARCH_NAME });
        fireEvent.change(input, { target: { value: readingPath.title.en } });
        fireEvent.click(
          await screen.findByRole("option", {
            name: `${readingPath.title.en} Reading path`,
          })
        );
        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
        expect(window.location.hash).toBe(`#${readingPath.id}`);
        if (attempt === 1) {
          scroll.mockClear();
        }
      }
      expect(scroll).toHaveBeenCalledTimes(1);
      expect(pushed).toEqual([]);
    } finally {
      target.remove();
      browser.happyDOM.setURL(original);
    }
  });
});
