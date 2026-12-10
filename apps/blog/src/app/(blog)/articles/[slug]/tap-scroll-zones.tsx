"use client";

import { useArticleNav } from "@/components/article-nav-context";
import { useTweaks } from "@/components/tweaks/tweaks-provider";

const EDGE_BAND = 0.22; // top/bottom 22% of the viewport are tap zones
const SCROLL_FRACTION = 0.9; // scroll ~90% of a screen, keeping ~10% overlap
const MOVE_THRESHOLD_PX = 10; // beyond this a pointer is a drag/selection, not a tap
const INTERACTIVE_SELECTOR =
  'a, button, summary, label, input, textarea, select, [role], [contenteditable]:not([contenteditable="false"]), [tabindex]:not(main#main-content[tabindex="-1"]), audio[controls], video[controls]';

export type TapAction = "up" | "down" | "none";

/**
 * Pure hit-test for a tap: which scroll action (if any) an "empty" tap in the
 * edge bands maps to. Returns "none" for drags, taps on interactive elements,
 * or taps in the central reading zone — so links and text selection always win.
 */
export function resolveTapAction({
  clientY,
  viewportHeight,
  isInteractive,
  moved,
}: {
  clientY: number;
  viewportHeight: number;
  isInteractive: boolean;
  moved: boolean;
}): TapAction {
  if (moved || isInteractive || viewportHeight <= 0) {
    return "none";
  }
  if (clientY < viewportHeight * EDGE_BAND) {
    return "up";
  }
  if (clientY > viewportHeight * (1 - EDGE_BAND)) {
    return "down";
  }
  return "none";
}

function isInteractiveTarget(target: EventTarget | null): boolean {
  return (
    target instanceof Element && target.closest(INTERACTIVE_SELECTOR) !== null
  );
}

function attachTapZones(node: HTMLSpanElement | null) {
  if (!node) {
    return;
  }
  const doc = node.ownerDocument;
  const view = doc.defaultView;
  if (!view) {
    return;
  }
  const coarse = view.matchMedia("(pointer: coarse)");
  let start: { pointerId: number; x: number; y: number } | null = null;

  const onPointerDown = (event: PointerEvent) => {
    start = null;
    if (
      !(coarse.matches && event.isPrimary) ||
      event.pointerType !== "touch" ||
      event.button !== 0 ||
      isInteractiveTarget(event.target)
    ) {
      return;
    }
    start = { pointerId: event.pointerId, x: event.clientX, y: event.clientY };
  };

  const moved = (event: PointerEvent, origin: NonNullable<typeof start>) =>
    Math.abs(event.clientX - origin.x) > MOVE_THRESHOLD_PX ||
    Math.abs(event.clientY - origin.y) > MOVE_THRESHOLD_PX;

  const onPointerMove = (event: PointerEvent) => {
    if (start?.pointerId === event.pointerId && moved(event, start)) {
      start = null;
    }
  };
  const onPointerCancel = (event: PointerEvent) => {
    if (start?.pointerId === event.pointerId) {
      start = null;
    }
  };
  const onPointerUp = (event: PointerEvent) => {
    if (!start || start.pointerId !== event.pointerId) {
      return;
    }
    const origin = start;
    start = null;
    if (
      !(coarse.matches && event.isPrimary) ||
      doc.getSelection()?.isCollapsed === false
    ) {
      return;
    }
    const action = resolveTapAction({
      clientY: event.clientY,
      viewportHeight: view.innerHeight,
      isInteractive: isInteractiveTarget(event.target),
      moved: moved(event, origin),
    });
    if (action !== "none") {
      const delta = view.innerHeight * SCROLL_FRACTION;
      view.scrollBy({
        top: action === "up" ? -delta : delta,
        behavior: "smooth",
      });
    }
  };

  doc.addEventListener("pointerdown", onPointerDown, { passive: true });
  doc.addEventListener("pointermove", onPointerMove, { passive: true });
  doc.addEventListener("pointercancel", onPointerCancel, { passive: true });
  doc.addEventListener("pointerup", onPointerUp, { passive: true });
  return () => {
    doc.removeEventListener("pointerdown", onPointerDown);
    doc.removeEventListener("pointermove", onPointerMove);
    doc.removeEventListener("pointercancel", onPointerCancel);
    doc.removeEventListener("pointerup", onPointerUp);
  };
}

export function TapScrollZones() {
  const nav = useArticleNav();
  const { state } = useTweaks();
  return state.tapToScroll ? (
    <span hidden key={nav?.slug} ref={attachTapZones} />
  ) : null;
}
