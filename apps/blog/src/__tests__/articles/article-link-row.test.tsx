import { afterEach, describe, expect, it } from "bun:test";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { settle } from "@ui-sdk/core/testing";
import { renderToStaticMarkup } from "react-dom/server";

import { ArticleLinkRow } from "@/app/(blog)/articles/[slug]/article-link-row";
import type { ArticleLink } from "@/app/(blog)/articles/service";

afterEach(() => {
  cleanup();
});

const TITLE = /Alpha Article/iu;

function makeLink(overrides: Partial<ArticleLink> = {}): ArticleLink {
  return {
    slug: "alpha",
    meta: {
      date: "2026-05-06",
      description: "A description",
      imageAlt: "alt",
      readingTime: 7,
      tag: "Concept",
      title: "Alpha Article",
    },
    ...overrides,
  };
}

describe("ArticleLinkRow", () => {
  it("links to the article", () => {
    render(<ArticleLinkRow link={makeLink()} />);
    const link = screen.getByRole("link", { name: TITLE });
    expect(link.getAttribute("href")).toBe("/articles/alpha");
  });

  it("truncates the row and hover preview to their respective limits", async () => {
    const longDescription = `${"a".repeat(200)}.`;
    const link = makeLink();
    link.meta.description = longDescription;
    render(<ArticleLinkRow link={link} />);

    expect(screen.getByRole("listitem").querySelector("p")?.textContent).toBe(
      `${"a".repeat(119)}…`
    );

    await act(settle);
    fireEvent.pointerEnter(screen.getByRole("link", { name: TITLE }), {
      pointerType: "mouse",
    });
    const read = await screen.findByText("Read →");
    const preview = read.closest('[data-slot="hover-card-content"]');
    expect(preview?.querySelector("p")?.textContent).toBe(
      `${"a".repeat(139)}…`
    );
  });

  it("renders an inline link without a preview and falls back from an empty citation", () => {
    const link = makeLink({ citedCount: 1, citedIn: "" });
    const prefix = "a".repeat(117);
    link.meta.description = `${prefix}${" ".repeat(30)}continued`;
    render(<ArticleLinkRow link={link} preview={false} />);

    const anchor = screen.getByRole("link", { name: TITLE });
    expect(anchor.getAttribute("aria-describedby")).toBeNull();
    expect(screen.getByRole("listitem").querySelector("p")?.textContent).toBe(
      `${prefix}…`
    );
    expect(screen.queryByText("×1")).toBeNull();
  });

  it("renders the domain marker, repeat count and full citation without hydration", () => {
    const citation = `Citing prose ${"a".repeat(150)}.`;
    const link = makeLink({ citedCount: 3, citedIn: citation });
    link.meta.domain = "entities";
    const markup = document.createElement("div");
    markup.innerHTML = renderToStaticMarkup(
      <ul>
        <ArticleLinkRow link={link} preview={false} />
      </ul>
    );

    const anchor = markup.querySelector("li > span > a");
    expect(anchor?.textContent).toBe("Alpha Article");
    expect(anchor?.getAttribute("href")).toBe("/articles/alpha");
    expect(anchor?.previousElementSibling?.getAttribute("aria-hidden")).toBe(
      "true"
    );
    expect(anchor?.nextElementSibling?.textContent).toBe("×3");
    expect(anchor?.nextElementSibling?.getAttribute("title")).toBe(
      "Links here 3 times"
    );
    expect(markup.querySelector("li > p")?.textContent).toBe(citation);
  });
});
