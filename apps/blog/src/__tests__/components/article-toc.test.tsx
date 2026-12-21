import { afterEach, describe, expect, it, mock, spyOn } from "bun:test";
import { act, cleanup, render, within } from "@testing-library/react";
import { renderToString } from "react-dom/server";

import { ArticleToc } from "@/app/(blog)/articles/[slug]/article-toc";
import type { ArticleHeading } from "@/app/(blog)/articles/service";

afterEach(() => {
  cleanup();
});

const heading = (id: string, text: string): ArticleHeading => ({
  depth: 2,
  id,
  text,
});

describe("ArticleToc visibility threshold", () => {
  it("renders nothing for zero headings", () => {
    const { container } = render(<ArticleToc headings={[]} />);
    expect(container.firstChild).toBeNull();
  });

  it("renders nothing for a single heading (no navigation value)", () => {
    const { container } = render(
      <ArticleToc headings={[heading("only", "Only Section")]} />
    );
    expect(container.firstChild).toBeNull();
  });

  it("renders a single heading on the drawer surface", () => {
    const { container } = render(
      <ArticleToc
        headings={[heading("only", "Only Section")]}
        surface="drawer"
      />
    );
    expect(container.querySelector("nav")).not.toBeNull();
    expect(container.textContent).toContain("Only Section");
    expect(container.querySelector("a")?.getAttribute("aria-current")).toBe(
      "location"
    );
  });

  it("renders the nav once there are two or more headings", () => {
    const { container } = render(
      <ArticleToc
        headings={[heading("intro", "Intro"), heading("details", "Details")]}
      />
    );
    expect(container.querySelector("nav")).not.toBeNull();
    expect(container.querySelectorAll("li")).toHaveLength(2);
    expect(container.querySelector("nav")?.textContent).toContain(
      "On this page"
    );
  });

  it("can hide the duplicate label when hosted in the sheet", () => {
    const { container } = render(
      <ArticleToc
        headings={[heading("intro", "Intro"), heading("details", "Details")]}
        hideLabel
      />
    );
    expect(container.querySelector("nav")?.textContent).not.toContain(
      "On this page"
    );
  });
});

describe("ArticleToc aria-current", () => {
  it("marks the active heading with aria-current=location and leaves the rest unmarked", () => {
    const { container } = render(
      <ArticleToc
        headings={[heading("intro", "Intro"), heading("details", "Details")]}
      />
    );

    const anchors = container.querySelectorAll("a");
    expect(anchors).toHaveLength(2);
    // With no headings in the DOM, useScrollSpy keeps its default active id
    // (the first section), so the first anchor is the active one.
    expect(anchors[0]?.getAttribute("aria-current")).toBe("location");
    expect(anchors[1]?.getAttribute("aria-current")).toBeNull();
  });

  it("hydrates the first heading and follows changes to the rail breakpoint", () => {
    const media = Object.assign(new EventTarget(), { matches: false });
    const matchMedia = spyOn(window, "matchMedia").mockReturnValue(
      media as unknown as MediaQueryList
    );
    const removeListener = spyOn(media, "removeEventListener");
    const article = document.createElement("article");
    article.innerHTML =
      '<h2 id="intro">Intro</h2><h2 id="details">Details</h2>';
    document.body.append(article);
    const headings = [heading("intro", "Intro"), heading("details", "Details")];
    const element = <ArticleToc headings={headings} />;
    const container = document.createElement("div");
    document.body.append(container);

    try {
      container.innerHTML = renderToString(element);
      const markup = within(container);
      const intro = markup.getByRole("link", { name: "Intro" });
      const details = markup.getByRole("link", { name: "Details" });
      expect(intro.getAttribute("aria-current")).toBe("location");
      expect(matchMedia).not.toHaveBeenCalled();

      const onRecoverableError = mock();
      const { unmount } = render(element, {
        container,
        hydrate: true,
        onRecoverableError,
      });
      expect(intro.getAttribute("aria-current")).toBe("location");
      act(() => {
        media.matches = true;
        media.dispatchEvent(new Event("change"));
      });
      expect(details.getAttribute("aria-current")).toBe("location");
      expect(onRecoverableError).not.toHaveBeenCalled();
      unmount();
      expect(removeListener).toHaveBeenCalledWith(
        "change",
        expect.any(Function)
      );
    } finally {
      cleanup();
      container.remove();
      article.remove();
      removeListener.mockRestore();
      matchMedia.mockRestore();
    }
  });
});
