import { afterEach, expect, mock, spyOn, test } from "bun:test";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { editorialDataset } from "@/lib/editorial/dataset";
import { JournalShell } from "../shell";
import { projectEssayReader } from "./data";
import { EssayReader } from "./index";
import { GraphDisclosure } from "./navigation";

const signalSlug = "when-a-signal-earns-trust";
const dashboardSlug = "what-a-dashboard-cannot-govern";
const firstSourceName = /^Source 1 · /u;
const readerBreakpoint = "(min-width: 80rem)";
let restoreReaderViewport: (() => void) | undefined;

function findEssay(slug: string) {
  const essay = editorialDataset.essays.find(({ id }) => id === slug);
  if (!essay) {
    throw new Error(`Expected the ${slug} essay`);
  }
  return essay;
}

function mockReaderViewport(matches = false) {
  const media = Object.assign(new EventTarget(), {
    matches,
    media: readerBreakpoint,
  });
  const nativeMatchMedia = window.matchMedia.bind(window);
  const matchMedia = spyOn(window, "matchMedia").mockImplementation((query) =>
    query === readerBreakpoint
      ? (media as unknown as MediaQueryList)
      : nativeMatchMedia(query)
  );
  restoreReaderViewport = () => matchMedia.mockRestore();
  return (desktop: boolean) => {
    media.matches = desktop;
    act(() => {
      media.dispatchEvent(
        Object.assign(new Event("change"), { matches: desktop })
      );
    });
  };
}

function renderEssay(slug = signalSlug) {
  return render(
    <JournalShell>
      <EssayReader
        actions={<button type="button">Save essay</button>}
        data={projectEssayReader(findEssay(slug))}
        tools={<button type="button">Essay tools</button>}
      />
    </JournalShell>
  );
}

afterEach(() => {
  cleanup();
  restoreReaderViewport?.();
  restoreReaderViewport = undefined;
  delete document.documentElement.dataset.focusMode;
  localStorage.clear();
  window.history.replaceState(null, "", window.location.pathname);
});

test("projects only the sources, notes, graph and continuation summaries used by the essay", () => {
  const essay = findEssay(signalSlug);
  const [previousSection, ...remainingSections] = essay.sections;
  const [firstParagraph, ...remainingParagraphs] = previousSection.paragraphs;
  const citationOnly = "ostrom-1990";
  const data = projectEssayReader({
    ...essay,
    sections: [
      {
        ...previousSection,
        paragraphs: [
          { ...firstParagraph, sourceIds: [citationOnly] },
          ...remainingParagraphs,
        ],
      },
      ...remainingSections,
    ],
  });
  expect("bibliography" in data.essay).toBe(false);
  expect(data.sources.map(({ id }) => id)).toEqual([
    ...essay.bibliography,
    citationOnly,
  ]);
  expect(data.sources.every((source) => !("bibtex" in source))).toBe(true);
  expect(data.relatedEssays).toEqual([
    { id: dashboardSlug, title: findEssay(dashboardSlug).title },
  ]);
  expect(data.openQuestions).toEqual(
    editorialDataset.openQuestions
      .filter(({ anchor }) => anchor.essayId === signalSlug)
      .map(({ anchor: { paragraphId, sectionId }, id, prompt }) => ({
        anchor: { paragraphId, sectionId },
        id,
        prompt,
      }))
  );
  const [path] = editorialDataset.readingPaths;
  expect(data.readingPaths).toEqual([
    {
      id: path.id,
      steps: path.steps
        .filter(({ anchor }) => anchor.essayId === signalSlug)
        .map(({ anchor: { paragraphId, sectionId }, note }) => ({
          anchor: { paragraphId, sectionId },
          note,
        })),
      title: path.title,
    },
  ]);
  const graphIds = new Set(data.concepts.map(({ id }) => id));
  expect(essay.conceptIds.every((id) => graphIds.has(id))).toBe(true);
  expect(graphIds.size).toBeGreaterThan(essay.conceptIds.length);
  expect(graphIds.size).toBeLessThan(editorialDataset.concepts.length);
  expect(
    data.concepts.every(({ relations }) =>
      relations.every(({ targetId }) => graphIds.has(targetId))
    )
  ).toBe(true);
});

test("renders bilingual titles, metadata and stable essay anchors with the header and tool slots", () => {
  const { container } = renderEssay();
  const essay = findEssay(signalSlug);
  const article = screen.getByRole("article");
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(
    essay.title.en
  );
  expect(
    container.querySelector(".er-alternate-title")?.getAttribute("lang")
  ).toBe("zh-Hant");
  expect(container.querySelector(".er-alternate-title")?.textContent).toBe(
    essay.title["zh-Hant"]
  );
  expect(
    container.querySelector(".er-header time")?.getAttribute("datetime")
  ).toBe(essay.revision.date);
  expect(
    container
      .querySelector(".er-header")
      ?.contains(screen.getByRole("button", { name: "Save essay" }))
  ).toBe(true);
  expect(
    article.nextElementSibling?.contains(
      screen.getByRole("button", { name: "Essay tools" })
    )
  ).toBe(true);
  expect(
    article.querySelector("section#the-decision p#the-queue-alert")
  ).not.toBeNull();
  expect(
    within(article)
      .getByText("p × L > C")
      .closest("figure")
      ?.querySelector("figcaption")
  ).not.toBeNull();
  expect(
    within(article)
      .getByRole("heading", { name: "Thesis" })
      .closest(".er-callout")
  ).not.toBeNull();
  expect(
    within(article).getByRole("heading", { name: "Theory" })
  ).not.toBeNull();
  expect(
    within(article).getByRole("heading", { name: "Research synthesis" })
  ).not.toBeNull();
  expect(
    within(article)
      .getByRole("link", {
        name: "What a Dashboard Cannot Govern",
      })
      .getAttribute("href")
  ).toBe(`/essays/${dashboardSlug}`);
  const paragraph = article.querySelector("#the-queue-alert");
  fireEvent.click(screen.getByRole("button", { name: "繁體中文" }));
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(
    essay.title["zh-Hant"]
  );
  expect(article.querySelector("#the-queue-alert")).toBe(paragraph);
  expect(paragraph?.textContent).toContain("上午九點十五分");
});

test("renders the dataset table with localized headers, caption and paragraph anchor", () => {
  renderEssay(dashboardSlug);
  const table = screen.getByRole("table", {
    name: "An illustrative comparison of measures for the same queue.",
  });
  expect(
    within(table).getByRole("columnheader", { name: "Measure" })
  ).not.toBeNull();
  expect(
    within(table).getByRole("rowheader", { name: "Median first reply" })
  ).not.toBeNull();
  expect(
    table.closest(".er-paragraph")?.querySelector("p#compare-three-signals")
  ).not.toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "繁體中文" }));
  expect(
    screen.getByRole("table", { name: "同一案件佇列中三項指標的示意比較。" })
  ).toBe(table);
});

test.each([signalSlug, dashboardSlug])(
  "reserves both editions in the masthead and thesis for %s",
  (slug) => {
    const { container } = renderEssay(slug);
    const essay = findEssay(slug);
    const heading = screen.getByRole("heading", { level: 1 });
    const masthead = heading.closest("header");
    const thesis = container.querySelector(".er-thesis");
    const sizingCopies = masthead?.querySelectorAll(".er-edition-sizing");
    expect(sizingCopies).toHaveLength(4);
    expect(sizingCopies?.[1]?.textContent).toBe(essay.title["zh-Hant"]);
    expect(sizingCopies?.[2]?.textContent).toBe(essay.title.en);
    expect(sizingCopies?.[3]?.textContent).toBe(essay.revision.note["zh-Hant"]);
    expect(thesis?.querySelector(".er-edition-sizing p")?.textContent).toBe(
      essay.thesis["zh-Hant"]
    );
    expect(
      container.querySelector(
        ".er-edition-sizing :is(h1, h2, a, button, [tabindex])"
      )
    ).toBeNull();
    expect(
      Array.from(container.querySelectorAll(".er-edition-sizing")).every(
        (element) => element.getAttribute("aria-hidden") === "true"
      )
    ).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: "繁體中文" }));

    expect(
      screen.getByRole("heading", { name: essay.title["zh-Hant"], level: 1 })
    ).toBe(heading);
    expect(thesis?.querySelector(".er-edition-sizing p")?.textContent).toBe(
      essay.thesis.en
    );
    expect(screen.getByRole("heading", { name: "核心論點" })).not.toBeNull();
  }
);

test("renders numbered bibliography links and citation targets before hydration", () => {
  const markup = renderToStaticMarkup(
    <EssayReader data={projectEssayReader(findEssay(signalSlug))} />
  );
  const page = new DOMParser().parseFromString(markup, "text/html");
  const citations = page.querySelectorAll('.er-citations a[href^="#"]');
  expect(citations.length).toBeGreaterThan(0);
  for (const citation of citations) {
    const id = citation.getAttribute("href")?.slice(1) ?? "";
    const source = page.getElementById(id);
    expect(source?.querySelector("a")?.textContent).toStartWith(
      `${citation.textContent} `
    );
  }
});

test("opens source previews by hover and tap, supports Escape and exposes bibliography jumps", () => {
  renderEssay();
  const citation = screen.getByRole("link", { name: firstSourceName });
  const wrapper = citation.parentElement ?? citation;
  expect(citation.getAttribute("aria-expanded")).toBe("false");
  fireEvent.pointerEnter(wrapper, { pointerType: "mouse" });
  expect(citation.getAttribute("aria-expanded")).toBe("true");
  expect(
    screen
      .getByRole("link", { name: "Jump to bibliography" })
      .getAttribute("href")
  ).toBe("#source-simon-1955");
  fireEvent.pointerLeave(wrapper, { pointerType: "mouse" });
  expect(citation.getAttribute("aria-expanded")).toBe("false");
  expect(fireEvent.click(citation, { ctrlKey: true })).toBe(true);
  expect(citation.getAttribute("aria-expanded")).toBe("false");
  expect(fireEvent.click(citation)).toBe(false);
  const jump = screen.getByRole("link", { name: "Jump to bibliography" });
  jump.focus();
  fireEvent.keyDown(jump, { key: "Escape" });
  expect(document.activeElement).toBe(citation);
  expect(citation.getAttribute("aria-expanded")).toBe("false");
  expect(document.getElementById("source-simon-1955")).not.toBeNull();
});

test("keeps an open source preview in the viewport when the edition changes", () => {
  const { container } = renderEssay();
  const citation = screen.getByRole("link", { name: firstSourceName });
  const origin = citation.parentElement;
  const reader = container.querySelector(".er-reader");
  const viewportWidth = 1024;
  const viewportHeight = 768;
  // Pin the viewport so window sizes left behind by other suites cannot move
  // the expected placement.
  const viewport = document.documentElement;
  Object.defineProperties(viewport, {
    clientHeight: { configurable: true, value: viewportHeight },
    clientWidth: { configurable: true, value: viewportWidth },
  });
  const fontSize = 24;
  const bounds = spyOn(
    HTMLElement.prototype,
    "getBoundingClientRect"
  ).mockImplementation(function (this: HTMLElement) {
    if (this === citation || this === origin) {
      const top =
        reader?.getAttribute("lang") === "en" ? 90 : viewportHeight - 40;
      return new DOMRect(viewportWidth - 40, top, 20, fontSize);
    }
    if (this.classList.contains("journal-header")) {
      return new DOMRect(0, 0, viewportWidth, 64);
    }
    return new DOMRect();
  });
  try {
    fireEvent.click(citation);
    const id = citation.getAttribute("aria-controls") ?? "";
    const card = document.getElementById(id);
    if (!card) {
      throw new Error("Expected the citation preview to open");
    }
    Object.defineProperties(card, {
      offsetHeight: {
        get: () => (reader?.getAttribute("lang") === "en" ? 120 : 190),
      },
      offsetWidth: { value: 200 },
    });
    fireEvent.resize(window);
    expect(card.style.left).toBe("-168px");
    expect(card.style.top).toBe("24px");

    fireEvent.click(screen.getByRole("button", { name: "繁體中文" }));

    expect(document.getElementById(id)).toBe(card);
    expect(card.style.top).toBe("-190px");
    expect(
      within(card).getByRole("link", { name: "前往參考文獻" })
    ).toBeTruthy();
  } finally {
    bounds.mockRestore();
    Reflect.deleteProperty(viewport, "clientHeight");
    Reflect.deleteProperty(viewport, "clientWidth");
  }
});

test("keeps the same essay passage at its reading offset when the edition changes", () => {
  renderEssay();
  const header = document.querySelector(".journal-header");
  const passage = document.getElementById("cost-threshold");
  const scrollBy = spyOn(window, "scrollBy").mockImplementation(
    () => undefined
  );
  const bounds = spyOn(
    HTMLElement.prototype,
    "getBoundingClientRect"
  ).mockImplementation(function (this: HTMLElement) {
    if (this === header) {
      return new DOMRect(0, 0, 500, 50);
    }
    if (this === passage) {
      const english = this.closest(".er-reader")?.getAttribute("lang") === "en";
      return new DOMRect(0, english ? 30 : 170, 500, 80);
    }
    return new DOMRect();
  });
  const rects = spyOn(
    HTMLElement.prototype,
    "getClientRects"
  ).mockImplementation(function (this: HTMLElement) {
    return [this.getBoundingClientRect()] as unknown as DOMRectList;
  });
  try {
    fireEvent.click(screen.getByRole("button", { name: "繁體中文" }));
    expect(document.getElementById("cost-threshold")).toBe(passage);
    expect(scrollBy).toHaveBeenCalledWith({ behavior: "instant", top: 140 });
  } finally {
    rects.mockRestore();
    bounds.mockRestore();
    scrollBy.mockRestore();
  }
});

test("toggles concept highlights without removing the definition and concept jump", () => {
  const { container } = renderEssay();
  const paragraph = container.querySelector<HTMLElement>("p#name-the-choice");
  if (!paragraph) {
    throw new Error("Expected the original essay paragraph");
  }
  const term = within(paragraph).getByRole("button", {
    name: "Bounded rationality",
  });
  expect(term.classList.contains("er-gloss")).toBe(false);
  fireEvent.click(screen.getByText("Preferences"));
  fireEvent.click(screen.getByRole("checkbox", { name: "Show glosses" }));
  expect(term.classList.contains("er-gloss")).toBe(true);
  fireEvent.click(term);
  expect(
    screen.getByRole("link", { name: "Explore concept" }).getAttribute("href")
  ).toBe("/concepts/bounded-rationality");
  fireEvent.pointerDown(screen.getByRole("heading", { level: 1 }));
  expect(term.getAttribute("aria-expanded")).toBe("false");
});

test("filters notes at paragraph anchors and in the mobile drawer", () => {
  mockReaderViewport();
  const { container } = renderEssay();
  const paragraph = container
    .querySelector("p#cost-threshold")
    ?.closest(".er-paragraph");
  expect(paragraph?.querySelector("[data-kind='method']")).not.toBeNull();
  expect(paragraph?.querySelector("[data-kind='question']")).not.toBeNull();
  expect(
    paragraph?.querySelector("[data-kind='method'] a")?.getAttribute("href")
  ).toBe("/paths#from-signals-to-shared-rules");
  expect(
    paragraph?.querySelector("[data-kind='question'] a")?.getAttribute("href")
  ).toBe("/open-questions#price-a-displaced-task");
  expect(
    container.querySelector(".er-margin [data-kind='synthesis']")
  ).not.toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Margin notes" }));
  const drawer = screen.getByRole("dialog", { name: "Margin notes" });
  fireEvent.click(within(drawer).getByRole("radio", { name: "Questions" }));
  expect(paragraph?.querySelector("[data-kind='method']")).toBeNull();
  expect(
    within(drawer)
      .getAllByRole("link", { name: "Essay" })
      .map((link) => link.getAttribute("href"))
  ).toContain("#cost-threshold");
  fireEvent.click(within(drawer).getByRole("radio", { name: "Hidden" }));
  expect(container.querySelector(".er-margin")).toBeNull();
  expect(
    within(drawer).getByText("There are no notes for this selection.")
  ).not.toBeNull();
  fireEvent.click(within(drawer).getByRole("button", { name: "Close" }));
  expect(screen.queryByRole("dialog")).toBeNull();
});

test("jumps from a mobile synthesis note to the essay and restores focus there", async () => {
  mockReaderViewport();
  renderEssay();
  fireEvent.click(screen.getByRole("button", { name: "Margin notes" }));
  const drawer = screen.getByRole("dialog", { name: "Margin notes" });
  fireEvent.click(within(drawer).getByRole("link", { name: "Synthesis" }));
  expect(screen.queryByRole("dialog")).toBeNull();
  await waitFor(() => {
    expect(window.location.hash).toBe("#essay-synthesis");
    expect(document.activeElement?.id).toBe("essay-synthesis");
  });
});

test.each([
  ["Contents", ".er-left a[aria-current]"],
  ["Margin notes", ".er-right input:checked"],
])(
  "closes the %s drawer when the desktop layout takes over",
  async (label, target) => {
    const resizeReader = mockReaderViewport();
    const { container } = renderEssay();
    fireEvent.click(screen.getByRole("button", { name: label }));
    const drawer = screen.getByRole("dialog", { name: label });

    resizeReader(true);

    expect(drawer.hasAttribute("open")).toBe(false);
    await waitFor(() =>
      expect(document.activeElement).toBe(container.querySelector(target))
    );
  }
);

test("opens and keeps the drawer at desktop width in focus mode and returns focus to the drawer button", async () => {
  const resizeReader = mockReaderViewport(true);
  renderEssay();
  const trigger = screen.getByRole("button", { name: "Contents" });
  fireEvent.click(trigger);
  expect(screen.queryByRole("dialog", { name: "Contents" })).toBeNull();

  fireEvent.click(screen.getByText("Preferences"));
  fireEvent.click(screen.getByRole("checkbox", { name: "Focus mode" }));
  expect(document.documentElement.dataset.focusMode).toBe("true");
  fireEvent.click(trigger);
  const drawer = screen.getByRole("dialog", { name: "Contents" });
  resizeReader(false);
  resizeReader(true);
  expect(drawer.hasAttribute("open")).toBe(true);

  fireEvent.click(within(drawer).getByRole("button", { name: "Close" }));
  await waitFor(() => expect(document.activeElement).toBe(trigger));
});

test("a failed graph import leaves content usable and retries on reopen", async () => {
  const loadGraph = mock(() => import("./graph")).mockRejectedValueOnce(
    new Error("Chunk unavailable")
  );
  const { container } = render(
    <>
      <h1>Essay content</h1>
      <GraphDisclosure
        lang="en"
        loadGraph={loadGraph}
        nodes={editorialDataset.concepts}
      />
    </>
  );
  const trigger = screen.getByRole("button", { name: "Local graph" });
  expect(loadGraph).not.toHaveBeenCalled();
  fireEvent.click(trigger);
  const graph = within(container);
  expect(graph.getByRole("status").textContent).toBe("Loading graph…");
  await graph.findByText("The local graph is unavailable.");
  expect(screen.getByRole("heading", { name: "Essay content" })).toBeTruthy();
  fireEvent.click(trigger);
  expect(trigger.getAttribute("aria-expanded")).toBe("false");
  fireEvent.click(trigger);
  expect(await graph.findByLabelText("Topic")).toBeTruthy();
  expect(loadGraph).toHaveBeenCalledTimes(2);
});

test("loads the graph on demand and filters directed relationships with node previews", async () => {
  mockReaderViewport();
  renderEssay();
  fireEvent.click(screen.getByRole("button", { name: "Contents" }));
  const drawer = screen.getByRole("dialog", { name: "Contents" });
  const contents = within(drawer).getByRole("navigation", { name: "Contents" });
  const scrollRegion = drawer.querySelector(".er-drawer-body");
  expect(scrollRegion?.contains(contents)).toBe(true);
  expect(
    scrollRegion?.contains(
      within(drawer).getByRole("button", { name: "Close" })
    )
  ).toBe(false);
  expect(screen.queryByLabelText("Topic")).toBeNull();
  fireEvent.click(within(drawer).getByRole("button", { name: "Local graph" }));
  expect(scrollRegion?.contains(within(drawer).getByRole("status"))).toBe(true);
  const topic = await within(drawer).findByLabelText("Topic");
  const relationship = within(drawer).getByLabelText("Relationship");
  const graph = topic.closest<HTMLElement>(".er-graph");
  if (!graph) {
    throw new Error("Expected the lazy graph to mount");
  }
  expect(scrollRegion?.contains(graph)).toBe(true);
  expect(scrollRegion?.contains(contents)).toBe(true);
  fireEvent.change(relationship, { target: { value: "constrains" } });
  fireEvent.click(
    within(graph).getByRole("button", { name: "Decision threshold" })
  );
  expect(
    within(graph)
      .getByRole("link", { name: "Explore concept" })
      .getAttribute("href")
  ).toBe("/concepts/decision-threshold");
  expect(
    within(graph).getByText(
      "Bounded rationality · Constrains · Decision threshold"
    )
  ).not.toBeNull();
  fireEvent.change(topic, { target: { value: "measurement" } });
  expect(within(graph).getByRole("status").textContent).toBe(
    "No connections match these filters."
  );
});

test.each([88, 144])(
  "realigns an initial passage at %s px only if the header covers it",
  (top) => {
    window.history.replaceState(null, "", "#cost-threshold");
    const scroll = spyOn(HTMLElement.prototype, "scrollIntoView");
    scroll.mockImplementation(() => undefined);
    const bounds = spyOn(
      HTMLElement.prototype,
      "getBoundingClientRect"
    ).mockImplementation(function (this: HTMLElement) {
      if (this.classList.contains("journal-header")) {
        return new DOMRect(0, 0, 320, 112);
      }
      if (this.id === "cost-threshold") {
        return new DOMRect(0, top, 320, 200);
      }
      return new DOMRect();
    });
    try {
      renderEssay();
      if (top < 112) {
        expect(scroll).toHaveBeenCalledWith({
          behavior: "instant",
          block: "start",
        });
        expect(scroll.mock.contexts[0]).toBe(
          document.getElementById("cost-threshold")
        );
      } else {
        expect(scroll).not.toHaveBeenCalled();
      }
      scroll.mockClear();
      fireEvent.resize(window);
      expect(scroll).not.toHaveBeenCalled();
    } finally {
      cleanup();
      scroll.mockRestore();
      bounds.mockRestore();
    }
  }
);

test("uses the fragment scroll margin for both contents views and tracks article scroll progress", async () => {
  mockReaderViewport();
  const originalObserver = globalThis.IntersectionObserver;
  let reachedSecondSection = false;
  let reachedEnd = false;
  globalThis.IntersectionObserver = class {
    observe = mock();
    disconnect = mock();
  } as unknown as typeof IntersectionObserver;
  const sectionSpy = spyOn(
    HTMLElement.prototype,
    "getBoundingClientRect"
  ).mockImplementation(function (this: HTMLElement) {
    if (this.classList.contains("journal-header")) {
      return new DOMRect(0, 0, 500, 50);
    }
    if (this.id === "where-feedback-comes-from") {
      return new DOMRect(0, reachedSecondSection ? 96 : 100, 500, 300);
    }
    if (reachedEnd && this.tagName === "ARTICLE") {
      return new DOMRect(0, -300, 500, window.innerHeight + 280);
    }
    const passed = this.tagName === "ARTICLE" || this.id === "the-decision";
    const offset = passed ? -300 : 400;
    return new DOMRect(0, offset, 500, 2000);
  });
  try {
    const { container } = renderEssay();
    const nav = screen.getByRole("navigation", { name: "Contents" });
    expect(
      within(nav)
        .getByRole("link", { name: "Name the decision" })
        .getAttribute("aria-current")
    ).toBe("location");
    const next = within(nav).getByRole("link", {
      name: "Account for the intervention",
    });
    // Simulate 2rem at a 23px root font size below a 50px header.
    for (const section of container.querySelectorAll<HTMLElement>(
      ".er-article section[id]"
    )) {
      section.style.scrollMarginBlockStart = "96px";
    }
    reachedSecondSection = true;
    fireEvent.scroll(window);
    await waitFor(() =>
      expect(next.getAttribute("aria-current")).toBe("location")
    );
    fireEvent.click(screen.getByRole("button", { name: "Contents" }));
    const drawer = screen.getByRole("dialog", { name: "Contents" });
    expect(
      within(drawer)
        .getByRole("link", { name: "Account for the intervention" })
        .getAttribute("aria-current")
    ).toBe("location");
    fireEvent.click(
      within(drawer).getByRole("link", { name: "Name the decision" })
    );
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.scroll(window);
    await waitFor(() => {
      const meter = container.querySelector("progress");
      expect(meter?.value).toBeGreaterThan(0);
      expect(meter?.value).toBeLessThan(1);
    });

    reachedEnd = true;
    fireEvent.scroll(window);
    await waitFor(() =>
      expect(
        within(nav)
          .getByRole("link", { name: "Continue reading" })
          .getAttribute("aria-current")
      ).toBe("location")
    );
  } finally {
    cleanup();
    globalThis.IntersectionObserver = originalObserver;
    sectionSpy.mockRestore();
  }
});
