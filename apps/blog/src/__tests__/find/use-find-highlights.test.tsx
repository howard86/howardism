import { afterEach, beforeEach, describe, expect, it, spyOn } from "bun:test";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { StrictMode, Suspense, useDeferredValue } from "react";
import { renderToString } from "react-dom/server";

import { useFindHighlights } from "@/components/find/use-find-highlights";

// Minimal CSS Custom Highlight API so the hook runs under happy-dom.
class FakeHighlight {
  ranges: unknown[];
  constructor(...ranges: unknown[]) {
    this.ranges = ranges;
  }
}

const highlights = new Map<string, FakeHighlight>();
const cssDescriptor = Object.getOwnPropertyDescriptor(globalThis, "CSS");
const highlightDescriptor = Object.getOwnPropertyDescriptor(
  globalThis,
  "Highlight"
);
const { checkVisibility, scrollIntoView } = Element.prototype;

// happy-dom has no layout and reports the content of a closed <details> as
// visible. Browsers do not render it, apart from the summary.
function rendersLikeABrowser(this: Element): boolean {
  const collapsed = this.closest("details:not([open])");
  return !collapsed || this.closest("summary")?.parentElement === collapsed;
}

beforeEach(() => {
  Object.defineProperty(globalThis, "Highlight", {
    configurable: true,
    value: FakeHighlight,
  });
  // happy-dom's `CSS` is a getter returning a fresh object per access, so mutating
  // it doesn't stick — replace it with a static stub carrying a highlights map.
  Object.defineProperty(globalThis, "CSS", {
    configurable: true,
    value: { highlights },
  });
  Element.prototype.scrollIntoView = () => undefined;
});

afterEach(() => {
  cleanup();
  highlights.clear();
  if (cssDescriptor) {
    Object.defineProperty(globalThis, "CSS", cssDescriptor);
  } else {
    Reflect.deleteProperty(globalThis, "CSS");
  }
  if (highlightDescriptor) {
    Object.defineProperty(globalThis, "Highlight", highlightDescriptor);
  } else {
    Reflect.deleteProperty(globalThis, "Highlight");
  }
  Element.prototype.scrollIntoView = scrollIntoView;
  Element.prototype.checkVisibility = checkVisibility;
});

function Harness({
  query,
  active,
  slug = "first",
  body,
  blockDeferredQuery,
}: {
  active: boolean;
  blockDeferredQuery?: (query: string) => void;
  body?: string;
  query: string;
  slug?: string;
}) {
  const { count, current, goNext, goPrev } = useFindHighlights(
    query,
    active,
    slug
  );
  const deferredQuery = useDeferredValue(query);
  blockDeferredQuery?.(deferredQuery);
  return (
    <div>
      <div data-article-body>
        {body ? (
          <p>{body}</p>
        ) : (
          <>
            <p>loop one</p>
            <p>loop two and loop three</p>
          </>
        )}
      </div>
      <span data-testid="status">
        {count === 0 ? "0" : `${current + 1}/${count}`}
      </span>
      <button onClick={goNext} type="button">
        next
      </button>
      <button onClick={goPrev} type="button">
        prev
      </button>
    </div>
  );
}

function SourcesHarness({ query }: { query: string }) {
  const { count, current, goNext } = useFindHighlights(query, true, "first");
  return (
    <div>
      <div data-article-body>
        <details>
          <summary>loop sources</summary>
          <ul>
            <li>loop in a source title</li>
          </ul>
        </details>
        <p>loop in the prose</p>
      </div>
      <span data-testid="status">
        {count === 0 ? "0" : `${current + 1}/${count}`}
      </span>
      <button onClick={goNext} type="button">
        next
      </button>
    </div>
  );
}

describe("useFindHighlights", () => {
  it("counts every occurrence in the article body", () => {
    render(<Harness active query="loop" />);
    // three "loop"s, first one active
    expect(screen.getByTestId("status").textContent).toBe("1/3");
  });

  it("advances and wraps with next/prev", () => {
    render(<Harness active query="loop" />);
    const status = screen.getByTestId("status");

    act(() => {
      fireEvent.click(screen.getByText("next"));
    });
    expect(status.textContent).toBe("2/3");

    act(() => {
      fireEvent.click(screen.getByText("prev"));
      fireEvent.click(screen.getByText("prev"));
    });
    // from index 1: prev → 0, prev → wraps to 2
    expect(status.textContent).toBe("3/3");
  });

  it("walks the article body once per open panel, not once per keystroke", () => {
    const original = document.createTreeWalker;
    let walks = 0;
    document.createTreeWalker = ((
      root: Node,
      whatToShow?: number,
      filter?: NodeFilter | null
    ) => {
      walks += 1;
      return original.call(document, root, whatToShow, filter);
    }) as typeof document.createTreeWalker;

    try {
      const { rerender } = render(<Harness active query="loop" />);
      rerender(<Harness active query="loop t" />);
      rerender(<Harness active query="loop tw" />);

      expect(screen.getByTestId("status").textContent).toBe("1/1");
      expect(walks).toBe(1);
    } finally {
      document.createTreeWalker = original;
    }
  });

  it("re-indexes when the panel survives a move to another article", () => {
    // The find bar lives in the site header, so an open panel outlives a
    // client-side navigation: the body it indexed is replaced under it.
    const { rerender } = render(<Harness active query="loop" />);
    expect(screen.getByTestId("status").textContent).toBe("1/3");

    rerender(
      <Harness active body="loop once here" query="loop" slug="second" />
    );
    expect(screen.getByTestId("status").textContent).toBe("1/1");
  });

  it("reports nothing when inactive or below the min length", () => {
    const { rerender } = render(<Harness active={false} query="loop" />);
    expect(screen.getByTestId("status").textContent).toBe("0");

    rerender(<Harness active query="x" />);
    expect(screen.getByTestId("status").textContent).toBe("0");
  });

  it("keeps navigation on committed matches until the deferred query commits", async () => {
    const gate = Promise.withResolvers<void>();
    let blocked = true;
    const blockDeferredQuery = (query: string) => {
      if (blocked && query === "two") {
        throw gate.promise;
      }
    };
    const article = (query: string) => (
      <Suspense fallback={<span>pending</span>}>
        <Harness active blockDeferredQuery={blockDeferredQuery} query={query} />
      </Suspense>
    );

    const { rerender } = render(article("loop"));
    const original = highlights.get("article-find");
    expect(screen.getByTestId("status").textContent).toBe("1/3");
    rerender(article("two"));
    expect(highlights.get("article-find")).toBe(original);
    fireEvent.click(screen.getByText("next"));
    expect(screen.getByTestId("status").textContent).toBe("2/3");

    await act(() => {
      blocked = false;
      gate.resolve();
      return gate.promise;
    });
    expect(highlights.get("article-find")).not.toBe(original);
    expect(screen.getByTestId("status").textContent).toBe("1/1");
  });

  it("keeps the newer owner's highlights when an older find bar navigates or unmounts", () => {
    const older = render(<Harness active query="loop" />);
    const newer = render(
      <StrictMode>
        <Harness active query="two" />
      </StrictMode>
    );
    const owner = highlights.get("article-find");
    const active = highlights.get("article-find-active");
    expect(owner?.ranges).toHaveLength(1);

    fireEvent.click(within(older.container).getByText("next"));
    expect(highlights.get("article-find-active")).toBe(active);
    older.unmount();
    expect(highlights.get("article-find")).toBe(owner);
    expect(highlights.get("article-find-active")).toBe(active);

    newer.unmount();
    expect(highlights.size).toBe(0);
    const remounted = render(<Harness active query="loop" />);
    expect(highlights.get("article-find")?.ranges).toHaveLength(3);
    remounted.rerender(<Harness active={false} query="loop" />);
    expect(highlights.size).toBe(0);
  });

  it("skips a collapsed disclosure until the reader opens it", () => {
    const scrolledTo: string[] = [];
    Element.prototype.checkVisibility = rendersLikeABrowser;
    Element.prototype.scrollIntoView = function recordTarget(this: Element) {
      scrolledTo.push(this.textContent ?? "");
    };
    render(<SourcesHarness query="loop" />);
    const status = screen.getByTestId("status");
    const sources = screen.getByRole("group") as HTMLDetailsElement;

    // The summary stays visible while collapsed; the source list does not.
    expect(status.textContent).toBe("1/2");
    expect(scrolledTo).toEqual(["loop sources"]);
    act(() => {
      fireEvent.click(screen.getByText("next"));
    });
    expect(scrolledTo).toEqual(["loop sources", "loop in the prose"]);

    act(() => {
      sources.open = true;
      sources.dispatchEvent(new Event("toggle"));
    });
    expect(status.textContent).toBe("1/3");

    act(() => {
      sources.open = false;
      sources.dispatchEvent(new Event("toggle"));
    });
    expect(status.textContent).toBe("1/2");
  });

  it("leaves the DOM and registry alone on the server", () => {
    const html = renderToString(<Harness active query="loop" />);
    expect(html).toContain('data-testid="status">0');
    expect(highlights.size).toBe(0);
  });

  it("counts results without moving the article behind the search dialog", () => {
    const scroll = spyOn(Element.prototype, "scrollIntoView");
    render(
      <div inert>
        <Harness active query="loop" />
      </div>
    );

    expect(screen.getByTestId("status").textContent).toBe("1/3");
    expect(scroll).not.toHaveBeenCalled();
  });

  it("moves directly to the selected result even during a previous scroll", () => {
    const scroll = spyOn(Element.prototype, "scrollIntoView");
    render(<Harness active query="loop" />);

    fireEvent.click(screen.getByText("next"));
    fireEvent.click(screen.getByText("prev"));

    const immediate = { behavior: "instant", block: "center" } as const;
    expect(scroll.mock.calls.slice(1)).toEqual([[immediate], [immediate]]);
  });

  it("scrolls instantly when reduced motion is requested", () => {
    const matchMedia = spyOn(window, "matchMedia").mockReturnValue({
      matches: true,
    } as MediaQueryList);
    const scrolls: unknown[] = [];
    Element.prototype.scrollIntoView = ((options?: unknown) => {
      scrolls.push(options);
    }) as typeof Element.prototype.scrollIntoView;

    try {
      render(<Harness active query="loop" />);
      expect(scrolls).toEqual([{ behavior: "auto", block: "center" }]);
    } finally {
      matchMedia.mockRestore();
      Element.prototype.scrollIntoView = scrollIntoView;
    }
  });
});
