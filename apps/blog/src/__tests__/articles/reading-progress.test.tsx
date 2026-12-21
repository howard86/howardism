import { afterEach, describe, expect, it, mock } from "bun:test";
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
} from "@testing-library/react";
import { renderToString } from "react-dom/server";

import type { ArticleHeading } from "@/app/(blog)/articles/service";
import {
  ReadingProgress,
  useReadingProgress,
} from "@/components/howardism/reading-progress";
import { useArticleReadingState } from "@/hooks/use-article-reading-state";
import useHasScrolled from "@/hooks/use-has-scrolled";
import { useScrollDirection } from "@/hooks/use-scroll-direction";

const ARTICLE_HEIGHT = 3000;
const VIEWPORT_HEIGHT = 1000;

afterEach(() => {
  cleanup();
  document.body.innerHTML = "";
  setScrollY(0);
});

/** Stands in for the article body; happy-dom reports 0 for every box metric. */
function articleInDom(headingIds: string[], gap = 0): void {
  const article = document.createElement("article");
  Object.defineProperty(article, "offsetHeight", { value: ARTICLE_HEIGHT });
  // The article starts at document top, so its rect rises as the page scrolls.
  article.getBoundingClientRect = () => ({ top: -window.scrollY }) as DOMRect;
  for (const [index, id] of headingIds.entries()) {
    const heading = document.createElement("h2");
    heading.id = id;
    heading.getBoundingClientRect = () =>
      ({ top: (index + 1) * gap - window.scrollY }) as DOMRect;
    article.appendChild(heading);
  }
  document.body.appendChild(article);
}

async function settleMeasure(): Promise<void> {
  await act(async () => {
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => resolve())
    );
  });
}

function setScrollY(y: number): void {
  Object.defineProperty(window, "scrollY", { configurable: true, value: y });
}

function scrollTo(y: number): void {
  setScrollY(y);
  act(() => {
    fireEvent.scroll(window);
  });
}

function ScrollChrome({ headings }: { headings: ArticleHeading[] }) {
  const scrolled = useHasScrolled({ offsetPx: 80 });
  const direction = useScrollDirection(true, false);
  const { activeSection, progress } = useArticleReadingState(headings);
  return (
    <>
      <output data-testid="chrome">
        {`${scrolled}:${direction}:${activeSection}:${progress}`}
      </output>
      <ReadingProgress headings={headings} />
    </>
  );
}

describe("ReadingProgress", () => {
  it("hydrates server defaults and picks up the restored position without a scroll event", async () => {
    window.innerHeight = VIEWPORT_HEIGHT;
    articleInDom(["one"], 500);
    setScrollY(500);
    const headings: ArticleHeading[] = [{ depth: 2, id: "one", text: "One" }];
    const element = <ScrollChrome headings={headings} />;
    const container = document.createElement("div");
    document.body.append(container);
    container.innerHTML = renderToString(element);
    const onRecoverableError = mock();

    expect(screen.getByTestId("chrome").textContent).toBe("false:null:null:0");
    const bar = screen.getByRole("progressbar", { name: "Reading progress" });
    expect(bar.getAttribute("aria-valuenow")).toBe("0");

    render(element, { container, hydrate: true, onRecoverableError });
    await settleMeasure();

    expect(screen.getByTestId("chrome").textContent).toBe("true:null:One:25");
    expect(bar.getAttribute("aria-valuenow")).toBe("25");
    expect(onRecoverableError).not.toHaveBeenCalled();
  });

  it("tracks scroll when the article has no H2 headings", async () => {
    // Regression: an early return for the empty-headings case skipped listener
    // registration entirely, freezing the bar at 0% on every such article.
    window.innerHeight = VIEWPORT_HEIGHT;
    articleInDom([]);

    render(<ReadingProgress headings={[]} />);
    await settleMeasure();
    const bar = screen.getByRole("progressbar", { name: "Reading progress" });
    expect(bar.getAttribute("aria-valuenow")).toBe("0");
    expect(bar.style.getPropertyValue("--progress-value")).toBe("0%");

    scrollTo(1000);

    expect(bar.getAttribute("aria-valuenow")).toBe("50");
    expect(bar.style.getPropertyValue("--progress-value")).toBe("50%");
  });

  it("renders a tick per H2 heading at its real offset", async () => {
    window.innerHeight = VIEWPORT_HEIGHT;
    articleInDom(["one", "two"], 500);
    const headings: ArticleHeading[] = [
      { depth: 2, id: "one", text: "One" },
      { depth: 3, id: "skipped", text: "Skipped" },
      { depth: 2, id: "two", text: "Two" },
    ];

    const { result } = renderHook(() => useReadingProgress(headings));
    await settleMeasure();

    // h3s are not ticked; offsets are heading top over scrollable height (3000 - 1000).
    expect(result.current.ticks.map(({ offset }) => offset)).toEqual([
      500 / 2000,
      1000 / 2000,
    ]);
  });

  it("reads restored offsets and keeps unchanged snapshots and ticks stable", async () => {
    window.innerHeight = VIEWPORT_HEIGHT;
    articleInDom(["one", "two"], 500);
    setScrollY(500);
    const headings: ArticleHeading[] = [
      { depth: 2, id: "one", text: "One" },
      { depth: 2, id: "two", text: "Two" },
    ];
    const progress = renderHook(() => useReadingProgress(headings));
    const reading = renderHook(() => useArticleReadingState(headings));
    await settleMeasure();

    const initialProgress = progress.result.current;
    const initialReading = reading.result.current;
    expect(initialProgress.progress).toBe(0.25);
    expect(initialReading).toEqual({ activeSection: "One", progress: 25 });
    expect(initialProgress.ticks.map(({ isPast }) => isPast)).toEqual([
      true,
      false,
    ]);

    scrollTo(501);
    expect(progress.result.current.progress).toBe(501 / 2000);
    expect(progress.result.current.ticks).toBe(initialProgress.ticks);
    expect(reading.result.current).toBe(initialReading);

    const nextProgress = progress.result.current;
    act(() => fireEvent.resize(window));
    expect(progress.result.current).toBe(nextProgress);

    window.innerHeight = 1500;
    act(() => fireEvent.resize(window));
    expect(progress.result.current.ticks).not.toBe(initialProgress.ticks);
    expect(progress.result.current.ticks[0]?.offset).toBe(500 / 1500);
  });
});
