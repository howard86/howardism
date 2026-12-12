import { afterEach, expect, test } from "bun:test";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { editorialDataset } from "@/lib/editorial/dataset";
import ConceptPage, {
  generateStaticParams as conceptParams,
} from "./concepts/[slug]/page";
import ConceptsPage from "./concepts/page";
import EssayPage, {
  generateStaticParams as essayParams,
} from "./essays/[slug]/page";
import EssaysPage from "./essays/page";
import JournalLayout from "./layout";
import QuestionsPage from "./open-questions/page";
import PathsPage from "./paths/page";
import ReadingListPage from "./reading-list/page";

const { concepts, essays, openQuestions, readingPaths, sources } =
  editorialDataset;

afterEach(() => {
  cleanup();
  localStorage.removeItem("howardism:journal-preferences");
});

test("the journal layout exposes search and the discovery routes render their hubs", async () => {
  const { rerender } = render(
    <JournalLayout>
      <EssaysPage />
    </JournalLayout>
  );
  const nav = within(
    screen.getByRole("navigation", { name: "Journal navigation" })
  );
  const hubNav = within(
    screen.getByRole("navigation", { name: "Explore the journal" })
  );

  expect(screen.getByRole("button", { name: "Search" })).toBeTruthy();
  fireEvent.keyDown(window, { ctrlKey: true, key: "k" });
  const search = within(screen.getByRole("dialog", { name: "Search" }));
  const field = search.getByRole("searchbox");
  expect(document.activeElement).toBe(field);
  fireEvent.change(field, { target: { value: essays[0].title.en } });
  expect(
    await search.findByRole("link", { name: `${essays[0].title.en} Essay` })
  ).toBeTruthy();
  fireEvent.click(search.getByRole("button", { name: "Close" }));

  for (const [name, href] of [
    ["Essays & Notes", "/essays"],
    ["Concept Maps", "/concepts"],
    ["Open Questions", "/open-questions"],
    ["Reading List", "/reading-list"],
  ]) {
    expect(nav.getByRole("link", { name }).getAttribute("href")).toBe(href);
  }
  expect(
    hubNav.getByRole("link", { name: "Reading paths" }).getAttribute("href")
  ).toBe("/paths");

  for (const [Page, heading] of [
    [EssaysPage, "Essays"],
    [ConceptsPage, "Concepts"],
    [QuestionsPage, "Open questions"],
    [PathsPage, "Reading paths"],
    [ReadingListPage, "Reading list"],
  ] as const) {
    rerender(
      <JournalLayout>
        <Page />
      </JournalLayout>
    );
    expect(
      screen.getByRole("heading", { level: 1, name: heading })
    ).toBeTruthy();
  }
  for (const source of sources) {
    expect(
      document
        .getElementById(source.id)
        ?.querySelector("a")
        ?.getAttribute("href")
    ).toBe(source.url);
  }
});

test("every published concept has a statically generated detail page", async () => {
  expect(conceptParams()).toEqual(concepts.map(({ id }) => ({ slug: id })));
  const { rerender } = render(
    <JournalLayout>
      <ConceptsPage />
    </JournalLayout>
  );
  const indexLinks = new Set(
    within(screen.getByRole("main"))
      .getAllByRole("link")
      .map((link) => link.getAttribute("href"))
  );
  for (const { id, title } of concepts) {
    expect(indexLinks.has(`/concepts/${id}`)).toBe(true);
    rerender(
      <JournalLayout>
        {await ConceptPage({ params: Promise.resolve({ slug: id }) })}
      </JournalLayout>
    );
    expect(
      screen.getByRole("heading", { level: 1, name: title.en })
    ).toBeTruthy();
  }
});

test("question and reading-path links resolve to published passages in both languages", async () => {
  expect(essayParams()).toEqual(essays.map(({ id }) => ({ slug: id })));
  const { rerender } = render(
    <JournalLayout>
      <QuestionsPage />
    </JournalLayout>
  );
  const links = () =>
    within(screen.getByRole("main"))
      .getAllByRole("link")
      .map((link) => link.getAttribute("href") ?? "")
      .filter((href) => href.startsWith("/essays/"));
  const questionLinks = links();
  expect(questionLinks).toEqual(
    openQuestions.map(
      ({ anchor }) => `/essays/${anchor.essayId}#${anchor.paragraphId}`
    )
  );
  rerender(
    <JournalLayout>
      <PathsPage />
    </JournalLayout>
  );
  const pathLinks = links();
  expect(pathLinks).toEqual(
    readingPaths.flatMap(({ steps }) =>
      steps.map(
        ({ anchor }) => `/essays/${anchor.essayId}#${anchor.paragraphId}`
      )
    )
  );

  for (const essay of essays) {
    const page = await EssayPage({
      params: Promise.resolve({ slug: essay.id }),
    });
    rerender(<JournalLayout>{page}</JournalLayout>);
    expect(screen.getByRole("progressbar")).toBeTruthy();
    const paragraphs = essay.sections.flatMap(
      ({ paragraphs: entries }) => entries
    );
    const prefix = `/essays/${essay.id}#`;
    const anchors = [...questionLinks, ...pathLinks]
      .filter((href) => href.startsWith(prefix))
      .map((href) => href.slice(prefix.length));

    for (const locale of ["en", "zh-Hant"] as const) {
      fireEvent.click(
        screen.getByRole("button", {
          name: locale === "en" ? "English" : "繁體中文",
        })
      );
      expect(
        screen.getByRole("heading", { level: 1, name: essay.title[locale] })
      ).toBeTruthy();
      for (const id of anchors) {
        const paragraph = paragraphs.find((entry) => entry.id === id);
        if (!paragraph) {
          throw new Error(`Unknown passage ${id}`);
        }
        expect(document.getElementById(id)?.textContent).toContain(
          paragraph.text[locale]
        );
      }
    }
  }
});
