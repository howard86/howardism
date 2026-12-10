import { describe, expect, it, spyOn } from "bun:test";
import { act, fireEvent, renderHook, waitFor } from "@testing-library/react";
import type { ScrollDirectionState } from "@/hooks/use-scroll-direction";
import {
  advanceScrollDirection,
  useScrollDirection,
} from "@/hooks/use-scroll-direction";

const initial: ScrollDirectionState = { direction: null, lastY: 0, anchorY: 0 };

describe("advanceScrollDirection", () => {
  it("ignores jitter until movement reaches the threshold", () => {
    const first = { ...initial, anchorY: 100, lastY: 100 };
    const jitter = advanceScrollDirection(first, 106);
    expect(jitter.direction).toBe(null);
    expect(advanceScrollDirection(jitter, 108).direction).toBe("down");
  });

  it("resets direction near the top and on iOS rubber-band positions", () => {
    const down = advanceScrollDirection(initial, 100);
    expect(advanceScrollDirection(down, 70).direction).toBe(null);
    expect(advanceScrollDirection(down, -12)).toEqual({
      anchorY: 0,
      direction: null,
      lastY: 0,
    });
  });

  it("restores the full bar after an upward threshold crossing", () => {
    const down = advanceScrollDirection(initial, 100);
    expect(advanceScrollDirection(down, 91).direction).toBe("up");
  });
});

it("shows the site bar while a drawer is open and resumes hiding after close", async () => {
  const originalScrollY = window.scrollY;
  const article = document.createElement("article");
  const drawer = document.createElement("div");
  drawer.dataset.slot = "drawer-content";
  drawer.dataset.open = "";
  document.body.append(article);
  const { result, unmount } = renderHook(() => useScrollDirection(true, false));
  try {
    Object.defineProperty(window, "scrollY", {
      configurable: true,
      value: 100,
    });
    fireEvent.scroll(window);
    await waitFor(() => expect(result.current).toBe("down"));

    document.body.append(drawer);
    await waitFor(() => expect(result.current).toBeNull());

    drawer.remove();
    Object.defineProperty(window, "scrollY", {
      configurable: true,
      value: 200,
    });
    fireEvent.scroll(window);
    await waitFor(() => expect(result.current).toBe("down"));
  } finally {
    unmount();
    article.remove();
    drawer.remove();
    Object.defineProperty(window, "scrollY", {
      configurable: true,
      value: originalScrollY,
    });
  }
});

it("uses the restored position as its anchor on mount and after a pause", async () => {
  const originalScrollY = window.scrollY;
  const article = document.createElement("article");
  const overlay = document.createElement("div");
  overlay.dataset.slot = "dialog-content";
  article.append(overlay);
  document.body.append(article);
  const setScrollY = (value: number) => {
    Object.defineProperty(window, "scrollY", { configurable: true, value });
  };
  const settle = () =>
    act(async () => {
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => resolve())
      );
    });

  setScrollY(400);
  const disconnect = spyOn(MutationObserver.prototype, "disconnect");
  const { result, rerender, unmount } = renderHook(
    ({ paused }) => useScrollDirection(true, paused),
    { initialProps: { paused: false } }
  );
  try {
    await settle();
    expect(result.current).toBeNull();

    setScrollY(500);
    fireEvent.scroll(window);
    expect(result.current).toBe("down");

    overlay.dataset.open = "";
    await settle();
    expect(result.current).toBeNull();

    setScrollY(400);
    fireEvent.resize(window);
    expect(result.current).toBeNull();

    delete overlay.dataset.open;
    setScrollY(500);
    fireEvent.resize(window);
    expect(result.current).toBe("down");

    rerender({ paused: true });
    expect(result.current).toBeNull();
    expect(disconnect).toHaveBeenCalledTimes(1);
    setScrollY(900);
    rerender({ paused: false });
    await settle();
    expect(result.current).toBeNull();

    setScrollY(890);
    fireEvent.scroll(window);
    expect(result.current).toBe("up");
    unmount();
    expect(disconnect).toHaveBeenCalledTimes(2);
  } finally {
    unmount();
    disconnect.mockRestore();
    article.remove();
    setScrollY(originalScrollY);
  }
});
