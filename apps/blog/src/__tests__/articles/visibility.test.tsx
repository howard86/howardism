import { describe, expect, it } from "bun:test";
import type { ArticleVisibility } from "@howardism/article-contract";
import type { ReactElement, ReactNode } from "react";
import type { ArticleMeta } from "@/app/(blog)/articles/service";
import {
  getArticles,
  getVisibleArticles,
  isHiddenArticle,
  isHiddenArticleSlug,
} from "@/app/(blog)/articles/service";
import { InternalLink } from "@/components/internal-link";
import {
  articlePageSlug,
  isMissingArticleHref,
  unlinkMissingArticles,
} from "@/components/internal-link-shared";
import { isPagesExport } from "@/config/deploy-target";
import {
  mocListingComponents,
  useMDXComponents,
} from "../../../mdx-components";

// The predicate takes the deploy target as an argument so both values are
// tested in one run. The cases that use the build's own target read it when
// they run, not at import: the file passes with DEPLOY_TARGET unset and with
// `DEPLOY_TARGET=pages`, and after sitemap.test.ts mocks the target in-process.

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

describe("MDX article links", () => {
  type LinkResolver = (props: {
    children?: ReactNode;
    href?: string;
  }) => Promise<ReactElement>;
  const resolveLink = useMDXComponents({}).a as unknown as LinkResolver;

  it("links a known article with its preview", async () => {
    const [slug] = (await getArticles()).ids;
    const element = await resolveLink({
      href: `/articles/${slug}`,
      children: "known",
    });
    expect(element.type).toBe(InternalLink);
    expect(
      (element.props as { previewMeta?: unknown }).previewMeta
    ).toBeDefined();
  });

  it("renders a missing article's link as text only in production", async () => {
    const element = await resolveLink({
      href: "/articles/no-such-article-in-any-release",
      children: "missing",
    });
    expect(element.type).toBe(isPagesExport ? "span" : InternalLink);
    expect((element.props as { children?: ReactNode }).children).toBe(
      "missing"
    );
  });

  it("keeps listing-route links in every build", async () => {
    const element = await resolveLink({
      href: "/articles/tag/Concept",
      children: "Concepts",
    });
    expect(element.type).toBe(InternalLink);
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
