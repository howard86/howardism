"use client";

import { cn } from "@howardism/ui/lib/utils";
import type { ReactNode } from "react";
import "./reader-grid.css";

const trailingSlash = /\/$/u;
const passageSelector = "[data-article-body] > :is(p,h2,h3)";
const readingTop = 80;

function visiblePassage(grid: HTMLElement) {
  const top = readingTop;
  if ((grid.querySelector("article")?.getBoundingClientRect().top ?? 0) > top) {
    return null;
  }
  const passages = [...grid.querySelectorAll<HTMLElement>(passageSelector)];
  const element = passages.find((candidate) => {
    const bounds = candidate.getBoundingClientRect();
    return bounds.bottom > top && bounds.top < window.innerHeight;
  });
  if (element) {
    return { element, offset: element.getBoundingClientRect().top - top };
  }
  return null;
}

function align(element: HTMLElement, offset: number) {
  const bounds = element.getBoundingClientRect();
  window.scrollBy({
    top: bounds.top - readingTop - Math.max(offset, 1 - bounds.height),
    behavior: "instant",
  });
}

let translation:
  | {
      path: string;
      sectionId: string;
      expires: number;
    }
  | undefined;

function trackPosition(grid: HTMLDivElement | null) {
  if (!grid) {
    return;
  }
  const target = translation;
  translation = undefined;
  let frame = 0;
  if (
    target &&
    target.expires > Date.now() &&
    target.path === location.pathname.replace(trailingSlash, "") &&
    !location.hash
  ) {
    const element = document.getElementById(target.sectionId);
    if (element && grid.contains(element)) {
      frame = requestAnimationFrame(() => align(element, 0));
    }
  }
  const reader = grid;
  function rememberTranslation(event: MouseEvent) {
    if (
      !(event.target instanceof Element) ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return;
    }
    const link = event.target.closest("a");
    const path = reader.dataset.translation;
    translation = undefined;
    if (
      !path ||
      link?.origin !== location.origin ||
      link.pathname.replace(trailingSlash, "") !== path
    ) {
      return;
    }
    const section = [
      ...reader.querySelectorAll<HTMLElement>("[data-article-body] > h2[id]"),
    ].findLast((heading) => heading.getBoundingClientRect().top <= readingTop);
    if (section) {
      translation = {
        path,
        sectionId: section.id,
        expires: Date.now() + 10_000,
      };
    }
  }
  function rememberReflow() {
    const passage = visiblePassage(reader);
    if (!passage) {
      return;
    }
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      if (passage.element.isConnected) {
        align(passage.element, passage.offset);
      }
    });
  }
  document.addEventListener("click", rememberTranslation, true);
  document.addEventListener("howardism:before-reflow", rememberReflow);
  return () => {
    document.removeEventListener("click", rememberTranslation, true);
    document.removeEventListener("howardism:before-reflow", rememberReflow);
    cancelAnimationFrame(frame);
  };
}

export function ReaderGrid({
  children,
  className,
  translationHref,
}: {
  children: ReactNode;
  className?: string;
  translationHref?: string;
}) {
  return (
    <div
      className={cn("reader-grid", className)}
      data-translation={translationHref}
      ref={trackPosition}
    >
      {children}
    </div>
  );
}
