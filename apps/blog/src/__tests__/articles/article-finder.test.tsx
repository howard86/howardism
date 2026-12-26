import { afterEach, beforeEach, expect, it } from "bun:test";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";

import { ArticleFinder } from "@/app/(blog)/articles/article-finder";
import type { IndexArticle } from "@/app/(blog)/articles/index-row";

function note(
  title: string,
  readingTime: number,
  topic: "agent-systems" | "agent-security" = "agent-systems"
): IndexArticle {
  return {
    slug: title.toLowerCase(),
    meta: {
      date: "2026-04-12",
      description: "Notes about agents",
      domain: topic,
      readingTime,
      tag: "Concept",
      tags: ["task-design"],
      title,
    },
  };
}

const articles = [
  note("Alpha", 10),
  note("Beta", 11),
  note("Gamma", 30, "agent-security"),
  note("Delta", 31),
];

const previousUrl = window.location.href;
const { happyDOM } = window as unknown as {
  happyDOM: { setURL: (url: string) => void };
};
beforeEach(() => happyDOM.setURL("http://localhost/articles/"));

afterEach(() => {
  cleanup();
  happyDOM.setURL(previousUrl);
});

function showIndex(rows = articles) {
  render(
    <ArticleFinder
      articles={rows}
      domains={new Set(["agent-systems", "agent-security"])}
      navigable={new Set()}
    >
      <h2>All sections</h2>
    </ArticleFinder>
  );
}

it("combines subject, title, topic and time filters, then restores the index and focus", () => {
  window.history.replaceState(null, "", "/articles?ref=home#concept");
  showIndex();
  const search = screen.getByRole("searchbox", { name: "Search articles" });
  fireEvent.change(search, { target: { value: "TASK design" } });
  fireEvent.change(screen.getByRole("combobox", { name: "Reading time" }), {
    target: { value: "medium" },
  });
  const results = within(
    screen.getByRole("region", { name: "Filtered articles" })
  );
  expect(results.getByRole("status").textContent).toBe("2 articles");
  expect(
    results.getByRole("link", { name: "Gamma" }).getAttribute("href")
  ).toBe("/articles/gamma");
  fireEvent.change(screen.getByRole("combobox", { name: "Filter by topic" }), {
    target: { value: "agent-systems" },
  });
  expect(screen.getByRole("status").textContent).toBe("1 article");
  expect(screen.getByRole("link", { name: "Beta" })).toBeDefined();
  expect(new URLSearchParams(window.location.search).get("q")).toBe(
    "TASK design"
  );
  expect(window.location.hash).toBe("");
  fireEvent.change(search, { target: { value: "Delta" } });
  expect(screen.getByRole("status").textContent).toBe("0 articles");
  fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
  expect(window.location.search).toBe("?ref=home");
  expect(document.activeElement).toBe(search);
  expect(screen.getByRole("heading", { name: "All sections" })).toBeDefined();
});

it("restores shared filters, including boundary durations, and ignores unknown filters", () => {
  window.history.replaceState(
    null,
    "",
    "/articles?q=alpha&time=short&domain=unknown"
  );
  showIndex();
  expect(screen.getByRole("link", { name: "Alpha" })).toBeDefined();
  expect(screen.getByRole("status").textContent).toBe("1 article");
  window.history.replaceState(null, "", "/articles?time=long");
  fireEvent.popState(window);
  expect(screen.getByRole("link", { name: "Delta" })).toBeDefined();
  expect(screen.getByRole("status").textContent).toBe("1 article");
});

it("can reach later matches and starts a new query from the first page", () => {
  window.history.replaceState(null, "", "/articles?time=short");
  showIndex(Array.from({ length: 21 }, (_, i) => note(`Entry${i}`, 7)));
  expect(screen.queryByText("Entry20")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Show more articles" }));
  expect(screen.getByRole("link", { name: "Entry20" })).toBeDefined();
  fireEvent.change(screen.getByRole("searchbox"), {
    target: { value: "entry" },
  });
  expect(screen.queryByText("Entry20")).toBeNull();
  expect(screen.getByRole("status").textContent).toBe("21 articles");
});
