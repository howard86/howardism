import { afterEach, describe, expect, test } from "bun:test";
import { cleanup, render, screen } from "@testing-library/react";
import {
  Book3D,
  Bookshelf,
  bookHeight,
  bookThickness,
} from "@/components/book3d/book3d";

afterEach(cleanup);

const ACCENT = "var(--domain-agent-systems)";
const TITLE = "How Agents Learn";

describe("bookThickness", () => {
  test("clamps a zero-size book to the minimum spine width", () => {
    expect(bookThickness(0)).toBe(18);
  });

  test("grows with the square root of the size inside the range", () => {
    expect(bookThickness(4)).toBe(22);
    expect(bookThickness(25)).toBe(37);
  });

  test("caps a long book at the maximum spine width", () => {
    expect(bookThickness(400)).toBe(60);
  });

  test("counts a non-finite or negative size as zero", () => {
    expect(bookThickness(Number.NaN)).toBe(18);
    expect(bookThickness(-5)).toBe(18);
  });
});

describe("bookHeight", () => {
  test("maps a seed to a fixed standing height", () => {
    expect(bookHeight("Issue 1")).toBe(172);
    expect(bookHeight("Issue 2")).toBe(148);
    expect(bookHeight("Agent Systems")).toBe(166);
    expect(bookHeight("")).toBe(160);
  });

  test("returns one of the five standing heights", () => {
    const heights = new Set([148, 154, 160, 166, 172]);
    for (const seed of ["", "a", "Alpha Article", "βeta", "长标题"]) {
      expect(heights.has(bookHeight(seed))).toBe(true);
    }
  });
});

describe("Book3D", () => {
  test("renders one link named after the title", () => {
    render(
      <Book3D
        accent={ACCENT}
        href="/articles/how-agents-learn"
        label="Agent Systems"
        size={11}
        title={TITLE}
      />
    );

    const links = screen.getAllByRole("link");
    expect(links).toHaveLength(1);
    // The only text exposed to assistive technology is the spine title, so
    // the link matches the title alone — a name polluted by the cover or
    // spine label would not match.
    expect(screen.queryAllByRole("link", { name: TITLE })).toHaveLength(1);
    expect(screen.getByRole("link", { name: TITLE }).getAttribute("href")).toBe(
      "/articles/how-agents-learn"
    );
  });

  test("sets the --bk-* custom properties inline", () => {
    const { container } = render(
      <Book3D
        accent={ACCENT}
        href="/articles/how-agents-learn"
        label="Agent Systems"
        size={11}
        title={TITLE}
      />
    );

    const book = container.querySelector<HTMLElement>(".book3d");
    expect(book).not.toBeNull();
    expect(book?.style.getPropertyValue("--bk-t")).toBe(
      `${bookThickness(11)}px`
    );
    expect(book?.style.getPropertyValue("--bk-h")).toBe(
      `${bookHeight(TITLE)}px`
    );
    expect(book?.style.getPropertyValue("--bk-c")).toBe(ACCENT);
  });

  test("shows the ribbon only when asked", () => {
    const { container, rerender } = render(
      <Book3D
        accent={ACCENT}
        href="/articles/how-agents-learn"
        label="Agent Systems"
        size={11}
        title={TITLE}
      />
    );
    expect(container.querySelector(".book3d-ribbon")).toBeNull();

    rerender(
      <Book3D
        accent={ACCENT}
        href="/articles/how-agents-learn"
        label="Agent Systems"
        ribbon
        size={11}
        title={TITLE}
      />
    );
    expect(container.querySelector(".book3d-ribbon")).not.toBeNull();
  });

  test("shows the cover footer only with meta", () => {
    const { container, rerender } = render(
      <Book3D
        accent={ACCENT}
        href="/articles/how-agents-learn"
        label="Agent Systems"
        size={11}
        title={TITLE}
      />
    );
    expect(container.querySelector(".book3d-cover-meta")).toBeNull();

    rerender(
      <Book3D
        accent={ACCENT}
        href="/articles/how-agents-learn"
        label="Agent Systems"
        meta="45% · 11′"
        size={11}
        title={TITLE}
      />
    );
    expect(container.querySelector(".book3d-cover-meta")?.textContent).toBe(
      "45% · 11′"
    );
  });

  test("carries data-open only when open", () => {
    const { container, rerender } = render(
      <Book3D
        accent={ACCENT}
        href="/articles/how-agents-learn"
        label="Agent Systems"
        size={11}
        title={TITLE}
      />
    );
    const book = container.querySelector(".book3d");
    expect(book?.hasAttribute("data-open")).toBe(false);

    rerender(
      <Book3D
        accent={ACCENT}
        href="/articles/how-agents-learn"
        label="Agent Systems"
        open
        size={11}
        title={TITLE}
      />
    );
    expect(book?.hasAttribute("data-open")).toBe(true);
  });
});

describe("Bookshelf", () => {
  test("renders a named list with one item per child", () => {
    render(
      <Bookshelf label="Reading history">
        <Book3D
          accent={ACCENT}
          href="/articles/one"
          key="one"
          label="Agent Systems"
          size={8}
          title="One"
        />
        <Book3D
          accent={ACCENT}
          href="/articles/two"
          key="two"
          label="Alignment & Safety"
          size={14}
          title="Two"
        />
      </Bookshelf>
    );

    const shelf = screen.getByRole("list", { name: "Reading history" });
    expect(shelf.querySelectorAll("li")).toHaveLength(2);
    expect(screen.getByRole("link", { name: "One" }).getAttribute("href")).toBe(
      "/articles/one"
    );
    expect(screen.getByRole("link", { name: "Two" }).getAttribute("href")).toBe(
      "/articles/two"
    );
  });
});
