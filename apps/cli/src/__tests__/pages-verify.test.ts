import { describe, expect, it } from "bun:test";

import {
  brokenLinks,
  checkExport,
  internalLinks,
  pageCheckFlags,
} from "../pages-export/verify";

const REQUIRED = [
  "index.html",
  "404.html",
  "robots.txt",
  "sitemap.xml",
  "rss/feed.xml",
  "rss/feed.json",
  "llms.txt",
  "compare/index.html",
  "articles/index.html",
  "zh-TW/articles/index.html",
];
const PAGE = '<meta http-equiv="Content-Security-Policy" content="x">';
const NOINDEX = '<meta name="robots" content="noindex, nofollow">';

function good() {
  const paths = [...REQUIRED, "articles/a/index.html", "old/index.html"];
  const contents = new Map<string, string>(
    paths
      .filter((p) => p.endsWith(".html"))
      .map((p) => [
        p,
        p === "articles/a/index.html"
          ? `${PAGE}<article data-article-body>`
          : PAGE,
      ])
  );
  contents.set(
    "robots.txt",
    "User-agent: *\nAllow: /\nSitemap: https://x/sitemap.xml\n"
  );
  return { paths, contents };
}

describe("checkExport", () => {
  it("passes a sound export", () => {
    const { paths, contents } = good();
    expect(checkExport(paths, contents, ["/old"])).toEqual([]);
  });

  it("retains identical outcomes when page contents contain only check flags", () => {
    const { paths, contents } = good();
    contents.set("articles/a/index.html", `${PAGE}data-article-body`);
    expect(checkExport(paths, contents, ["/old"])).toEqual([]);
  });

  it("reports missing files, sitemap line and mdx", () => {
    const { paths, contents } = good();
    contents.set("robots.txt", "Allow: /\n");
    const failures = checkExport(
      [...paths.filter((p) => p !== "llms.txt"), "a/b.mdx"],
      contents,
      []
    );
    expect(failures.join("\n")).toContain("missing required file: llms.txt");
    expect(failures.join("\n")).toContain("Sitemap:");
    expect(failures.join("\n")).toContain(".mdx");
  });

  it("flags noindexed key pages and pages without CSP, but skips stubs", () => {
    const { paths, contents } = good();
    contents.set("articles/index.html", `${PAGE}${NOINDEX}`);
    contents.set("compare/index.html", "<html></html>");
    contents.set("old/index.html", '<meta http-equiv="refresh" content="0">');
    const failures = checkExport(paths, contents, ["/old"]).join("\n");
    expect(failures).toContain("noindex meta: articles/index.html");
    expect(failures).toContain(
      "Content-Security-Policy meta: compare/index.html"
    );
    expect(failures).not.toContain("old/index.html");
  });

  it("flags missing redirect stubs and article body", () => {
    const { paths, contents } = good();
    contents.set("articles/a/index.html", PAGE);
    const failures = checkExport(paths, contents, ["/gone"]).join("\n");
    expect(failures).toContain("gone/index.html");
    expect(failures).toContain("data-article-body");
  });

  it("warns, not fails, on not-found renders at real paths", () => {
    const { paths, contents } = good();
    const bare = '<meta name="robots" content="noindex"/>';
    const extra = ["404/index.html", "zh-TW/articles/moc-x/index.html"];
    contents.set("404.html", bare);
    contents.set("404/index.html", bare);
    contents.set("zh-TW/articles/moc-x/index.html", bare);
    const warnings: string[] = [];
    const failures = checkExport(
      [...paths, ...extra],
      contents,
      ["/old"],
      warnings
    );
    expect(failures).toEqual([]);
    expect(warnings).toEqual([
      "1 not-found render(s) at real paths: zh-TW/articles/moc-x/index.html",
    ]);
  });

  it("warns and rejects links to a summarized blog fallback with CSP", () => {
    const { paths, contents } = good();
    const missing = "zh-TW/articles/moc-x/index.html";
    const href = "/zh-TW/articles/moc-x/";
    const fallback = '<h1 class="title" data-blog-not-found="">404</h1>';
    const html = `${PAGE}<meta name="robots" content="noindex">${fallback}`;
    const warnings: string[] = [];
    contents.set(missing, pageCheckFlags(missing, html, false).flags);

    expect(
      checkExport([...paths, missing], contents, ["/old"], warnings)
    ).toEqual([]);
    expect(warnings).toEqual([
      `1 not-found render(s) at real paths: ${missing}`,
    ]);
    expect(
      brokenLinks(
        new Set([...paths, missing]),
        new Map([["index.html", [href]]]),
        contents
      )
    ).toEqual([`index.html -> ${href}`]);
  });

  it("fails a page without CSP whose robots is not bare noindex", () => {
    const { paths, contents } = good();
    contents.set(
      "compare/index.html",
      '<meta name="robots" content="noindex, nofollow"/>'
    );
    const warnings: string[] = [];
    const failures = checkExport(paths, contents, ["/old"], warnings).join(
      "\n"
    );
    expect(failures).toContain(
      "Content-Security-Policy meta: compare/index.html"
    );
    expect(warnings).toEqual([]);
  });

  it("allows pages that opt out of indexing on purpose", () => {
    const { paths, contents } = good();
    contents.set("compare/index.html", `${PAGE}${NOINDEX}`);
    expect(checkExport(paths, contents, ["/old"])).toEqual([]);
  });
});

describe("internal link check", () => {
  it("collects site-internal anchors only", () => {
    const html =
      '<a href="/articles/a/">A</a><a class="x" href="/articles/b#h">B</a>' +
      '<a href="https://x.test/">X</a><a href="//cdn.test/y">Y</a>' +
      '<a href="/_next/static/z.js">Z</a><link href="/feed.xml">';
    expect(internalLinks(html)).toEqual(["/articles/a/", "/articles/b#h"]);
  });

  it("resolves directory, extension and root links against the export", () => {
    const present = new Set([
      "index.html",
      "articles/a/index.html",
      "rss/feed.xml",
      "articles/tagged/a b/index.html",
    ]);
    const links = new Map([
      [
        "articles/a/index.html",
        [
          "/",
          "/articles/a/",
          "/articles/a",
          "/articles/a#top",
          "/rss/feed.xml",
          "/articles/tagged/a%20b/",
          "/compare?ids=a",
          "/articles/gone/",
        ],
      ],
    ]);
    expect(brokenLinks(present, links, new Map())).toEqual([
      "articles/a/index.html -> /articles/gone/",
      "articles/a/index.html -> /compare?ids=a",
    ]);
  });

  it("rejects links to not-found renders but accepts noindex articles and redirects", () => {
    const links = new Map([
      ["index.html", ["/missing/", "/unlisted/", "/redirect/"]],
    ]);
    const noindex = '<meta name="robots" content="noindex">';
    const contents = new Map([
      ["missing/index.html", noindex],
      [
        "unlisted/index.html",
        `${noindex}<meta http-equiv="Content-Security-Policy">`,
      ],
      ["redirect/index.html", `${noindex}<meta http-equiv="refresh">`],
    ]);
    expect(brokenLinks(new Set(contents.keys()), links, contents)).toEqual([
      "index.html -> /missing/",
    ]);
  });
});
