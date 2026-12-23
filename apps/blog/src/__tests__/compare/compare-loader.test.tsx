import { afterEach, describe, expect, it, mock } from "bun:test";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { createNextNavigationMock } from "@/test-support/next-navigation-mock";

const BASE_PATH = /^\/base(?=\/)/u;
const TRAILING_SLASH_RE = /\/$/u;
const QUERY_IDS_RE = /\?ids=/u;

mock.module("next/navigation", () =>
  createNextNavigationMock({
    usePathname: () => window.location.pathname.replace(BASE_PATH, ""),
    useSearchParams: () => new URLSearchParams(window.location.search),
  })
);

const {
  articleUrlFrom,
  CompareLoader,
  extractArticleBody,
  extractArticleTitle,
} = await import("@/app/(blog)/compare/compare-loader");

const pageFor = (slug: string) =>
  `<html><head><title>Page ${slug}</title></head><body><header><h1>Title ${slug}</h1></header><article><div class="prose max-w-none" data-article-body><p>${slug} body</p></div></article></body></html>`;

const realFetch = globalThis.fetch;
const originalHref = window.location.href;
const setURL = (url: string) =>
  (
    window as unknown as { happyDOM: { setURL: (next: string) => void } }
  ).happyDOM.setURL(url);
const requested: string[] = [];

function stubFetch(status = 200) {
  globalThis.fetch = mock((input: RequestInfo | URL) => {
    const url = String(input);
    requested.push(url);
    const slug = url.split("/").filter(Boolean).pop() ?? "";
    return Promise.resolve(new Response(pageFor(slug), { status }));
  }) as unknown as typeof fetch;
}

function mockFetch(
  implementation: (...args: Parameters<typeof realFetch>) => Promise<Response>
) {
  const fetch = mock(implementation);
  globalThis.fetch = Object.assign(fetch, { preconnect: realFetch.preconnect });
  return fetch;
}

afterEach(() => {
  cleanup();
  globalThis.fetch = realFetch;
  setURL(originalHref);
  requested.length = 0;
});

describe("extractArticleBody", () => {
  it("returns the prose wrapper, classes included", () => {
    const body = extractArticleBody(pageFor("alpha"));
    expect(body).toContain('class="prose max-w-none"');
    expect(body).toContain("<p>alpha body</p>");
    expect(body).not.toContain("<h1>");
  });

  it("returns null for a page without an article body", () => {
    expect(extractArticleBody("<html><body>404</body></html>")).toBeNull();
  });
});

describe("extractArticleTitle", () => {
  it("returns the page heading", () => {
    expect(extractArticleTitle(pageFor("alpha"))).toBe("Title alpha");
  });

  it("falls back to the page title", () => {
    expect(extractArticleTitle("<title>Page title</title>")).toBe("Page title");
  });
});

describe("articleUrlFrom", () => {
  it("keeps the slash-less form of a Vercel /compare URL", () => {
    expect(articleUrlFrom("/compare", "alpha")).toBe("/articles/alpha");
    expect(articleUrlFrom("/base/compare", "alpha")).toBe(
      "/base/articles/alpha"
    );
  });

  it("adds a trailing slash when /compare/ has one (static export)", () => {
    expect(articleUrlFrom("/compare/", "alpha")).toBe("/articles/alpha/");
    expect(articleUrlFrom("/base/compare/", "alpha")).toBe(
      "/base/articles/alpha/"
    );
  });
});

describe("CompareLoader", () => {
  it("shows the empty state when ids are not slug-shaped", () => {
    stubFetch();
    setURL("http://localhost/compare/?ids=bad%20slug,---");
    render(<CompareLoader />);

    expect(screen.getByText("Nothing to compare.")).not.toBeNull();
    expect(requested).toHaveLength(0);
  });

  it("links the empty state to the shelf instead of the URL", () => {
    stubFetch();
    setURL("http://localhost/compare/?ids=bad%20slug,---");
    render(<CompareLoader />);

    const shelf = screen.getByRole("link", { name: "Go to your Shelf →" });
    expect(shelf.getAttribute("href")?.replace(TRAILING_SLASH_RE, "")).toBe(
      "/shelf"
    );
    expect(screen.queryByText(QUERY_IDS_RE)).toBeNull();
  });

  it("resolves ids into panels and loads each body", async () => {
    setURL(
      "http://localhost/base/compare/?ids=beta,ghost&ids=beta,alpha,delta"
    );
    globalThis.fetch = mock((input: RequestInfo | URL) => {
      const url = String(input);
      requested.push(url);
      const slug = url.split("/").filter(Boolean).pop() ?? "";
      return Promise.resolve(
        new Response(pageFor(slug), { status: slug === "ghost" ? 404 : 200 })
      );
    }) as unknown as typeof fetch;
    render(<CompareLoader />);

    await waitFor(() => {
      expect(screen.getByText("alpha body")).not.toBeNull();
      expect(screen.getByText("beta body")).not.toBeNull();
      expect(screen.getByRole("radio", { name: "Title beta" })).not.toBeNull();
      // An unknown slug (404) is dropped, as the old server-side title map did.
      expect(screen.getByText("Comparing 2 articles")).not.toBeNull();
    });
    expect(screen.queryByText("This article could not be loaded.")).toBeNull();
    expect(requested.sort()).toEqual([
      "/base/articles/alpha/",
      "/base/articles/beta/",
      "/base/articles/ghost/",
    ]);
  });

  it("shows the empty state when every id is unknown", async () => {
    stubFetch(404);
    setURL("http://localhost/compare/?ids=ghost,phantom");
    render(<CompareLoader />);

    await waitFor(() => {
      expect(screen.getByText("Nothing to compare.")).not.toBeNull();
    });
  });

  it("retries only the failed panel while preserving partial success", async () => {
    setURL("http://localhost/compare/?ids=alpha,beta,gamma");
    const gamma = Promise.withResolvers<Response>();
    const fetch = mockFetch((input) => {
      const url = String(input);
      requested.push(url);
      switch (url) {
        case "/articles/alpha/":
          return Promise.resolve(new Response(pageFor("alpha")));
        case "/articles/beta/":
          return requested.filter((path) => path === url).length === 1
            ? Promise.reject(new Error("Connection failed"))
            : Promise.resolve(new Response(pageFor("beta")));
        default:
          return gamma.promise;
      }
    });
    render(<CompareLoader />);

    expect(await screen.findByText("alpha body")).toBeDefined();
    expect(
      await screen.findByText("This article could not be loaded.")
    ).toBeDefined();
    const failed = screen.getByRole("region", { name: "beta", hidden: true });
    fireEvent.click(
      within(failed).getByRole("button", {
        name: "Retry article",
        hidden: true,
      })
    );
    expect(await screen.findByText("beta body")).toBeDefined();
    expect(screen.getByText("alpha body")).toBeDefined();
    expect(screen.getByText("Loading…")).toBeDefined();
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([
      "/articles/alpha/",
      "/articles/beta/",
      "/articles/gamma/",
      "/articles/beta/",
    ]);
  });

  it("keys requests by localized path and ignores late results from old requests", async () => {
    setURL("http://localhost/base/compare/?ids=alpha,beta");
    const oldAlpha = Promise.withResolvers<Response>();
    const oldBeta = Promise.withResolvers<Response>();
    const translated = Promise.withResolvers<Response>();
    const fetch = mockFetch((input) => {
      switch (String(input)) {
        case "/base/articles/alpha/":
          return oldAlpha.promise;
        case "/base/articles/beta/":
          return oldBeta.promise;
        case "/base/zh-TW/articles/alpha/":
          return translated.promise;
        default:
          return Promise.resolve(new Response(pageFor("translated-beta")));
      }
    });
    const view = render(<CompareLoader />);
    const originalSignal = fetch.mock.calls[0]?.[1]?.signal;
    await act(async () => {
      oldAlpha.resolve(new Response(pageFor("english-alpha")));
      await oldAlpha.promise;
    });
    expect(await screen.findByText("english-alpha body")).toBeDefined();

    setURL("http://localhost/base/zh-TW/compare/?ids=alpha,beta");
    view.rerender(<CompareLoader />);
    expect(originalSignal?.aborted).toBe(true);
    expect(screen.queryByText("english-alpha body")).toBeNull();
    expect(await screen.findByText("translated-beta body")).toBeDefined();
    await act(async () => {
      oldBeta.resolve(new Response(pageFor("english-beta")));
      translated.resolve(new Response(pageFor("translated-alpha")));
      await Promise.all([oldBeta.promise, translated.promise]);
    });
    expect(screen.queryByText("english-beta body")).toBeNull();
    expect(await screen.findByText("translated-alpha body")).toBeDefined();
    expect(
      screen
        .getByRole("link", { name: "Title translated-alpha" })
        .getAttribute("href")
    ).toBe("/zh-TW/articles/alpha/");

    view.unmount();
    expect(fetch.mock.calls[2]?.[1]?.signal?.aborted).toBe(true);
  });
});
