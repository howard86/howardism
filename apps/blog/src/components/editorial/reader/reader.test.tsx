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
import { editorialDataset } from "@/lib/editorial/dataset";
import { JournalShell } from "../shell";
import { EssayReader } from "./index";
import { GraphDisclosure } from "./navigation";

const signalSlug = "when-a-signal-earns-trust";
const dashboardSlug = "what-a-dashboard-cannot-govern";
const firstSourceName = /^Source 1 · /u;

function renderEssay(slug = signalSlug) {
  return render(
    <JournalShell>
      <EssayReader
        actions={<button type="button">Save essay</button>}
        slug={slug}
        tools={<button type="button">Essay tools</button>}
      />
    </JournalShell>
  );
}

afterEach(() => {
  cleanup();
  localStorage.clear();
  window.history.replaceState(null, "", window.location.pathname);
});

test("renders bilingual titles, metadata and stable essay anchors with the header and tool slots", () => {
  const { container } = renderEssay();
  const essay = editorialDataset.essays.find(({ id }) => id === signalSlug);
  if (!essay) {
    throw new Error("Expected the signal essay in the live dataset");
  }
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
    const essay = editorialDataset.essays.find((entry) => entry.id === slug);
    if (!essay) {
      throw new Error(`Expected the ${slug} essay`);
    }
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

test("opens source previews by hover and tap, supports Escape and exposes bibliography jumps", () => {
  renderEssay();
  const citation = screen.getByRole("button", { name: firstSourceName });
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
  fireEvent.click(citation);
  const jump = screen.getByRole("link", { name: "Jump to bibliography" });
  jump.focus();
  fireEvent.keyDown(jump, { key: "Escape" });
  expect(document.activeElement).toBe(citation);
  expect(citation.getAttribute("aria-expanded")).toBe("false");
  expect(document.getElementById("source-simon-1955")).not.toBeNull();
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
    const media = Object.assign(new EventTarget(), {
      addListener: mock(),
      matches: false,
      media: "(min-width: 69rem)",
      onchange: null,
      removeListener: mock(),
    });
    const matchMedia = spyOn(window, "matchMedia").mockReturnValue(
      media as unknown as MediaQueryList
    );
    try {
      const { container } = renderEssay();
      fireEvent.click(screen.getByRole("button", { name: label }));
      const drawer = screen.getByRole("dialog", { name: label });

      media.matches = true;
      act(() => {
        media.dispatchEvent(
          Object.assign(new Event("change"), { matches: true })
        );
      });

      expect(drawer.hasAttribute("open")).toBe(false);
      await waitFor(() =>
        expect(document.activeElement).toBe(container.querySelector(target))
      );
    } finally {
      cleanup();
      matchMedia.mockRestore();
    }
  }
);

test("a failed graph import leaves the surrounding content usable", async () => {
  const loadGraph = mock(() => Promise.reject(new Error("Chunk unavailable")));
  render(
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
  expect(screen.getByRole("status").textContent).toBe("Loading graph…");
  await screen.findByText("The local graph is unavailable.");
  expect(screen.getByRole("heading", { name: "Essay content" })).toBeTruthy();
  fireEvent.click(trigger);
  expect(trigger.getAttribute("aria-expanded")).toBe("false");
});

test("loads the graph on demand and filters directed relationships with node previews", async () => {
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
