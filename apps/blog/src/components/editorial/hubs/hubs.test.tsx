import { afterEach, expect, test } from "bun:test";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { TWEAKS_STORAGE_KEY } from "@/components/tweaks/types";
import { JournalShell } from "../shell";
import { ConceptMap } from "./concepts";
import { Essays, Paths } from "./index";
import { ReadingList } from "./reading";

afterEach(() => {
  cleanup();
  localStorage.removeItem("howardism:journal-preferences");
  localStorage.removeItem(TWEAKS_STORAGE_KEY);
});

const featured = {
  description: "A featured article.",
  slug: "featured",
  title: "Featured article",
  translatedDescription: "精選文章摘要。",
  translatedTitle: "精選文章",
};
const original = {
  description: "An English article.",
  slug: "english",
  title: "English article",
};

test("essays list featured links first and localize only available articles", () => {
  render(
    <JournalShell>
      <Essays featured={[featured]} remaining={[original]} />
    </JournalShell>
  );
  const lists = within(screen.getByRole("main")).getAllByRole("list");
  expect(within(lists[0]).getByRole("link").getAttribute("href")).toBe(
    "/articles/featured"
  );
  expect(within(lists[1]).getByRole("link").getAttribute("href")).toBe(
    "/articles/english"
  );
  fireEvent.click(screen.getByRole("button", { name: "繁體中文" }));
  expect(
    within(lists[0])
      .getByRole("link", { name: "精選文章" })
      .getAttribute("href")
  ).toBe("/zh-TW/articles/featured");
  const fallback = within(lists[1]).getByRole("link", {
    name: "English article",
  });
  expect(fallback.getAttribute("href")).toBe("/articles/english");
  expect(fallback.getAttribute("lang")).toBe("en");
});

test("paths keep the selected language for notes and fall back per section", () => {
  const note = { en: "Compare the evidence.", "zh-TW": "比較證據。" };
  render(
    <JournalShell>
      <Paths
        paths={[
          {
            id: "curated",
            title: { en: "Evidence", "zh-TW": "證據" },
            steps: [
              {
                article: featured,
                note,
                section: { id: "examples", title: "Examples" },
                translatedSection: { id: "實例", title: "實例" },
              },
              {
                article: featured,
                note,
                section: { id: "results", title: "Results" },
              },
            ],
          },
        ]}
      />
    </JournalShell>
  );
  const list = within(screen.getByRole("list"));
  const hrefs = () =>
    list.getAllByRole("link").map((link) => link.getAttribute("href"));
  expect(hrefs()).toEqual([
    "/articles/featured#examples",
    "/articles/featured#results",
  ]);
  fireEvent.click(screen.getByRole("button", { name: "繁體中文" }));
  expect(hrefs()).toEqual([
    `/zh-TW/articles/featured#${encodeURIComponent("實例")}`,
    "/articles/featured#results",
  ]);
  expect(screen.getByRole("heading", { name: "證據" })).toBeTruthy();
  expect(list.getAllByText(note["zh-TW"])).toHaveLength(2);
});

test("a domain map filters by either title and retains cross-domain and questions links", () => {
  render(
    <JournalShell>
      <ConceptMap
        group={{
          domain: "agent-systems",
          concepts: [
            { ...featured, incoming: [], outgoing: [original] },
            {
              description: "Another concept.",
              slug: "another",
              title: "Another",
              incoming: [],
              outgoing: [],
            },
          ],
          questionCount: 2,
        }}
      />
    </JournalShell>
  );
  const main = within(screen.getByRole("main"));
  expect(
    main.getByRole("link", { name: "Open Questions (2)" }).getAttribute("href")
  ).toBe("/questions?domain=agent-systems");
  const filter = main.getByRole("searchbox", {
    name: "Filter concepts by title",
  });
  fireEvent.change(filter, { target: { value: "精選" } });
  expect(main.getByRole("status").textContent).toBe("1 concept");
  expect(main.queryByRole("heading", { name: "Another" })).toBeNull();
  fireEvent.click(main.getByText("Connections (1)"));
  expect(main.getByText("English article").getAttribute("href")).toBe(
    "/articles/english"
  );
  fireEvent.change(filter, { target: { value: "absent" } });
  expect(main.getByRole("status").textContent).toBe("No concepts found.");
});

test("reading list links to Shelf and keeps URL-less wiki citations usable", () => {
  render(
    <JournalShell>
      <ReadingList
        paths={[
          {
            id: "evidence",
            title: { en: "Evidence", "zh-TW": "證據" },
            steps: [featured, original].map((article) => ({
              article,
              note: { en: "Review", "zh-TW": "複習" },
              section: { id: "intro", title: "Introduction" },
              translatedSection:
                article === featured
                  ? { id: "intro", title: "介紹" }
                  : undefined,
            })),
          },
        ]}
        sources={[
          {
            articles: [featured],
            kind: "Paper",
            title: "Published source",
            url: "https://example.com/paper",
          },
          { articles: [original], kind: "Note", title: "Source without a URL" },
        ]}
      />
    </JournalShell>
  );
  expect(
    screen.getByRole("link", { name: "Your Shelf" }).getAttribute("href")
  ).toBe("/shelf");
  expect(
    screen.getByRole("link", { name: "Published source" }).getAttribute("href")
  ).toBe("https://example.com/paper");
  expect(
    screen.getByRole("heading", { name: "Source without a URL" })
  ).toBeTruthy();
  expect(
    screen.getByRole("link", { name: "English article" }).getAttribute("href")
  ).toBe("/articles/english");
  fireEvent.click(screen.getByRole("button", { name: "繁體中文" }));
  expect(screen.getByText("介紹").closest("a")?.getAttribute("href")).toBe(
    "/zh-TW/articles/featured#intro"
  );
});
