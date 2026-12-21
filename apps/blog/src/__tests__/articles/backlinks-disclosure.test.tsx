import { afterEach, describe, expect, it } from "bun:test";
import { cleanup, render, screen } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";

import { BacklinksDisclosureView } from "@/app/(blog)/articles/[slug]/backlinks-disclosure";

import type { ArticleLink, ArticleMeta } from "@/app/(blog)/articles/service";

afterEach(() => {
  cleanup();
});

function makeLink(
  slug: string,
  overrides: Partial<ArticleMeta> = {}
): ArticleLink {
  const meta: ArticleMeta = {
    date: "2026-05-01",
    description: `Description for ${slug}.`,
    imageAlt: "alt",
    readingTime: 2,
    tag: "Entity",
    title: `Title for ${slug}`,
    ...overrides,
  };
  return { slug, meta };
}

describe("BacklinksDisclosureView — empty state", () => {
  it("renders nothing when both backlinks and related are empty", () => {
    const { container } = render(
      <BacklinksDisclosureView backlinks={[]} related={[]} />
    );
    expect(container.firstChild).toBeNull();
  });
});

describe("BacklinksDisclosureView — cited-by label", () => {
  it("renders the cited-by count for multiple backlinks", () => {
    render(
      <BacklinksDisclosureView
        backlinks={[
          makeLink("anthropic"),
          makeLink("boris-cherny"),
          makeLink("cat-wu"),
        ]}
        related={[]}
      />
    );
    expect(screen.getByText("Cited by 3")).toBeDefined();
  });
});

describe("BacklinksDisclosureView — list rendering", () => {
  it("renders only the backlinks disclosure when related is empty", () => {
    const { container } = render(
      <BacklinksDisclosureView
        backlinks={[makeLink("anthropic")]}
        related={[]}
      />
    );
    expect(container.querySelectorAll("details")).toHaveLength(1);
    expect(screen.queryByText("Related articles")).toBeNull();
  });

  it("renders only the related disclosure when backlinks is empty", () => {
    const { container } = render(
      <BacklinksDisclosureView backlinks={[]} related={[makeLink("cowork")]} />
    );
    expect(container.querySelectorAll("details")).toHaveLength(1);
    expect(screen.getByText("Related articles")).toBeDefined();
  });

  it("emits an InternalLink with the correct href for each row", () => {
    const { container } = render(
      <BacklinksDisclosureView
        backlinks={[makeLink("anthropic"), makeLink("boris-cherny")]}
        related={[]}
      />
    );
    const links = container.querySelectorAll("a[href^='/articles/']");
    const hrefs = Array.from(links).map((a) => a.getAttribute("href"));
    expect(hrefs).toEqual(["/articles/anthropic", "/articles/boris-cherny"]);
  });

  it("opens each server-rendered disclosure independently without hydration", () => {
    const markup = document.createElement("div");
    markup.innerHTML = renderToStaticMarkup(
      <BacklinksDisclosureView
        backlinks={[makeLink("anthropic")]}
        related={[makeLink("cowork")]}
      />
    );
    const disclosures = markup.querySelectorAll("details");
    expect(disclosures).toHaveLength(2);
    const [backlinks, related] = disclosures;
    const backlinksSummary = backlinks.querySelector<HTMLElement>(
      "summary:first-child"
    );
    const relatedSummary = related.querySelector<HTMLElement>(
      "summary:first-child"
    );
    expect(backlinksSummary?.textContent).toContain("Cited by 1");
    expect(relatedSummary?.textContent).toContain("Related articles");
    expect(backlinks.open).toBe(false);
    expect(related.open).toBe(false);
    expect(backlinks.querySelector("a")?.getAttribute("href")).toBe(
      "/articles/anthropic"
    );
    expect(related.querySelector("a")?.getAttribute("href")).toBe(
      "/articles/cowork"
    );

    backlinksSummary?.click();
    expect(backlinks.open).toBe(true);
    expect(related.open).toBe(false);

    relatedSummary?.click();
    expect(backlinks.open).toBe(true);
    expect(related.open).toBe(true);
  });

  it("starts expanded when requested and closes without hydration", () => {
    const markup = document.createElement("div");
    markup.innerHTML = renderToStaticMarkup(
      <BacklinksDisclosureView
        backlinks={[makeLink("anthropic")]}
        defaultOpen
        related={[]}
      />
    );
    const details = markup.querySelector("details");
    expect(details?.open).toBe(true);

    details?.querySelector("summary")?.click();

    expect(details?.open).toBe(false);
  });
});

describe("BacklinksDisclosureView — citation context", () => {
  it("quotes the citing line instead of the target's description", () => {
    render(
      <BacklinksDisclosureView
        backlinks={[
          {
            ...makeLink("anthropic"),
            citedIn: "Claude Code ships from the same incubator.",
            citedCount: 1,
          },
        ]}
        related={[]}
      />
    );
    expect(
      screen.getByText("Claude Code ships from the same incubator.")
    ).toBeDefined();
    expect(screen.queryByText("Description for anthropic.")).toBeNull();
  });

  it("falls back to the description when the citation has no prose context", () => {
    render(
      <BacklinksDisclosureView
        backlinks={[{ ...makeLink("anthropic"), citedCount: 1 }]}
        related={[]}
      />
    );
    expect(screen.getByText("Description for anthropic.")).toBeDefined();
  });
});
