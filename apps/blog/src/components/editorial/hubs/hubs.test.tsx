import { afterEach, describe, expect, it } from "bun:test";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { editorialDataset } from "@/lib/editorial/dataset";
import { JournalShell } from "../shell";
import { Concept, Concepts, Essays, Paths, Questions } from "./index";

const { concepts, essays, openQuestions, readingPaths } = editorialDataset;
const defaultUrl = window.location.href;
const openQuestionsUrl = "http://localhost/open-questions";
const domainHeading = "Domain";
const statusHeading = "Status";

function setUrl(url: URL | string) {
  const browser = window as unknown as {
    happyDOM: { setURL: (next: string) => void };
  };
  browser.happyDOM.setURL(String(url));
}

function questionRows() {
  return Array.from(
    document.querySelectorAll(".editorial-hub__question"),
    ({ id }) => id
  );
}

afterEach(() => {
  cleanup();
  localStorage.removeItem("howardism:journal-preferences");
  localStorage.removeItem("howardism:tweaks");
  setUrl(defaultUrl);
});

describe("editorial discovery hubs", () => {
  it("links the journal hubs and archive, and shows Chinese copy and glosses", () => {
    const [essay] = essays;
    if (!essay) {
      throw new Error("The essay hub needs a published essay");
    }

    render(
      <JournalShell>
        <Essays />
      </JournalShell>
    );
    fireEvent.click(screen.getByRole("button", { name: "繁體中文" }));

    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("論文");
    expect(
      screen
        .getByRole("link", { name: essay.title["zh-Hant"] })
        .getAttribute("href")
    ).toBe(`/essays/${essay.id}`);
    const preferences = screen.getByText("閱讀偏好").closest("summary");
    if (!preferences) {
      throw new Error("Missing preferences disclosure");
    }
    fireEvent.click(preferences);
    fireEvent.click(screen.getByRole("checkbox", { name: "顯示詞語註解" }));
    expect(screen.getByText(essay.title.en).getAttribute("lang")).toBe("en");

    const main = within(screen.getByRole("main"));
    expect(
      main.getByRole("link", { name: "瀏覽筆記索引" }).getAttribute("href")
    ).toBe("/articles");
    const links = within(
      main.getByRole("navigation", { name: "探索期刊" })
    ).getAllByRole("link");
    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      "/concepts",
      "/open-questions",
      "/paths",
    ]);
  });

  it("provides the domain anchors and links directed concept relations", () => {
    const { rerender } = render(<Concepts />);
    const jump = within(
      screen.getByRole("navigation", { name: "Jump to a domain" })
    );
    for (const link of jump.getAllByRole("link")) {
      const fragment = link.getAttribute("href")?.slice(1);
      expect(fragment && document.getElementById(fragment)).toBeTruthy();
    }

    const [source] = concepts;
    const target = concepts.find(
      ({ id }) => id === source?.relations[0]?.targetId
    );
    if (!(source && target)) {
      throw new Error("The concept hub needs a directed relation");
    }
    const sourceHref = `/concepts/${source.id}`;
    expect(
      screen.getByRole("link", { name: source.title.en }).getAttribute("href")
    ).toBe(sourceHref);

    rerender(<Concept slug={source.id} />);
    const outgoing = screen.getByRole("heading", {
      name: "From this concept",
    }).parentElement;
    expect(outgoing?.querySelector("li a")?.getAttribute("href")).toBe(
      `/concepts/${target.id}`
    );

    rerender(<Concept slug={target.id} />);
    const incoming = screen.getByRole("heading", {
      name: "Toward this concept",
    }).parentElement;
    expect(incoming?.querySelector(`a[href="${sourceHref}"]`)).toBeTruthy();
  });

  it("intersects domain and status filters and reveals an excluded deep link", () => {
    setUrl(openQuestionsUrl);
    const [wanted] = openQuestions;
    const domain = concepts.find(({ id }) =>
      wanted?.conceptIds.includes(id)
    )?.domain;
    const excluded = openQuestions.find(
      ({ status }) => status !== wanted?.status
    );
    if (!(wanted && domain && excluded)) {
      throw new Error(
        "Question discovery needs two statuses and a linked concept"
      );
    }
    const expected = openQuestions.filter(
      (question) =>
        question.status === wanted.status &&
        concepts.some(
          (concept) =>
            concept.domain === domain &&
            question.conceptIds.includes(concept.id)
        )
    );

    render(<Questions />);
    const domainFilter =
      screen.getByLabelText<HTMLSelectElement>(domainHeading);
    const statusFilter =
      screen.getByLabelText<HTMLSelectElement>(statusHeading);
    fireEvent.change(domainFilter, { target: { value: domain } });
    fireEvent.change(statusFilter, { target: { value: wanted.status } });
    expect(questionRows()).toEqual(expected.map(({ id }) => id));
    expect(document.getElementById(excluded.id)).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(questionRows()).toHaveLength(openQuestions.length);
    fireEvent.change(statusFilter, { target: { value: wanted.status } });
    const target = new URL(`#${excluded.id}`, openQuestionsUrl);
    act(() => {
      setUrl(target);
      window.dispatchEvent(new Event("hashchange"));
    });
    expect(domainFilter.value).toBe("");
    expect(statusFilter.value).toBe("");
    const anchored = document.getElementById(excluded.id);
    expect(
      anchored?.querySelector(
        `a[href="/essays/${excluded.anchor.essayId}#${excluded.anchor.paragraphId}"]`
      )
    ).toBeTruthy();
    expect(
      screen
        .getByRole("link", { name: "Questions from the notes" })
        .getAttribute("href")
    ).toBe("/questions");
  });

  it("reopens a filtered question from a search result on the same page", () => {
    setUrl(openQuestionsUrl);
    const [question] = openQuestions;
    const filter = openQuestions.find(
      ({ status }) => status !== question?.status
    )?.status;
    if (!(question && filter)) {
      throw new Error("Question discovery needs two statuses");
    }

    render(
      <>
        <a
          href={`/open-questions#${question.id}`}
          onClick={(event) => event.preventDefault()}
        >
          Search result
        </a>
        <Questions />
      </>
    );
    fireEvent.change(screen.getByLabelText(statusHeading), {
      target: { value: filter },
    });
    expect(document.getElementById(question.id)).toBeNull();

    fireEvent.click(screen.getByRole("link", { name: "Search result" }));
    expect(document.getElementById(question.id)).toBeTruthy();
  });

  it("links each reading step to its essay paragraph in sequence", () => {
    render(<Paths />);
    const [path] = readingPaths;
    if (!path) {
      throw new Error("The paths hub needs a published path");
    }

    const steps = document.getElementById(path.id)?.querySelectorAll("ol a");
    expect(
      Array.from(steps ?? [], (step) => step.getAttribute("href"))
    ).toEqual(
      path.steps.map(
        ({ anchor }) => `/essays/${anchor.essayId}#${anchor.paragraphId}`
      )
    );
  });
});
