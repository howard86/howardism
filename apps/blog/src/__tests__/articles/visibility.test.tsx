import { afterEach, describe, expect, it, spyOn } from "bun:test";
import { fileURLToPath } from "node:url";
import type { ArticleVisibility } from "@howardism/article-contract";
import { cleanup, render } from "@testing-library/react";
import { spawnSync } from "bun";
import type { ReactElement, ReactNode } from "react";
import * as heroVariants from "@/app/(blog)/articles/hero-variant";
import * as articleModules from "@/app/(blog)/articles/render-article";
import type { ArticleEntity, ArticleMeta } from "@/app/(blog)/articles/service";
import {
  getArticles,
  getVisibleArticles,
  isHiddenArticle,
  isHiddenArticleSlug,
} from "@/app/(blog)/articles/service";
import { latestNotes, selectLatestNotes } from "@/app/(blog)/latest-notes";
import {
  articlePageSlug,
  isMissingArticleHref,
  PREVIEW_DESCRIPTION_MAX,
  unlinkMissingArticles,
} from "@/components/internal-link-shared";
import { isPagesExport } from "@/config/deploy-target";
import {
  mocListingComponents,
  useMDXComponents,
} from "../../../mdx-components";

// Test both targets explicitly and verify that the default follows the
// process's configured deploy target.

const BASE_META: ArticleMeta = {
  date: "2026-01-01",
  description: "A test article.",
  imageAlt: "",
  readingTime: 1,
  tag: "Concept",
  title: "Test",
};

const meta = (
  visibility: ArticleVisibility | undefined,
  archived?: boolean
): ArticleMeta => ({
  ...BASE_META,
  ...(visibility !== undefined && { visibility }),
  ...(archived !== undefined && { archived }),
});

describe("isHiddenArticle", () => {
  it("lists every non-archived article in a local build", () => {
    for (const visibility of [undefined, "public", "unlisted", "local"]) {
      expect(
        isHiddenArticle(meta(visibility as ArticleVisibility), false)
      ).toBe(false);
    }
  });

  it("hides unlisted and local articles in the production build", () => {
    expect(isHiddenArticle(meta("public"), true)).toBe(false);
    expect(isHiddenArticle(meta("unlisted"), true)).toBe(true);
    expect(isHiddenArticle(meta("local"), true)).toBe(true);
  });

  it("reads a missing visibility as public", () => {
    expect(isHiddenArticle(meta(undefined), true)).toBe(false);
  });

  it("hides an archived article in every build", () => {
    expect(isHiddenArticle(meta("public", true), false)).toBe(true);
    expect(isHiddenArticle(meta("public", true), true)).toBe(true);
  });

  it("defaults to the build's deploy target", () => {
    expect(isHiddenArticle(meta("unlisted"))).toBe(isPagesExport);
    expect(isHiddenArticle(meta("public"))).toBe(false);
  });
});

describe("homepage latest notes", () => {
  function article(slug: string, metadata: ArticleMeta): ArticleEntity {
    return {
      dateMs: Date.parse(metadata.date),
      meta: metadata,
      position: 0,
      slug,
      sourceHash: slug,
    };
  }

  it("takes three public notes in publication order even in a local preview", () => {
    const entities = {
      archived: article("archived", meta("public", true)),
      draft: article("draft", meta("unlisted")),
      first: article("first", meta(undefined)),
      index: article("index", { ...BASE_META, tag: "Index" }),
      local: article("local", meta("local")),
      second: article("second", { ...BASE_META, tag: "Essay" }),
      third: article("third", { ...BASE_META, tag: "Entity" }),
      older: article("older", meta("public")),
    };
    const ids = [
      "draft",
      "index",
      "first",
      "archived",
      "second",
      "local",
      "third",
      "older",
    ];
    expect(
      selectLatestNotes({ entities, ids }).map((note) => note.slug)
    ).toEqual(["first", "second", "third"]);
  });

  it("allows a release with no eligible notes", () => {
    expect(
      selectLatestNotes({
        entities: { draft: article("draft", meta("unlisted")) },
        ids: ["draft"],
      })
    ).toEqual([]);
  });

  it("uses the small variant when present and the article's own hero otherwise", async () => {
    const variant = { src: "/with-variant-800.webp", width: 800, height: 450 };
    const original = {
      src: "/older-illustration.png",
      width: 1600,
      height: 900,
    };
    const withVariant = article("with-variant", BASE_META);
    const legacy = article("legacy-article-with-a-renamed-hero", BASE_META);
    const loadVariant = spyOn(
      heroVariants,
      "importHeroVariant"
    ).mockImplementation((slug) =>
      Promise.resolve(slug === withVariant.slug ? variant : null)
    );
    const loadArticle = spyOn(
      articleModules,
      "importArticleModule"
    ).mockResolvedValue({
      default: () => null,
      headings: [],
      heroImage: original,
      meta: BASE_META,
      references: [],
    });

    try {
      const notes = await latestNotes({
        entities: { [withVariant.slug]: withVariant, [legacy.slug]: legacy },
        ids: [withVariant.slug, legacy.slug],
      });
      expect(notes.map(({ image }) => image)).toEqual([variant, original]);
    } finally {
      loadArticle.mockRestore();
      loadVariant.mockRestore();
    }
  });
});

describe("isHiddenArticleSlug", () => {
  it("counts a slug with no English article as hidden only in production", () => {
    const slug = "no-such-article-in-any-release";
    expect(isHiddenArticleSlug(slug, true)).toBe(true);
    expect(isHiddenArticleSlug(slug, false)).toBe(false);
    expect(isHiddenArticleSlug(slug)).toBe(isPagesExport);
  });

  it("agrees with getVisibleArticles for every article", async () => {
    const [all, visible] = await Promise.all([
      getArticles(),
      getVisibleArticles(),
    ]);
    for (const slug of all.ids) {
      expect(visible.entities[slug] === undefined).toBe(
        isHiddenArticleSlug(slug)
      );
    }
  });
});

describe("articlePageSlug", () => {
  it("takes the slug of a single article page", () => {
    expect(articlePageSlug("/articles/foo")).toBe("foo");
    expect(articlePageSlug("/articles/foo/")).toBe("foo");
    expect(articlePageSlug("/articles/foo#heading")).toBe("foo");
    expect(articlePageSlug("/articles/foo/#heading")).toBe("foo");
    expect(articlePageSlug("/articles/foo?x=1#heading")).toBe("foo");
  });

  it("rejects listing routes, deeper paths and other pages", () => {
    for (const href of [
      "/articles/",
      "/articles/tag",
      "/articles/tag/Concept",
      "/articles/domain/ai",
      "/articles/tagged/llm",
      "/articles/foo/bar",
      "/compare?ids=foo",
      "/zh-TW/articles/foo",
      "https://example.com/articles/foo",
    ]) {
      expect(articlePageSlug(href)).toBeNull();
    }
  });
});

describe("unlinkMissingArticles", () => {
  const isKnownSlug = (slug: string) => slug === "kept";
  const text =
    "See [Gone](/articles/gone/#why), [Kept](/articles/kept) and [Domain](/articles/domain/x/).";

  it("keeps the text of links to missing articles in production only", () => {
    expect(unlinkMissingArticles(text, isKnownSlug, true)).toBe(
      "See Gone, [Kept](/articles/kept) and [Domain](/articles/domain/x/)."
    );
    expect(unlinkMissingArticles(text, isKnownSlug, false)).toBe(text);
  });
});

describe("isMissingArticleHref", () => {
  const isKnownSlug = (slug: string) => slug === "known";

  it("flags a link to an article the production build lacks", () => {
    expect(isMissingArticleHref("/articles/gone", isKnownSlug, true)).toBe(
      true
    );
    expect(isMissingArticleHref("/articles/gone/#h", isKnownSlug, true)).toBe(
      true
    );
  });

  it("keeps links to known articles and to listing routes", () => {
    expect(isMissingArticleHref("/articles/known", isKnownSlug, true)).toBe(
      false
    );
    expect(
      isMissingArticleHref("/articles/tag/Concept", isKnownSlug, true)
    ).toBe(false);
    expect(isMissingArticleHref("/articles/a/b", isKnownSlug, true)).toBe(
      false
    );
  });

  it("never degrades a link outside the production build", () => {
    expect(isMissingArticleHref("/articles/gone", isKnownSlug, false)).toBe(
      false
    );
  });
});

const ELLIPSIS_END = /…$/u;

afterEach(() => {
  cleanup();
});

describe("MDX article links", () => {
  type LinkResolver = (props: {
    children?: ReactNode;
    href?: string;
  }) => Promise<ReactElement>;
  const resolveLink = useMDXComponents({}).a as unknown as LinkResolver;

  it("links a known article with its preview", async () => {
    const {
      entities,
      ids: [slug],
    } = await getArticles();
    const article = entities[slug];
    if (!article) {
      throw new Error("Expected at least one article");
    }
    const element = await resolveLink({
      href: `/articles/${slug}`,
      children: "known",
    });
    const { container } = render(element);
    expect(container.querySelector("a")?.getAttribute("href")).toBe(
      `/articles/${slug}`
    );
    const { previewMeta } = element.props as {
      previewMeta?: { description: string; tag: string; title: string };
    };
    expect(previewMeta?.tag).toBe(article.meta.tag);
    expect(previewMeta?.title).toBe(article.meta.title);
    const preview = previewMeta?.description ?? "";
    expect(preview.length).toBeLessThanOrEqual(PREVIEW_DESCRIPTION_MAX);
    expect(
      article.meta.description.startsWith(preview.replace(ELLIPSIS_END, ""))
    ).toBe(true);
  });

  it("shares repeated previews in a production Flight response", async () => {
    const { ids } = await getArticles();
    const [slug] = ids;
    const href = `/articles/${slug}`;
    const source = `
      import { mock } from "bun:test";
      import { createElement } from "react";
      import {
        registerClientReference,
        renderToReadableStream,
      } from "next/dist/compiled/react-server-dom-webpack/server.node";

      const id = "mdx-preview-test";
      mock.module("@/components/internal-link", () => ({
        InternalLink: registerClientReference(() => {}, id, "InternalLink"),
      }));
      const { useMDXComponents } = await import("./mdx-components");
      const Anchor = useMDXComponents({}).a;
      const href = ${JSON.stringify(href)};
      const model = [
        createElement(Anchor, { href }, "English link"),
        createElement(Anchor, { href: href + "/?x=1#heading" }, "中文內文"),
        createElement(Anchor, { href: "/zh-TW" + href + "/" }, "中文版"),
      ];
      const manifest = { [id]: { id, chunks: [], name: "*" } };
      console.log(await new Response(await renderToReadableStream(model, manifest)).text());
    `;
    const result = spawnSync(
      [process.execPath, "--conditions=react-server", "--eval", source],
      {
        cwd: fileURLToPath(new URL("../../../", import.meta.url)),
        env: { ...process.env, NODE_ENV: "production" },
        stderr: "pipe",
      }
    );
    expect(result.exitCode, result.stderr.toString()).toBe(0);
    const flight = result.stdout.toString();
    expect(flight.split('"previewMeta":{')).toHaveLength(2);
    expect(flight).toContain('"previewMeta":"$');
    expect(flight).toContain(`"href":"${href}"`);
    expect(flight).toContain(`"href":"${href}/?x=1#heading"`);
    expect(flight).toContain('"children":"中文內文"');
    expect(flight).toContain(`"href":"/zh-TW${href}/","children":"中文版"`);
  });

  it("renders a missing article's link as text only in production", async () => {
    const element = await resolveLink({
      href: "/articles/no-such-article-in-any-release",
      children: "missing",
    });
    const { container } = render(element);
    // Production (Pages export) degrades the dead link to text; other builds keep it.
    expect(container.querySelector("a") !== null).toBe(!isPagesExport);
    expect(container.textContent).toBe("missing");
  });

  it("keeps listing-route links in every build", async () => {
    const element = await resolveLink({
      href: "/articles/tag/Concept",
      children: "Concepts",
    });
    const { container } = render(element);
    expect(container.querySelector("a")?.getAttribute("href")).toBe(
      "/articles/tag/Concept"
    );
  });
});

describe("domain MOC listings", () => {
  it("drops the whole list entry for a hidden article and preserves public entries", () => {
    const components = mocListingComponents(true, (slug) => slug === "hidden");
    const ListItem = components.li as (props: {
      children: ReactNode;
    }) => ReactElement | null;
    const Link = components.a as (props: {
      href: string;
      children: ReactNode;
    }) => ReactElement | null;
    expect(
      ListItem({
        children: (
          <p>
            <strong>
              <a href="/articles/hidden/#heading">Hidden</a>
            </strong>{" "}
            — summary
          </p>
        ),
      })
    ).toBeNull();
    expect(
      Link({ href: "/zh-TW/articles/hidden/", children: "Hidden" })
    ).toBeNull();
    expect(
      ListItem({ children: <a href="/articles/visible">Public</a> })?.type
    ).toBe("li");
    expect(
      Link({ href: "/articles/domain/entities", children: "Entities" })
    ).not.toBeNull();
    expect(mocListingComponents(false, () => true)).toEqual({});
  });
});
