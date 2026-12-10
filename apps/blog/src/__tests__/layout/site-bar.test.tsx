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

import type { ArticleHeading } from "@/app/(blog)/articles/service";
import {
  ArticleNavProvider,
  PublishArticleNav,
} from "@/components/article-nav-context";
import { SearchProvider } from "@/components/search/search-provider";
import { TweaksProvider } from "@/components/tweaks/tweaks-provider";
import { createNextNavigationMock } from "@/test-support/next-navigation-mock";

let pathname = "/";
mock.module("next/navigation", () =>
  createNextNavigationMock({ usePathname: () => pathname })
);

const { SiteBar } = await import("@/app/(blog)/(layout)/header");

const HEADINGS: ArticleHeading[] = [
  { depth: 2, id: "intro", text: "Introduction" },
  { depth: 2, id: "details", text: "Details" },
];
const agent = createAgent();
const THEME_SWITCH_NAME = /switch to (?:light|dark) mode/iu;
const RSS_LINK_NAME = /rss/iu;
const REMOVED_LANGUAGE_LINK_NAME = /Read in (?<language>English|Chinese)/iu;
const CHINESE_LANGUAGE_LINK_NAME = /繁體中文/iu;

function Providers({ children }: { children: ReactNode }) {
  return (
    <TweaksProvider>
      <ArticleNavProvider>
        <SearchProvider>{children}</SearchProvider>
      </ArticleNavProvider>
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
    <Providers>
      {article ? (
        <PublishArticleNav
          headings={HEADINGS}
          readingTime={8}
          slug="example"
          translationHref={translationHref}
        />
      ) : null}
      <SiteBar />
    </Providers>
  );
}

function expectGlobalControls() {
  expect(
    screen.getAllByRole("button", { name: "Search articles" })
  ).toHaveLength(1);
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
    render(
      <Providers>
        <PublishArticleNav headings={[]} slug="empty" />
        <SiteBar />
      </Providers>
    );
    expect(screen.queryByRole("button", { name: "Contents" })).toBeNull();
  });

  it("opens the mobile menu with routes and no language choices", async () => {
    renderSiteBar("/");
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
