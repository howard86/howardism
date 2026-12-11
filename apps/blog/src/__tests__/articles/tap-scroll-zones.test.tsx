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
  let scroll: ReturnType<typeof installScrollSpy>;
  let restoreMedia: () => void;
  let originalHeight: number;

  function installScrollSpy() {
    return spyOn(window, "scrollBy").mockImplementation(() => undefined);
  }

  beforeEach(() => {
    coarse = true;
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
