import { describe, expect, it } from "bun:test";

import { renderToStaticMarkup } from "react-dom/server";

import type { ArticleHeading } from "@/app/(blog)/articles/service";
// Imported via the preload-linked support module rather than the module under
// test directly: article-layout.test stubs "@/app/(blog)/articles/[slug]/
// article-rail" with a process-wide mock, so importing it here would yield that
// stub depending on file order. The support module holds the real binding (#780).
import { ArticleRail } from "@/test-support/real-article-modules";

// A slug absent from the article graph: getArticleConnections resolves to
// empty arrays, so `headings` is the rail's only content source.
const SLUG_WITHOUT_LINKS = "slug-absent-from-article-graph";

const HEADINGS: ArticleHeading[] = [
  { depth: 2, id: "intro", text: "Intro" },
  { depth: 2, id: "details", text: "Details" },
];

describe("ArticleRail empty guard (#780)", () => {
  it("returns null when TOC, related, and backlinks are all empty", async () => {
    const result = await ArticleRail({
      headings: [],
      slug: SLUG_WITHOUT_LINKS,
    });

    expect(result).toBeNull();
  });

  it("renders the table of contents when headings are present", async () => {
    const result = await ArticleRail({
      headings: HEADINGS,
      slug: SLUG_WITHOUT_LINKS,
    });

    const markup = document.createElement("div");
    markup.innerHTML = renderToStaticMarkup(result);
    const link = markup.querySelector('a[href="#intro"]');
    expect(link?.textContent).toBe("Intro");
    expect(markup.querySelector('a[href="#details"]')?.textContent).toBe(
      "Details"
    );
  });
});
