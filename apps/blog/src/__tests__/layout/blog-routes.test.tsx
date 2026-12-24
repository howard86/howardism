import { afterEach, beforeEach, describe, expect, it, spyOn } from "bun:test";
import { cleanup, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { renderToReadableStream } from "react-dom/server";
import JournalLayout from "@/app/(blog)/(journal)/layout";
import ZhArticle, {
  generateStaticParams as translatedParams,
} from "@/app/(blog)/[locale]/articles/[slug]/page";
import ZhArticlesIndex from "@/app/(blog)/[locale]/articles/page";
import LocaleLayout from "@/app/(blog)/[locale]/layout";
import Archive, {
  metadata as archiveMetadata,
} from "@/app/(blog)/archive/page";
import Article from "@/app/(blog)/articles/[slug]/page";
import DomainIndex, {
  generateStaticParams as domainParams,
} from "@/app/(blog)/articles/domain/[domain]/page";
import ArticlesIndex from "@/app/(blog)/articles/page";
import { getReleaseHistory } from "@/app/(blog)/articles/service";
import KindIndex, {
  generateStaticParams as kindParams,
} from "@/app/(blog)/articles/tag/[tag]/page";
import TagIndex, {
  generateStaticParams as tagParams,
} from "@/app/(blog)/articles/tagged/[tag]/page";
import CompareLayout from "@/app/(blog)/compare/layout";
import RouteError from "@/app/(blog)/error";
import NotFound from "@/app/(blog)/not-found";
import Home from "@/app/(blog)/page";
import Questions from "@/app/(blog)/questions/page";
import Shelf from "@/app/(blog)/shelf/page";
import Showreel from "@/app/(blog)/showreel/page";
import AppRouteError from "@/app/error";
import AppNotFound from "@/app/not-found";
import { useArticleNav } from "@/components/article-nav-context";
import { FragmentHistory } from "@/components/fragment-history";
import { TweaksProvider } from "@/components/tweaks/tweaks-provider";
import { resetReadingStoreCache } from "@/lib/reading-store";
import { resetShelfManifestCache } from "@/lib/shelf-manifest";

// TweaksProvider writes theme, size and language onto <html> and into storage;
// restore both so later files in the shared process start from a clean page.
let htmlAttributes: [string, string][] = [];

beforeEach(() => {
  htmlAttributes = [...document.documentElement.attributes].map(
    ({ name, value }) => [name, value]
  );
});

afterEach(() => {
  cleanup();
  for (const { name } of [...document.documentElement.attributes]) {
    document.documentElement.removeAttribute(name);
  }
  for (const [name, value] of htmlAttributes) {
    document.documentElement.setAttribute(name, value);
  }
  localStorage.clear();
  // The Shelf route reads the reading store and asks for the manifest; both
  // cache at module level, and a stale cache hides what the next file seeds.
  resetReadingStoreCache();
  resetShelfManifestCache();
});

/** Mounts a route with the client components the (blog) root layout supplies. */
function mount(page: ReactNode) {
  return render(
    <>
      <FragmentHistory />
      <TweaksProvider>{page}</TweaksProvider>
    </>
  );
}

/** Shows the article nav a client render sees without any provider. */
function ArticleNavProbe() {
  return <output aria-label="Article nav">{useArticleNav()?.slug}</output>;
}

/**
 * Server-renders a route whose tree contains async server components. React's
 * server renderer leaves every provider's value on its context object when async
 * work finishes, which makes later client renders in this process see stale
 * tweaks and article nav. It unwinds them when the next root starts rendering,
 * so finish with an empty one.
 */
async function serverMarkup(page: ReactNode) {
  try {
    const stream = await renderToReadableStream(
      <TweaksProvider>{page}</TweaksProvider>
    );
    await stream.allReady;
    const container = document.createElement("div");
    container.innerHTML = await new Response(stream).text();
    return container;
  } finally {
    const empty = await renderToReadableStream(null);
    await empty.allReady;
  }
}

function expectSharedShell() {
  expect(screen.getAllByRole("banner")).toHaveLength(1);
  expect(screen.getAllByRole("contentinfo")).toHaveLength(1);
  expect(document.querySelector("main")?.hasAttribute("lang")).toBe(false);
}

function firstParams<Params extends object>(params: Params[]): Params {
  const [first] = params;
  if (!first) {
    throw new Error("Expected a prerendered route in the prepared content");
  }
  return first;
}

describe("blog route shells", () => {
  it.each([
    ["/", Home],
    ["/articles", ArticlesIndex],
    [
      "/articles/domain/[domain]",
      () =>
        DomainIndex({ params: Promise.resolve(firstParams(domainParams())) }),
    ],
    [
      "/articles/tag/[tag]",
      () => KindIndex({ params: Promise.resolve(firstParams(kindParams())) }),
    ],
    [
      "/articles/tagged/[tag]",
      async () =>
        TagIndex({ params: Promise.resolve(firstParams(await tagParams())) }),
    ],
    ["/questions", Questions],
    ["/shelf", Shelf],
    ["/showreel", Showreel],
    ["/archive", Archive],
  ] as const)("provides the shared shell for %s", async (_path, page) => {
    mount(await page());
    expectSharedShell();
  });

  it("records a jump to a fragment of the page, so Back returns to it", async () => {
    const replaceState = spyOn(window.history, "replaceState");
    try {
      mount(await Home());
      window.location.hash = "#main-content";
      window.dispatchEvent(new Event("hashchange"));
      expect(replaceState).toHaveBeenCalledWith(null, "", window.location.href);
    } finally {
      replaceState.mockRestore();
      window.location.hash = "";
    }
  });

  it("records a jump on the journal pages, which use their own shell", () => {
    const replaceState = spyOn(window.history, "replaceState");
    try {
      mount(<JournalLayout>essays</JournalLayout>);
      window.location.hash = "#main-content";
      window.dispatchEvent(new Event("hashchange"));
      expect(replaceState).toHaveBeenCalledWith(null, "", window.location.href);
    } finally {
      replaceState.mockRestore();
      window.location.hash = "";
    }
  });

  it("sets release archive metadata on the archive route", () => {
    expect(archiveMetadata.title).toBe("Wiki Release Archive");
  });

  it("shows the newest two issues on the homepage in release order", async () => {
    const { releases } = await getReleaseHistory();
    const { container } = mount(await Home());
    const issues = [...container.querySelectorAll("[data-release-number]")];
    expect(
      issues.map((issue) => Number(issue.getAttribute("data-release-number")))
    ).toEqual(
      releases
        .slice(-2)
        .reverse()
        .map(({ no }) => no)
    );
    if (releases.length > 0) {
      expect(container.querySelector('a[href="#this-issue"]')).toBeTruthy();
      expect(container.querySelector("#this-issue")).toBe(issues[0]);
      expect(issues[0].closest("details")?.open).toBe(false);
    }
  });

  it("links the homepage to the showreel", async () => {
    mount(await Home());
    const link = screen.getByRole("link", {
      name: "Watch the 30-second showreel →",
    });
    expect(link.getAttribute("href")).toBe("/showreel");
  });

  it("provides the shared shell around the compare body", () => {
    mount(CompareLayout({ children: <p>compare body</p> }));
    expectSharedShell();
    expect(
      screen.getByRole("main").contains(screen.getByText("compare body"))
    ).toBe(true);
  });

  it("keeps the shared shell around the not-found and error boundaries", () => {
    for (const page of [
      NotFound(),
      RouteError({ error: new Error("boom"), reset: () => undefined }),
    ]) {
      mount(page);
      expectSharedShell();
      cleanup();
    }
  });

  it("keeps app-level boundaries free of the shell above the root layout", () => {
    // The shell's header needs TweaksProvider from the (blog) root layout,
    // which does not wrap the app-level boundaries or the /_not-found page.
    for (const page of [
      AppNotFound(),
      AppRouteError({ error: new Error("boom"), reset: () => undefined }),
    ]) {
      mount(page);
      expect(screen.queryByRole("banner")).toBeNull();
      expect(screen.queryByRole("contentinfo")).toBeNull();
      cleanup();
    }
  });

  it("marks only the translated index content as zh-TW", async () => {
    mount(
      await LocaleLayout({
        children: await ZhArticlesIndex(),
        params: Promise.resolve({ locale: "zh-TW" }),
      })
    );
    expect(screen.getAllByRole("banner")).toHaveLength(1);
    expect(screen.getByRole("main").getAttribute("lang")).toBe("zh-TW");
  });

  it("renders the English and translated articles with reciprocal language links", async () => {
    const params = firstParams(translatedParams());
    const { slug } = params;
    const english = await serverMarkup(
      await Article({ params: Promise.resolve({ slug }) })
    );
    const translated = await serverMarkup(
      await LocaleLayout({
        children: await ZhArticle({ params: Promise.resolve(params) }),
        params: Promise.resolve(params),
      })
    );

    expect(english.querySelector("main")?.hasAttribute("lang")).toBe(false);
    expect(translated.querySelector("main")?.getAttribute("lang")).toBe(
      "zh-TW"
    );
    expect(
      english.querySelector('a[hreflang="zh-TW"]')?.getAttribute("href")
    ).toBe(`/zh-TW/articles/${slug}`);
    expect(
      translated.querySelector('a[hreflang="en"]')?.getAttribute("href")
    ).toBe(`/articles/${slug}`);

    render(<ArticleNavProbe />);
    expect(
      screen.getByRole("status", { name: "Article nav" }).textContent
    ).toBe("");
  });
});
