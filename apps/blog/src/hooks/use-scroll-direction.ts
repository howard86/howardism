"use client";

import { useLayoutEffect, useMemo, useRef, useSyncExternalStore } from "react";

import { subscribeToArticleScroll } from "@/hooks/use-article-scroll";

export const SCROLL_DIRECTION_THRESHOLD_PX = 8;
export const SCROLL_DIRECTION_TOP_GUARD_PX = 80;

export type ScrollDirection = "up" | "down" | null;

export interface ScrollDirectionState {
  anchorY: number;
  direction: ScrollDirection;
  lastY: number;
}

export function advanceScrollDirection(
  state: ScrollDirectionState,
  scrollY: number,
  threshold = SCROLL_DIRECTION_THRESHOLD_PX,
  topGuard = SCROLL_DIRECTION_TOP_GUARD_PX
): ScrollDirectionState {
  if (scrollY < 0) {
    return { ...state, lastY: 0, anchorY: 0, direction: null };
  }
  if (scrollY < topGuard) {
    return { direction: null, lastY: scrollY, anchorY: scrollY };
  }
  const delta = scrollY - state.anchorY;
  if (Math.abs(delta) < threshold) {
    return { ...state, lastY: scrollY };
  }
  const direction = delta > 0 ? "down" : "up";
  return { direction, lastY: scrollY, anchorY: scrollY };
}

const BAR_OVERLAY_SELECTOR =
  '[data-slot="dialog-content"][data-open], [data-slot="drawer-content"][data-open], [data-slot="popover-content"][data-open], [data-slot="hover-card-content"][data-open], search[aria-label="Find in article"]';

function opensBarOverlay(record: MutationRecord): boolean {
  if (record.type === "attributes") {
    return (
      record.target instanceof Element &&
      record.target.isConnected &&
      record.target.matches(BAR_OVERLAY_SELECTOR)
    );
  }
  return Array.from(record.addedNodes).some(
    (node) =>
      node instanceof Element &&
      node.isConnected &&
      (node.matches(BAR_OVERLAY_SELECTOR) ||
        node.querySelector(BAR_OVERLAY_SELECTOR) !== null)
  );
}

function atScrollPosition(scrollY: number): ScrollDirectionState {
  const anchorY = Math.max(0, scrollY);
  return { anchorY, direction: null, lastY: anchorY };
}

function createDirectionStore(
  active: boolean,
  pausedRef: { current: boolean },
  settlingRef: { current: boolean },
  resetRef: { current: (() => void) | null }
) {
  let direction: ScrollDirection = null;
  return {
    getServerSnapshot: () => null,
    getSnapshot: () => direction,
    subscribe(notify: () => void) {
      if (!active) {
        return () => undefined;
      }

      let state = atScrollPosition(window.scrollY);
      const update = (next: ScrollDirectionState) => {
        state = next;
        if (next.direction !== direction) {
          ({ direction } = next);
          notify();
        }
      };
      update(state);
      const resetNow = () => {
        update(atScrollPosition(window.scrollY));
      };
      resetRef.current = resetNow;

      const unsubscribe = subscribeToArticleScroll([], (frame) => {
        if (!frame) {
          update(atScrollPosition(window.scrollY));
          return;
        }
        if (pausedRef.current || settlingRef.current) {
          update(atScrollPosition(frame.scrollY));
          return;
        }
        const next = advanceScrollDirection(state, frame.scrollY);
        if (
          next.direction !== null &&
          next.direction !== state.direction &&
          document.querySelector(BAR_OVERLAY_SELECTOR)
        ) {
          update(atScrollPosition(frame.scrollY));
          return;
        }
        update(next);
      });
      const observer = new MutationObserver((records) => {
        if (records.some(opensBarOverlay)) {
          update(atScrollPosition(window.scrollY));
        }
      });
      observer.observe(document.body, {
        attributeFilter: ["data-open"],
        childList: true,
        subtree: true,
      });
      return () => {
        resetRef.current = null;
        observer.disconnect();
        unsubscribe();
      };
    },
  };
}

export function useScrollDirection(
  enabled: boolean,
  paused: boolean
): ScrollDirection {
  const pausedRef = useRef(paused);
  const settlingRef = useRef(false);
  const resetRef = useRef<(() => void) | null>(null);
  const store = useMemo(
    () => createDirectionStore(enabled, pausedRef, settlingRef, resetRef),
    [enabled]
  );
  const direction = useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
    store.getServerSnapshot
  );

  // Leaving focus mode restores the full bar in the next layout frame (and
  // the reflow handler may scroll the passage to keep it in place in that
  // same frame). Hold direction updates as neutral until that frame has
  // completed, then take a fresh anchor so the first real scroll still works.
  useLayoutEffect(() => {
    const resumedFromPause = pausedRef.current && !paused;
    pausedRef.current = paused;
    if (!enabled) {
      settlingRef.current = false;
      return;
    }
    if (paused) {
      settlingRef.current = false;
      resetRef.current?.();
      return;
    }
    if (resumedFromPause) {
      settlingRef.current = true;
      const frame = requestAnimationFrame(() => {
        resetRef.current?.();
        settlingRef.current = false;
      });
      return () => {
        cancelAnimationFrame(frame);
        settlingRef.current = false;
      };
    }
  }, [enabled, paused]);

  return direction;
}
