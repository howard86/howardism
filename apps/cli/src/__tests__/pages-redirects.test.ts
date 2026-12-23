import { describe, expect, it } from "bun:test";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { redirects } from "../../../blog/src/config/redirects";
import { sha256 } from "../content/release";
import {
  expandRedirects,
  renderRedirectStub,
  retiredArticleRules,
  writeStubs,
} from "../pages-export/redirects";

describe("expandRedirects", () => {
  const expanded = expandRedirects(redirects);

  it("emits at least one concrete page for each finite redirect rule", () => {
    for (const rule of redirects.filter(
      ({ source }) => source !== "/zh-tw/:path*"
    )) {
      const concrete = expandRedirects([rule]);
      expect(concrete.length).toBeGreaterThan(0);
      for (const { source, destination } of concrete) {
        expect(source).not.toContain(":");
        expect(destination).not.toContain(":");
      }
    }
  });

  it("sends retired examples to hubs and wiki details to canonical articles", () => {
    expect(expanded).toContainEqual({
      source: "/open-questions",
      destination: "/questions",
    });
    expect(expanded).toContainEqual({
      source: "/essays/when-a-signal-earns-trust",
      destination: "/essays",
    });
    expect(expanded).toContainEqual({
      source: "/concepts/bounded-rationality",
      destination: "/concepts",
    });
    for (const hub of ["essays", "concepts"]) {
      const details = expanded.filter(
        ({ source, destination }) =>
          source.startsWith(`/${hub}/`) && destination.startsWith("/articles/")
      );
      expect(details.length).toBeGreaterThan(0);
      for (const { source, destination } of details) {
        expect(destination).toBe(source.replace(`/${hub}/`, "/articles/"));
      }
    }
  });

  it("sends the retired question index articles to the questions page", () => {
    for (const source of [
      "/articles/open-questions",
      "/articles/open-questions-backlog",
      "/zh-TW/articles/open-questions",
    ]) {
      expect(expanded).toContainEqual({ source, destination: "/questions" });
    }
  });

  it("expands moc-:domain per domain", () => {
    expect(expanded).toContainEqual({
      source: "/articles/moc-agent-systems",
      destination: "/articles/domain/agent-systems",
    });
  });

  it("expands topic slugs and leaves no placeholders", () => {
    expect(expanded.map((r) => r.source)).toContain("/articles/topic/harness");
    expect(expanded.some((r) => r.source.includes(":"))).toBe(false);
  });

  it("skips parameterised rules with no known values", () => {
    expect(
      expandRedirects(
        [{ source: "/x/:id", destination: "/y", permanent: true }],
        {}
      )
    ).toEqual([]);
  });
});

describe("renderRedirectStub", () => {
  it("refreshes to a trailing-slash destination and points canonical at www", () => {
    const html = renderRedirectStub("/articles");
    expect(html).toContain('content="0; url=/articles/"');
    expect(html).toContain('href="https://www.howard86.com/articles/"');
    expect(html).toContain('name="robots" content="noindex"');
  });
});

describe("writeStubs", () => {
  it("overwrites an existing page at a redirect source", async () => {
    const dir = await mkdtemp(join(tmpdir(), "pages-redirects-"));
    try {
      await mkdir(join(dir, "old"), { recursive: true });
      await writeFile(join(dir, "old", "index.html"), "<html>real page</html>");
      const result = await writeStubs(dir, [
        { source: "/old", destination: "/new", permanent: true },
        { source: "/fresh", destination: "/new", permanent: true },
      ]);
      expect(result).toEqual({ written: 2, replaced: 1 });
      expect(await readFile(join(dir, "old", "index.html"), "utf8")).toContain(
        'url=/new/"'
      );
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

describe("retiredArticleRules", () => {
  it("redirects a retired article's EN and zh-TW URLs to its domain page", async () => {
    const blogRoot = await mkdtemp(join(tmpdir(), "retired-"));
    try {
      expect(await retiredArticleRules(blogRoot)).toEqual([]);
      const text = JSON.stringify({
        schemaVersion: 1,
        articles: [
          { slug: "gone", domain: "agent-systems", locales: ["en", "zh-TW"] },
          { slug: "orphan", domain: null, locales: ["en"] },
        ],
      });
      await writeFile(join(blogRoot, ".content-retired.json"), text);
      await writeFile(
        join(blogRoot, ".content-state.json"),
        JSON.stringify({ scope: "production", retiredSha256: sha256(text) })
      );
      expect(await retiredArticleRules(blogRoot)).toEqual([
        {
          source: "/articles/gone",
          destination: "/articles/domain/agent-systems",
          permanent: true,
        },
        {
          source: "/zh-TW/articles/gone",
          destination: "/articles/domain/agent-systems",
          permanent: true,
        },
        {
          source: "/articles/orphan",
          destination: "/articles",
          permanent: true,
        },
      ]);
    } finally {
      await rm(blogRoot, { recursive: true, force: true });
    }
  });

  it("requires the retirement sidecar for a prepared production tree", async () => {
    const blogRoot = await mkdtemp(join(tmpdir(), "retired-"));
    try {
      await writeFile(
        join(blogRoot, ".content-state.json"),
        JSON.stringify({ scope: "production" })
      );
      await expect(retiredArticleRules(blogRoot)).rejects.toThrow(
        "Missing retired article list"
      );
    } finally {
      await rm(blogRoot, { recursive: true, force: true });
    }
  });
});
