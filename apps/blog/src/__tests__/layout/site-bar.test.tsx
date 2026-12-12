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

  it("opens contents from the running head", async () => {
    renderSiteBar("/articles/example", true);
    const trigger = screen.getByRole("button", { name: "Contents" });
    trigger.focus();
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
    expect(
      screen.getByRole("link", { name: "Journal" }).getAttribute("href")
    ).toBe("/essays");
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
    expect(
      navigation.getByRole("link", { name: "Journal" }).getAttribute("href")
    ).toBe("/essays");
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
