import { afterEach, beforeEach, describe, expect, it, mock } from "bun:test";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { createAgent } from "@ui-sdk/react/agent";
import type { ReactNode } from "react";
import { renderToString } from "react-dom/server";

import { BlogShell } from "@/app/(blog)/(layout)/blog-shell";
import type { ArticleHeading } from "@/app/(blog)/articles/service";
import type { ArticleNav } from "@/components/article-nav-context";
import { useArticleNav } from "@/components/article-nav-context";
import { TweaksProvider } from "@/components/tweaks/tweaks-provider";
import { TWEAKS_STORAGE_KEY } from "@/components/tweaks/types";
import { createNextNavigationMock } from "@/test-support/next-navigation-mock";

let pathname = "/";

const HEADINGS: ArticleHeading[] = [
  { depth: 2, id: "intro", text: "Introduction" },
  { depth: 2, id: "details", text: "Details" },
];
const agent = createAgent();
const THEME_SWITCH_NAME = /switch to (?:light|dark) mode/iu;
const RSS_LINK_NAME = /rss/iu;
const REMOVED_LANGUAGE_LINK_NAME = /Read in (?<language>English|Chinese)/iu;
const CHINESE_LANGUAGE_LINK_NAME = /繁體中文/iu;
const CURRENT_ARTICLE_LABEL = "Current article";
const FOCUS_MODE_SWITCH_NAME = /hide the site bar/iu;

function ArticleNavDetails() {
  const nav = useArticleNav();
  return <output aria-label={CURRENT_ARTICLE_LABEL}>{nav?.slug}</output>;
}

function page(
  nav: ArticleNav | null,
  {
    children,
    lang,
  }: {
    children?: ReactNode;
    lang?: string;
  } = {}
) {
  return (
    <TweaksProvider>
      <BlogShell articleNav={nav} lang={lang}>
        {children}
      </BlogShell>
    </TweaksProvider>
  );
}

function renderSiteBar(
  route: string,
  article = false,
  translationHref?: string
) {
  pathname = route;
  return render(
    page(
      article
        ? {
            headings: HEADINGS,
            readingTime: 8,
            slug: "example",
            translationHref,
          }
        : null
    )
  );
}

function expectGlobalControls(searchName = "Search site") {
  expect(screen.getAllByRole("button", { name: searchName })).toHaveLength(1);
  expect(
    screen.getAllByRole("button", { name: "Display and language" })
  ).toHaveLength(1);
  expect(screen.getAllByRole("button", { name: "Menu" })).toHaveLength(1);
  expect(screen.queryByRole("button", { name: THEME_SWITCH_NAME })).toBeNull();
  expect(screen.queryByRole("button", { name: "Find in article" })).toBeNull();
  expect(screen.queryByRole("button", { name: "On this page" })).toBeNull();
}

interface HiddenArticleContext {
  chrome: HTMLElement;
  display: HTMLElement;
  header: HTMLElement;
  setScrollY: (value: number) => void;
}

async function withHiddenArticle(
  run: (context: HiddenArticleContext) => Promise<void>,
  links?: ReactNode
) {
  const previousHeight = window.innerHeight;
  pathname = "/articles/example";
  window.innerHeight = 800;
  const setScrollY = (value: number) => {
    Object.defineProperty(window, "scrollY", {
      configurable: true,
      value,
    });
  };
  setScrollY(900);
  const { unmount } = render(
    page(
      { headings: HEADINGS, readingTime: 8, slug: "example" },
      {
        children: (
          <article>
            <h2 id="intro">Introduction</h2>
            <h2 id="details">Details</h2>
            {links}
          </article>
        ),
      }
    )
  );
  try {
    const article = document.querySelector("article") as HTMLElement;
    Object.defineProperty(article, "offsetHeight", { value: 3000 });
    article.getBoundingClientRect = () => ({ top: -window.scrollY }) as DOMRect;
    for (const [id, top] of [
      ["intro", 300],
      ["details", 800],
    ] as const) {
      const heading = document.getElementById(id) as HTMLElement;
      heading.getBoundingClientRect = () =>
        ({ top: top - window.scrollY }) as DOMRect;
    }
    await act(async () => {
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => resolve())
      );
    });
    setScrollY(1000);
    fireEvent.scroll(window);

    const header = screen.getByRole("banner");
    const display = screen.getByRole("button", {
      name: "Display and language",
    });
    const chrome = display.parentElement as HTMLElement;
    await waitFor(() =>
      expect(header.className).toContain("max-rail:top-[-48px]")
    );
    await run({ chrome, display, header, setScrollY });
  } finally {
    unmount();
    window.innerHeight = previousHeight;
    setScrollY(0);
    document.body.innerHTML = "";
  }
}

// Other files persist tweaks (e.g. focusMode: true) that TweaksProvider would read.
beforeEach(() => {
  localStorage.clear();
  pathname = "/";
  mock.module("next/navigation", () =>
    createNextNavigationMock({ usePathname: () => pathname })
  );
});

afterEach(() => {
  cleanup();
});

describe("SiteBar", () => {
  it("renders exactly the shared tools on non-article pages", () => {
    renderSiteBar("/");
    expectGlobalControls();
  });

  it("renders exactly the shared tools on article pages", () => {
    renderSiteBar("/articles/example", true);
    expectGlobalControls();
    const progress = screen.getByRole("progressbar", {
      name: "Reading progress",
    });
    expect(progress.className).toContain("bottom-0");
    expect(progress.className).not.toContain("lg:pointer-fine:top-0");
  });

  it("marks Articles active in zh-TW without a primary language link", () => {
    renderSiteBar("/zh-TW/articles");
    expect(
      screen
        .getByRole("link", { name: "Articles" })
        .getAttribute("aria-current")
    ).toBe("page");
    expect(
      screen.queryByRole("link", { name: REMOVED_LANGUAGE_LINK_NAME })
    ).toBeNull();
  });

  it("does not render a language link in the primary header", () => {
    renderSiteBar("/articles/example", true, "/zh-TW/articles/example");
    expect(
      screen.queryByRole("link", { name: REMOVED_LANGUAGE_LINK_NAME })
    ).toBeNull();
  });

  it("opens a single-heading drawer from the running head", async () => {
    pathname = "/articles/open-questions";
    render(
      page({
        headings: [{ depth: 2, id: "only", text: "Only heading" }],
        readingTime: 4,
        slug: "open-questions",
      })
    );
    fireEvent.click(screen.getByRole("button", { name: "Contents" }));
    const dialog = await screen.findByRole("dialog", { name: "On this page" });
    expect(
      within(dialog).getByRole("link", { name: "Only heading" })
    ).toBeTruthy();
    fireEvent.keyDown(dialog, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("opens a single-heading drawer from the focus-mode contents control", async () => {
    localStorage.setItem(
      TWEAKS_STORAGE_KEY,
      JSON.stringify({ focusMode: true })
    );
    pathname = "/articles/open-questions";
    render(
      page({
        headings: [{ depth: 2, id: "only", text: "Only heading" }],
        readingTime: 4,
        slug: "open-questions",
      })
    );
    fireEvent.click(screen.getByRole("button", { name: "On this page" }));
    const dialog = await screen.findByRole("dialog", { name: "On this page" });
    expect(
      within(dialog).getByRole("link", { name: "Only heading" })
    ).toBeTruthy();
    fireEvent.keyDown(dialog, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("opens contents from the running head", async () => {
    renderSiteBar("/articles/example", true);
    const trigger = screen.getByRole("button", { name: "Contents" });
    const label = Array.from(trigger.querySelectorAll("span")).find(
      (span) => span.textContent === "Contents"
    );
    expect(trigger.className).toContain("@container");
    expect(label?.className).toContain("min-w-0");
    expect(label?.className).toContain("truncate");
    expect(label?.className).not.toContain("shrink-0");
    expect(label?.className).not.toContain("@max-[19em]:hidden");
    act(() => trigger.focus());
    fireEvent.click(trigger);
    const dialog = await screen.findByRole("dialog", { name: "On this page" });
    expect(dialog.getAttribute("data-side")).toBe("left");
    expect(trigger.getAttribute("aria-controls")).toBe(dialog.id);
    expect(
      within(dialog).getByRole("link", { name: "Introduction" })
    ).toBeTruthy();
    expect(within(dialog).getByRole("link", { name: "Details" })).toBeTruthy();
    await waitFor(() => expect(document.activeElement === dialog).toBe(true));
    fireEvent.keyDown(dialog, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(document.activeElement === trigger).toBe(true));
  });

  it("keeps the empty running head non-interactive", () => {
    pathname = "/articles/empty";
    render(page({ headings: [], slug: "empty" }));
    expect(screen.queryByRole("button", { name: "Contents" })).toBeNull();
  });

  it("gives Contents a list cue and remaining time with an active section", async () => {
    const longHeading =
      "A very long translated section heading that must stay truncated safely in the strip";
    const previousHeight = window.innerHeight;
    pathname = "/articles/long";
    window.innerHeight = 800;
    Object.defineProperty(window, "scrollY", {
      configurable: true,
      value: 900,
    });
    const { unmount } = render(
      page(
        {
          headings: [
            { depth: 2, id: "intro", text: "Introduction" },
            { depth: 2, id: "details", text: longHeading },
          ],
          readingTime: 8,
          slug: "long",
        },
        {
          children: (
            <article>
              <h2 id="intro">Introduction</h2>
              <h2 id="details">{longHeading}</h2>
            </article>
          ),
        }
      )
    );
    try {
      const article = document.querySelector("article") as HTMLElement;
      Object.defineProperty(article, "offsetHeight", { value: 3000 });
      article.getBoundingClientRect = () =>
        ({ top: -window.scrollY }) as DOMRect;
      for (const [id, top] of [
        ["intro", 300],
        ["details", 800],
      ] as const) {
        const heading = document.getElementById(id) as HTMLElement;
        heading.getBoundingClientRect = () =>
          ({ top: top - window.scrollY }) as DOMRect;
      }
      await act(async () => {
        await new Promise<void>((resolve) =>
          requestAnimationFrame(() => resolve())
        );
      });
      const trigger = await screen.findByRole("button", {
        name: `Contents: ${longHeading}`,
      });
      expect(trigger.className).toContain("@container");
      expect(trigger.textContent).toContain("Contents");
      expect(trigger.textContent).toContain(longHeading);
      expect(trigger.textContent).toContain("min left");
      expect(trigger.querySelector("svg")).not.toBeNull();

      const spans = Array.from(trigger.querySelectorAll("span"));
      const label = spans.find((span) => span.textContent === "Contents");
      const separators = trigger.querySelectorAll('span[aria-hidden="true"]');
      const section = spans.find((span) => span.textContent === longHeading);
      const time = spans.find((span) => span.textContent?.includes("min left"));
      expect(label?.className).toContain("shrink-0");
      expect(label?.className).toContain("@max-[19em]:hidden");
      expect(label?.className).not.toContain("truncate");
      expect(separators).toHaveLength(2);
      expect(separators[0]?.className).toContain("@max-[19em]:hidden");
      expect(separators[1]?.className).not.toContain("@max-[19em]:hidden");
      expect(section?.className).toContain("min-w-0");
      expect(section?.className).toContain("truncate");
      expect(time?.className).toContain("shrink-0");
      expect(time?.className).toContain("whitespace-nowrap");
    } finally {
      unmount();
      window.innerHeight = previousHeight;
      Object.defineProperty(window, "scrollY", {
        configurable: true,
        value: 0,
      });
      document.body.innerHTML = "";
    }
  });

  it("reveals hidden chrome on keyboard focus and keeps it visible while scrolling", async () => {
    await withHiddenArticle(async ({ header, display, chrome, setScrollY }) => {
      expect(chrome.className).toContain("opacity-0");
      expect(chrome.className).toContain(
        "[header:has(:focus-visible)_&]:pointer-events-auto"
      );
      expect(chrome.className).toContain(
        "[header:has(:focus-visible)_&]:opacity-100"
      );
      expect(display.closest("[inert]")).toBeNull();
      expect(header.className).toContain("rail:top-[-45px]");
      expect(header.className).toContain("max-rail:top-[-48px]");
      expect(header.className).toContain("duration-[120ms]");
      expect(header.className).toContain(
        "rail:[&:has(:focus-visible)]:translate-y-[45px]"
      );
      expect(header.className).toContain(
        "max-rail:[&:has(:focus-visible)]:translate-y-[48px]"
      );
      expect(header.className).toContain(
        "[&:has(:focus-visible)]:transition-none"
      );
      expect(header.className).not.toContain(":has(:focus-visible)]:top-0");

      // Pointer modality leaves the bar hidden; Shift+Tab from the running
      // head reveals chrome before focus moves into the previously hidden
      // row, avoiding an off-screen focus scroll.
      const contents = header.querySelector<HTMLButtonElement>(
        "[data-running-head]"
      );
      expect(contents).not.toBeNull();
      fireEvent.pointerDown(document.body);
      act(() => contents?.focus());
      expect(header.className).toContain("max-rail:top-[-48px]");
      fireEvent.keyDown(document, { key: "Tab", shiftKey: true });
      expect(header.className).not.toContain("max-rail:top-[-48px]");

      act(() => display.focus());
      await waitFor(() =>
        expect(header.className).not.toContain("max-rail:top-[-48px]")
      );
      expect(chrome.className).not.toContain("opacity-0");
      expect(chrome.className).not.toContain("pointer-events-none");

      setScrollY(1300);
      fireEvent.scroll(window);
      expect(header.className).not.toContain("max-rail:top-[-48px]");
      expect(document.activeElement).toBe(display);

      const main = screen.getByRole("main");
      act(() => main.focus());
      await waitFor(() =>
        expect(header.className).toContain("max-rail:top-[-48px]")
      );
      fireEvent.pointerDown(document.body);
      act(() => display.focus());
      expect(header.className).toContain("max-rail:top-[-48px]");
    });
  });

  it("does not reveal hidden chrome when reverse-tabbing between article links", async () => {
    await withHiddenArticle(
      async ({ header, chrome, display }) => {
        expect(chrome.className).toContain("opacity-0");

        const before = screen.getByRole("link", { name: "Before" });
        const sao = screen.getByRole("link", { name: "SAO" });
        const inference = screen.getByRole("link", { name: "inference" });

        act(() => inference.focus());
        fireEvent.keyDown(document, { key: "Tab", shiftKey: true });
        expect(header.className).toContain("max-rail:top-[-48px]");

        act(() => sao.focus());
        fireEvent.keyDown(document, { key: "Tab", shiftKey: true });
        expect(header.className).toContain("max-rail:top-[-48px]");

        act(() => before.focus());
        fireEvent.keyDown(document, { key: "Tab", shiftKey: true });
        expect(header.className).not.toContain("max-rail:top-[-48px]");

        // Pointer focus in the article can leave main focused. Reverse Tab
        // defers to the actual focus target instead of lifting chrome early.
        fireEvent.pointerDown(sao);
        const main = screen.getByRole("main");
        act(() => main.focus());
        await waitFor(() =>
          expect(header.className).toContain("max-rail:top-[-48px]")
        );
        fireEvent.keyDown(document, { key: "Tab", shiftKey: true });
        expect(header.className).toContain("max-rail:top-[-48px]");

        // An article link receiving focus keeps the bar hidden...
        act(() => sao.focus());
        expect(header.className).toContain("max-rail:top-[-48px]");

        // ...while focus actually landing in the header keeps it visible.
        const contents = header.querySelector<HTMLButtonElement>(
          "[data-running-head]"
        );
        expect(contents).not.toBeNull();
        act(() => contents?.focus());
        expect(header.className).not.toContain("max-rail:top-[-48px]");

        // Leaving the header un-pins; keyboard focus on the skip link pins it.
        act(() => sao.focus());
        await waitFor(() =>
          expect(header.className).toContain("max-rail:top-[-48px]")
        );
        const skipLink = screen.getByRole("link", { name: "Skip to content" });
        act(() => skipLink.focus());
        expect(header.className).not.toContain("max-rail:top-[-48px]");

        // Pointer interaction releases the pin; Tab from the focused skip
        // link still reveals chrome before it reaches the hidden row.
        fireEvent.pointerDown(document.body);
        expect(header.className).toContain("max-rail:top-[-48px]");
        fireEvent.keyDown(document, { key: "Tab" });
        expect(header.className).not.toContain("max-rail:top-[-48px]");

        // Forward Tab from pointer-focused chrome defers to actual focus:
        // chrome stays hidden when the next target is in main.
        act(() => sao.focus());
        await waitFor(() =>
          expect(header.className).toContain("max-rail:top-[-48px]")
        );
        fireEvent.pointerDown(display);
        act(() => display.focus());
        expect(header.className).toContain("max-rail:top-[-48px]");
        fireEvent.keyDown(document, { key: "Tab" });
        expect(header.className).toContain("max-rail:top-[-48px]");
        act(() => before.focus());
        expect(header.className).toContain("max-rail:top-[-48px]");
      },
      <>
        <a href="/before">Before</a>
        <a href="/sao">SAO</a>
        <a href="/inference">inference</a>
      </>
    );
  });

  it("keeps keyboard focus on settings visible after focus-mode exit until pointer or touch", async () => {
    await withHiddenArticle(async ({ header, setScrollY }) => {
      setScrollY(800);
      fireEvent.scroll(window);
      await waitFor(() =>
        expect(header.className).not.toContain("max-rail:top-[-48px]")
      );

      const settings = screen.getByRole("button", {
        name: "Display and language",
      });
      fireEvent.click(settings);
      const toggle = await screen.findByRole("switch", {
        name: FOCUS_MODE_SWITCH_NAME,
      });
      fireEvent.pointerDown(toggle);
      fireEvent.click(toggle);
      const exit = await screen.findByRole("button", {
        name: "Exit focus mode",
      });
      await waitFor(() => expect(document.activeElement).toBe(exit));

      fireEvent.keyDown(document, { key: "Enter" });
      fireEvent.click(exit);
      await waitFor(() => expect(document.activeElement).toBe(settings));
      await act(async () => {
        await new Promise<void>((resolve) =>
          requestAnimationFrame(() => resolve())
        );
      });

      setScrollY(1100);
      fireEvent.scroll(window);
      await act(async () => {
        await new Promise<void>((resolve) => setTimeout(resolve, 60));
      });
      expect(header.className).not.toContain("max-rail:top-[-48px]");
      expect(document.activeElement).toBe(settings);

      fireEvent.pointerDown(document.body);
      expect(header.className).toContain("max-rail:top-[-48px]");
    });
  });

  it("makes the collapsed chrome inert in focus mode while keeping focus controls operable", async () => {
    localStorage.setItem(
      TWEAKS_STORAGE_KEY,
      JSON.stringify({ focusMode: true })
    );
    renderSiteBar("/articles/example", true);
    const header = screen.getByRole("banner");
    const inertChrome = header.querySelector("[inert]");
    expect(inertChrome).not.toBeNull();
    const progress = screen.getByRole("progressbar", {
      name: "Reading progress",
    });
    expect(progress).toBeTruthy();
    expect(progress.className).toContain("z-50");
    expect(progress.className).toContain("lg:pointer-fine:top-0");
    expect(progress.className).toContain("lg:pointer-fine:bottom-auto");
    expect(
      inertChrome?.querySelector('button[aria-label="Menu"]')
    ).not.toBeNull();
    expect(
      inertChrome?.querySelector('button[aria-label="Display and language"]')
    ).not.toBeNull();
    const exit = screen.getByRole("button", { name: "Exit focus mode" });
    expect(exit.closest("[inert]")).toBeNull();
    const contents = screen.getByRole("button", { name: "On this page" });
    expect(contents.closest("[inert]")).toBeNull();
    fireEvent.click(contents);
    const dialog = await screen.findByRole("dialog", { name: "On this page" });
    expect(
      within(dialog).getByRole("link", { name: "Introduction" })
    ).toBeTruthy();
  });

  it("leaves focus alone when focus mode is persisted on a deep link", async () => {
    localStorage.setItem(
      TWEAKS_STORAGE_KEY,
      JSON.stringify({ focusMode: true })
    );
    pathname = "/zh-TW/articles/asynchronous-rl-for-llms";
    const originalUrl = window.location.href;
    history.replaceState(
      null,
      "",
      `${originalUrl.split("#")[0]}#a-deep-link-heading`
    );
    try {
      render(page({ headings: HEADINGS, slug: "example" }, { lang: "zh-TW" }));
      await act(async () => {
        await new Promise<void>((resolve) =>
          requestAnimationFrame(() => resolve())
        );
      });
      expect(
        screen.getByRole("button", { name: "Exit focus mode" })
      ).toBeTruthy();
      expect(document.activeElement).toBe(document.body);
    } finally {
      history.replaceState(null, "", originalUrl);
    }
  });

  it("moves focus to Exit on focus-mode entry and back to settings on exit", async () => {
    renderSiteBar("/articles/example", true);
    const settings = screen.getByRole("button", {
      name: "Display and language",
    });
    fireEvent.click(settings);
    fireEvent.click(
      await screen.findByRole("switch", { name: FOCUS_MODE_SWITCH_NAME })
    );
    const exit = await screen.findByRole("button", {
      name: "Exit focus mode",
    });
    await waitFor(() => expect(document.activeElement).toBe(exit));
    expect(
      screen.getByRole("link", { name: "Skip to content" }).closest("[inert]")
    ).toBeNull();

    fireEvent.click(exit);
    await waitFor(() => expect(document.activeElement).toBe(settings));
    expect(settings.closest("[inert]")).toBeNull();
  });

  it("keeps the article contents reachable from the focus controls", async () => {
    localStorage.setItem(
      TWEAKS_STORAGE_KEY,
      JSON.stringify({ focusMode: true })
    );
    renderSiteBar("/articles/example", true);
    const focusPlate = screen.getByRole("button", {
      name: "Exit focus mode",
    }).parentElement as HTMLElement;
    fireEvent.click(
      within(focusPlate).getByRole("button", { name: "On this page" })
    );
    const dialog = await screen.findByRole("dialog", { name: "On this page" });
    expect(within(dialog).getByRole("link", { name: "Details" })).toBeTruthy();
  });

  it("prerenders the reader controls and body under one shell", () => {
    pathname = "/articles/example";
    const html = renderToString(
      page(
        { headings: HEADINGS, slug: "example" },
        { children: <ArticleNavDetails /> }
      )
    );
    const container = document.createElement("div");
    container.innerHTML = html;
    const markup = within(container);
    expect(markup.getAllByRole("banner")).toHaveLength(1);
    expect(markup.getAllByRole("contentinfo")).toHaveLength(1);
    expect(markup.getByRole("button", { name: "Contents" })).toBeTruthy();
    expect(
      within(markup.getByRole("main")).getByRole("status", {
        name: CURRENT_ARTICLE_LABEL,
      }).textContent
    ).toBe("example");

    container.innerHTML = renderToString(<ArticleNavDetails />);
    expect(
      markup.getByRole("status", { name: CURRENT_ARTICLE_LABEL }).textContent
    ).toBe("");
    render(<ArticleNavDetails />);
    expect(
      screen.getByRole("status", { name: CURRENT_ARTICLE_LABEL }).textContent
    ).toBe("");
  });

  it("uses the next article's nav, then drops it on the translated index", async () => {
    pathname = "/articles/example";
    const { rerender } = render(
      page(
        { headings: HEADINGS, slug: "example" },
        { children: <ArticleNavDetails /> }
      )
    );
    expect(
      screen.getByRole("status", { name: CURRENT_ARTICLE_LABEL }).textContent
    ).toBe("example");
    expect(screen.getByRole("button", { name: "Contents" })).toBeTruthy();

    pathname = "/zh-TW/articles/translated";
    rerender(
      page(
        {
          headings: [
            { depth: 2, id: "summary", text: "摘要" },
            { depth: 2, id: "references", text: "參考資料" },
          ],
          slug: "translated",
          translationHref: "/articles/translated",
        },
        { children: <ArticleNavDetails />, lang: "zh-TW" }
      )
    );
    expect(
      screen.getByRole("status", { name: CURRENT_ARTICLE_LABEL }).textContent
    ).toBe("translated");
    expect(screen.getByRole("main").lang).toBe("zh-TW");
    expect(screen.getByRole("banner").lang).toBe("");
    fireEvent.click(screen.getByRole("button", { name: "Contents" }));
    const contents = await screen.findByRole("dialog", {
      name: "On this page",
    });
    expect(within(contents).getByRole("link", { name: "摘要" })).toBeTruthy();
    expect(
      within(contents).queryByRole("link", { name: "Details" })
    ).toBeNull();
    fireEvent.keyDown(contents, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    pathname = "/zh-TW/articles";
    rerender(page(null, { children: <ArticleNavDetails />, lang: "zh-TW" }));
    expect(
      screen.getByRole("status", { name: CURRENT_ARTICLE_LABEL }).textContent
    ).toBe("");
    expect(screen.queryByRole("button", { name: "Contents" })).toBeNull();
    expect(screen.getAllByRole("banner")).toHaveLength(1);
    expect(screen.getAllByRole("main")).toHaveLength(1);
    expect(screen.getAllByRole("contentinfo")).toHaveLength(1);
    expectGlobalControls("搜尋本站");
  });

  it("opens the mobile menu with routes and no language choices", async () => {
    renderSiteBar("/");
    expect(screen.queryByRole("link", { name: "Journal" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Menu" }));
    const dialog = await screen.findByRole("dialog", { name: "Howardism" });
    expect(dialog.getAttribute("data-side")).toBe("top");
    const menu = within(dialog);
    expect(menu.getByRole("button", { name: "Close" })).toBeTruthy();
    const home = menu.getAllByRole("link", { name: "Home" });
    expect(home.map((link) => link.getAttribute("href"))).toEqual(["/", "/"]);
    expect(home.map((link) => link.textContent)).toEqual(["H", "Home"]);
    const navigation = within(
      menu.getByRole("navigation", { name: "Mobile primary" })
    );
    for (const route of ["Home", "Articles", "Questions", "Shelf"]) {
      expect(navigation.getByRole("link", { name: route })).toBeTruthy();
    }
    expect(navigation.queryByRole("link", { name: "Journal" })).toBeNull();
    expect(menu.queryByText("English")).toBeNull();
    expect(
      menu.queryByRole("link", { name: CHINESE_LANGUAGE_LINK_NAME })
    ).toBeNull();
    expect(menu.queryByRole("link", { name: RSS_LINK_NAME })).toBeNull();
    expect(menu.queryByText("Quick Navigation")).toBeNull();

    const articles = navigation.getByRole("link", { name: "Articles" });
    expect(articles.getAttribute("href")).toBe("/articles");
    fireEvent.click(articles);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("exposes the mobile menu and contents drawers to the SDK agent", async () => {
    renderSiteBar("/articles/example", true);
    for (const label of ["Menu", "Contents"]) {
      const drawer = agent.snapshot().find((entry) => entry.label === label);
      expect(drawer?.actions).toContain("setOpen");
      if (!drawer) {
        throw new Error(`Missing drawer named ${label}`);
      }
      await act(async () => {
        const opened = await agent.act({
          steps: [{ ref: drawer.ref, action: "setOpen", args: [true] }],
        });
        expect(opened.error?.message).toBeUndefined();
        expect(opened.ok).toBe(true);
      });
      const dialog = await screen.findByRole("dialog");
      fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    }
  });

  it("includes the skip-to-content link", () => {
    renderSiteBar("/");
    expect(
      screen.getByRole("link", { name: "Skip to content" }).getAttribute("href")
    ).toBe("#main-content");
  });
});
