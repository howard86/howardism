import { afterEach, describe, expect, it } from "bun:test";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

import { ArticleNavProvider } from "@/components/article-nav-context";
import { ArticleFindBar } from "@/components/find/article-find";

const nav = { headings: [], slug: "x" };

function renderFind(onClose = () => undefined) {
  render(
    <ArticleNavProvider nav={nav}>
      <ArticleFindBar onClose={onClose} query="loop" />
    </ArticleNavProvider>
  );
}

afterEach(cleanup);

describe("ArticleFind", () => {
  it("renders the find bar without a standalone trigger", () => {
    renderFind();
    expect(
      screen.queryByRole("button", { name: "Find in article" })
    ).toBeNull();
    expect(screen.getByLabelText("Find text in article")).toBeDefined();
  });

  it("focuses the input when it first appears and when the bar reopens", () => {
    const { rerender } = render(
      <ArticleNavProvider nav={null}>
        <ArticleFindBar onClose={() => undefined} query="loop" />
      </ArticleNavProvider>
    );
    expect(screen.queryByLabelText("Find text in article")).toBeNull();

    rerender(
      <ArticleNavProvider nav={nav}>
        <ArticleFindBar onClose={() => undefined} query="loop" />
      </ArticleNavProvider>
    );
    expect(document.activeElement).toBe(
      screen.getByLabelText("Find text in article")
    );
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: "Escape" });
    expect(screen.queryByLabelText("Find text in article")).toBeNull();

    rerender(
      <ArticleNavProvider nav={nav}>
        <ArticleFindBar key="reopened" onClose={() => undefined} query="loop" />
      </ArticleNavProvider>
    );
    expect(document.activeElement).toBe(
      screen.getByLabelText("Find text in article")
    );
  });

  it("shows 0/0 and disables navigation when there are no matches", () => {
    // happy-dom lacks the CSS Custom Highlight API, so the hook stays inert.
    renderFind();
    expect(screen.getByText("0 of 0")).toBeDefined();
    const next = screen.getByRole("button", {
      name: "Next match",
    }) as HTMLButtonElement;
    const prev = screen.getByRole("button", {
      name: "Previous match",
    }) as HTMLButtonElement;
    expect(next.disabled).toBe(true);
    expect(prev.disabled).toBe(true);
  });

  it("closes the bar via the close button", () => {
    renderFind();
    fireEvent.click(screen.getByRole("button", { name: "Close find" }));
    expect(screen.queryByLabelText("Find text in article")).toBeNull();
  });
});
