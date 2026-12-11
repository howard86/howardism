"use client";

import { useMemo, useSyncExternalStore } from "react";

export interface UseScrollSpyParams {
  defaultSectionId?: string | null;
  enabled?: boolean;
  fallbackOffsetPx?: number;
  sectionIds: string[];
}

const DEFAULT_FALLBACK_OFFSET_PX = 96;

const subscribeWhenDisabled = () => () => undefined;

/**
 * Tracks which section is "in view" via IntersectionObserver. When multiple
 * sections are intersecting the rootMargin band, the topmost wins. When none
 * are, falls back to the last section whose top is above `fallbackOffsetPx` —
 * this keeps the highlight on the section the reader is currently inside,
 * rather than snapping back to the first when scrolling past a long block.
 *
 * The observer's top margin is tied to `fallbackOffsetPx` (default 96px) so
 * the intersection band and the fallback anchor share a single threshold —
 * otherwise a viewport-relative top margin and a fixed-pixel fallback drift
 * apart and open a dead zone where neither strategy fires. The bottom margin
 * (-65%) highlights what's near the top of the viewport, not what's about to
 * leave from the bottom.
 */
export default function useScrollSpy({
  defaultSectionId = null,
  fallbackOffsetPx = DEFAULT_FALLBACK_OFFSET_PX,
  enabled = true,
  sectionIds,
}: UseScrollSpyParams): string | null {
  const store = useMemo(
    () => createScrollSpyStore(sectionIds, defaultSectionId, fallbackOffsetPx),
    [sectionIds, defaultSectionId, fallbackOffsetPx]
  );

  return useSyncExternalStore(
    enabled ? store.subscribe : subscribeWhenDisabled,
    store.getSnapshot,
    store.getServerSnapshot
  );
}

function createScrollSpyStore(
  sectionIds: string[],
  defaultSectionId: string | null,
  fallbackOffsetPx: number
) {
  let activeSectionId = defaultSectionId;

  return {
    getServerSnapshot: () => defaultSectionId,
    getSnapshot: () => activeSectionId,
    subscribe(notify: () => void) {
      const update = (id: string | null) => {
        if (id !== activeSectionId) {
          activeSectionId = id;
          notify();
        }
      };
      const elements = collectElements(sectionIds);
      if (elements.length === 0) {
        update(sectionIds.length === 0 ? null : defaultSectionId);
        return () => undefined;
      }

      const byId = new Map(elements.map((el) => [el.id, el]));
      const visible = new Set<string>();
      const recompute = (rects?: Map<Element, DOMRectReadOnly>) => {
        update(
          findTopMostVisibleId(visible, byId) ??
            findLastAboveAnchorId(elements, fallbackOffsetPx, rects) ??
            elements[0].id
        );
      };

      let subscribed = true;
      const observer = new IntersectionObserver(
        (entries) => {
          if (!subscribed) {
            return;
          }
          // Reuse the observer's measurements in the fallback scan.
          const rects = new Map<Element, DOMRectReadOnly>();
          for (const entry of entries) {
            rects.set(entry.target, entry.boundingClientRect);
            const { id } = entry.target;
            if (entry.isIntersecting) {
              visible.add(id);
            } else {
              visible.delete(id);
            }
          }
          recompute(rects);
        },
        { rootMargin: `-${fallbackOffsetPx}px 0px -65% 0px`, threshold: 0 }
      );

      for (const el of elements) {
        observer.observe(el);
      }

      recompute();
      return () => {
        subscribed = false;
        observer.disconnect();
      };
    },
  };
}

function collectElements(ids: string[]): HTMLElement[] {
  const elements: HTMLElement[] = [];
  for (const id of ids) {
    const el = document.getElementById(id);
    if (el) {
      elements.push(el);
    }
  }
  return elements;
}

function findTopMostVisibleId(
  visibleIds: Iterable<string>,
  byId: ReadonlyMap<string, HTMLElement>
): string | null {
  let topMost: { id: string; top: number } | null = null;
  for (const id of visibleIds) {
    const el = byId.get(id);
    if (!el) {
      continue;
    }
    const { top } = el.getBoundingClientRect();
    if (!topMost || top < topMost.top) {
      topMost = { id, top };
    }
  }
  return topMost?.id ?? null;
}

function findLastAboveAnchorId(
  elements: HTMLElement[],
  offsetPx: number,
  rects?: Map<Element, DOMRectReadOnly>
): string | null {
  let fallback: string | null = null;
  for (const el of elements) {
    // Headings are in document order, so their tops ascend: the first one at
    // or below the anchor ends the scan, and everything after it is measured
    // only to be discarded.
    const { top } = rects?.get(el) ?? el.getBoundingClientRect();
    if (top >= offsetPx) {
      break;
    }
    fallback = el.id;
  }
  return fallback;
}
