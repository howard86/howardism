import { afterEach, beforeEach, describe, expect, it, spyOn } from "bun:test";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

import { BlogShell } from "@/app/(blog)/(layout)/blog-shell";
import { TapScrollZones } from "@/app/(blog)/articles/[slug]/tap-scroll-zones";
import { ArticleNavProvider } from "@/components/article-nav-context";
import { TweaksProvider, useTweaks } from "@/components/tweaks/tweaks-provider";
import { TWEAKS_STORAGE_KEY } from "@/components/tweaks/types";

const EDGE_Y = 50;

function pointer(
  target: Element,
  type: string,
  options: PointerEventInit = {}
) {
  fireEvent(
    target,
    new PointerEvent(type, {
      bubbles: true,
      clientY: EDGE_Y,
      isPrimary: true,
      pointerId: 1,
      pointerType: "touch",
      ...options,
    })
  );
}

function tap(target: Element, options?: PointerEventInit) {
  pointer(target, "pointerdown", options);
  pointer(target, "pointerup", options);
}

function Article() {
  const { setTapToScroll } = useTweaks();
  return (
    <article>
      <TapScrollZones />
      <p data-testid="body">Article text</p>
      <a href="#heading">Article link</a>
      <div data-testid="focus-target" tabIndex={-1}>
        Programmatically focusable content
      </div>
      <button onClick={() => setTapToScroll(false)} type="button">
        Turn taps off
      </button>
      <button onClick={() => setTapToScroll(true)} type="button">
        Turn taps on
      </button>
    </article>
  );
}

function articlePage(slug = "first") {
  return (
    <TweaksProvider>
      <ArticleNavProvider nav={{ headings: [], slug }}>
        <Article />
      </ArticleNavProvider>
    </TweaksProvider>
  );
}

describe("TapScrollZones pointer handling", () => {
  let coarse = true;
  let reducedMotion = false;
  let scroll: ReturnType<typeof installScrollSpy>;
  let restoreMedia: () => void;
  let originalHeight: number;

  function installScrollSpy() {
    return spyOn(window, "scrollBy").mockImplementation(() => undefined);
  }

  beforeEach(() => {
    coarse = true;
    reducedMotion = false;
    originalHeight = window.innerHeight;
    window.innerHeight = 1000;
    localStorage.setItem(
      TWEAKS_STORAGE_KEY,
      JSON.stringify({ tapToScroll: true })
    );
    scroll = installScrollSpy();
    const matchMedia = window.matchMedia.bind(window);
    const media = spyOn(window, "matchMedia").mockImplementation((query) => {
      const result = matchMedia(query);
      if (query === "(pointer: coarse)") {
        Object.defineProperty(result, "matches", { get: () => coarse });
      }
      if (query === "(prefers-reduced-motion: reduce)") {
        Object.defineProperty(result, "matches", {
          get: () => reducedMotion,
        });
      }
      return result;
    });
    restoreMedia = () => media.mockRestore();
  });

  afterEach(() => {
    cleanup();
    window.getSelection()?.removeAllRanges();
    window.innerHeight = originalHeight;
    localStorage.removeItem(TWEAKS_STORAGE_KEY);
    scroll.mockRestore();
    restoreMedia();
  });

  it("scrolls only for coarse primary touch taps in the edge bands", () => {
    render(
      <TweaksProvider>
        <BlogShell articleNav={{ headings: [], slug: "first" }}>
          <Article />
        </BlogShell>
      </TweaksProvider>
    );
    const body = screen.getByTestId("body");
    coarse = false;
    tap(body);
    coarse = true;
    tap(body, { pointerType: "mouse" });
    tap(body, { isPrimary: false });
    tap(body, { clientY: 500 });
    tap(screen.getByRole("link", { name: "Article link" }));
    tap(screen.getByTestId("focus-target"));
    expect(scroll).not.toHaveBeenCalled();

    tap(body);
    tap(body, { clientY: 950 });
    expect(scroll).toHaveBeenCalledTimes(2);
    expect(scroll).toHaveBeenNthCalledWith(1, {
      top: -900,
      behavior: "smooth",
    });
    expect(scroll).toHaveBeenNthCalledWith(2, { top: 900, behavior: "smooth" });
  });

  it("ignores unmatched pointers, cancelled gestures, drags and selections", () => {
    render(articlePage());
    const body = screen.getByTestId("body");
    pointer(body, "pointerup");
    pointer(body, "pointerdown");
    pointer(body, "pointerup", { pointerId: 2 });
    pointer(body, "pointercancel");
    pointer(body, "pointerup");
    pointer(body, "pointerdown");
    pointer(body, "pointermove", { clientY: EDGE_Y + 20 });
    pointer(body, "pointerup");
    pointer(body, "pointerdown");
    pointer(body, "pointerdown", { isPrimary: false, pointerId: 2 });
    pointer(body, "pointerup");
    expect(scroll).not.toHaveBeenCalled();

    const range = document.createRange();
    range.selectNodeContents(body);
    window.getSelection()?.addRange(range);
    tap(body);
    expect(scroll).not.toHaveBeenCalled();

    window.getSelection()?.removeAllRanges();
    tap(body);
    expect(scroll).toHaveBeenCalledTimes(1);
  });

  it("drops the gesture on disable and releases document listeners on unmount", () => {
    const { unmount } = render(articlePage());
    const body = screen.getByTestId("body");
    pointer(body, "pointerdown");
    fireEvent.click(screen.getByRole("button", { name: "Turn taps off" }));
    tap(body);
    fireEvent.click(screen.getByRole("button", { name: "Turn taps on" }));
    pointer(body, "pointerup");
    expect(scroll).not.toHaveBeenCalled();

    tap(body);
    expect(scroll).toHaveBeenCalledTimes(1);
    unmount();
    tap(document.body);
    expect(scroll).toHaveBeenCalledTimes(1);
  });

  it("scrolls within the readable area below sticky chrome in landscape", () => {
    window.innerHeight = 320;
    render(
      <TweaksProvider>
        <BlogShell articleNav={{ headings: [], slug: "first" }}>
          <Article />
        </BlogShell>
      </TweaksProvider>
    );
    const header = screen.getByRole("banner");
    let headerTop = 0;
    const headerHeight = 92;
    header.getBoundingClientRect = () =>
      ({
        bottom: headerTop + headerHeight,
        height: headerHeight,
        top: headerTop,
      }) as DOMRect;
    const body = screen.getByTestId("body");
    const readableScroll = (320 - 92) * 0.9;

    // Both rows show: y=106 is inside the top band below the 92px header.
    tap(body, { clientY: 106 });
    expect(scroll).toHaveBeenLastCalledWith({
      top: -readableScroll,
      behavior: "smooth",
    });

    // With only the running head visible, an upward tap still reserves the
    // full header that the reveal will show.
    headerTop = -48;
    tap(body, { clientY: 90 });
    expect(scroll).toHaveBeenLastCalledWith({
      top: -readableScroll,
      behavior: "smooth",
    });

    // The middle of the readable area is not an edge band.
    const calls = scroll.mock.calls.length;
    tap(body, { clientY: 200 });
    expect(scroll.mock.calls.length).toBe(calls);

    // Bottom band relative to the readable area scrolls down the same amount.
    headerTop = 0;
    tap(body, { clientY: 280 });
    expect(scroll).toHaveBeenLastCalledWith({
      top: readableScroll,
      behavior: "smooth",
    });
  });

  it("uses instant scrolling when reduced motion is preferred", () => {
    render(articlePage());
    const body = screen.getByTestId("body");
    reducedMotion = true;
    tap(body);
    expect(scroll).toHaveBeenLastCalledWith({
      top: -900,
      behavior: "instant",
    });

    reducedMotion = false;
    tap(body);
    expect(scroll).toHaveBeenLastCalledWith({
      top: -900,
      behavior: "smooth",
    });
  });

  it("ignores header areas and overlays", () => {
    const overlays = [
      { attr: "data-reader-overlay", tag: "div" },
      { attr: "data-slot", tag: "div", value: "dialog-backdrop" },
      { attr: "data-slot", tag: "div", value: "dialog-content" },
      { attr: "data-slot", tag: "div", value: "drawer-backdrop" },
      { attr: "data-slot", tag: "div", value: "drawer-content" },
      { attr: "data-slot", tag: "div", value: "popover-content" },
      { attr: "aria-label", tag: "search", value: "Find in article" },
    ] as const;
    render(
      <TweaksProvider>
        <BlogShell articleNav={{ headings: [], slug: "first" }}>
          <Article />
        </BlogShell>
      </TweaksProvider>
    );
    const header = screen.getByRole("banner");
    tap(header);
    expect(scroll).not.toHaveBeenCalled();

    const cleanupNodes: Element[] = [];
    try {
      for (const overlay of overlays) {
        const outer = document.createElement(overlay.tag);
        outer.setAttribute(
          overlay.attr,
          "value" in overlay ? overlay.value : ""
        );
        const inner = document.createElement("span");
        outer.appendChild(inner);
        document.body.appendChild(outer);
        cleanupNodes.push(outer);
        tap(inner);
      }
      expect(scroll).not.toHaveBeenCalled();
    } finally {
      for (const node of cleanupNodes) {
        node.remove();
      }
    }

    tap(screen.getByTestId("body"));
    expect(scroll).toHaveBeenCalledTimes(1);
  });

  it("ignores a gesture that starts with a text selection even if it collapses before release", () => {
    render(articlePage());
    const body = screen.getByTestId("body");
    const range = document.createRange();
    range.selectNodeContents(body);
    window.getSelection()?.addRange(range);
    pointer(body, "pointerdown");
    window.getSelection()?.removeAllRanges();
    pointer(body, "pointerup");
    expect(scroll).not.toHaveBeenCalled();

    tap(body);
    expect(scroll).toHaveBeenCalledTimes(1);
  });

  it("discards a gesture that started on a different article slug", () => {
    const { rerender } = render(articlePage());
    const body = screen.getByTestId("body");
    pointer(body, "pointerdown");
    rerender(articlePage("second"));
    pointer(body, "pointerup");
    expect(scroll).not.toHaveBeenCalled();

    tap(body);
    expect(scroll).toHaveBeenCalledTimes(1);
  });
});
