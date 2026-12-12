"use client";

import { cn } from "@howardism/ui/lib/utils";
import type { ReactNode } from "react";
import "./reader-grid.css";

const trailingSlash = /\/$/u;
const passageSelector =
  "[data-article-body] > :is(p,h2,h3), .er-paragraph-body > p[id]";

function readingTop(grid: HTMLElement) {
  const journal = grid.closest(".journal");
  if (!journal) {
    return 80;
  }
  return (
    (journal.querySelector<HTMLElement>(".journal-header")?.offsetHeight ?? 0) +
    (journal.querySelector<HTMLElement>(".er-mobile")?.offsetHeight ?? 0)
  );
}

function visiblePassage(grid: HTMLElement) {
  const top = readingTop(grid);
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

function align(grid: HTMLElement, element: HTMLElement, offset: number) {
  const bounds = element.getBoundingClientRect();
  window.scrollBy({
    top: bounds.top - readingTop(grid) - Math.max(offset, 1 - bounds.height),
    behavior: "instant",
  });
}

let translation:
  | {
      path: string;
      index: number;
      count: number;
      tag: string;
      offset: number;
      expires: number;
    }
  | undefined;

function trackPosition(grid: HTMLDivElement | null) {
  if (!grid) {
    return;
  }
  const target = translation;
  let frame = 0;
  if (
    target &&
    target.expires > Date.now() &&
    target.path === location.pathname.replace(trailingSlash, "") &&
    !location.hash
  ) {
    const passages = grid.querySelectorAll<HTMLElement>(
      `[data-article-body] > ${target.tag}`
    );
    const index =
      target.count === passages.length
        ? target.index
        : Math.floor((target.index / target.count) * passages.length);
    const element = passages.item(index);
    if (element) {
      frame = requestAnimationFrame(() => {
        if (translation === target) {
          translation = undefined;
          align(grid, element, target.offset);
        }
      });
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
    const passage = visiblePassage(reader);
    if (passage) {
      const { element, offset } = passage;
      const tag = element.localName;
      const matches = [
        ...reader.querySelectorAll(`[data-article-body] > ${tag}`),
      ];
      translation = {
        path,
        tag,
        index: matches.indexOf(element),
        offset,
        count: matches.length,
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
        align(reader, passage.element, passage.offset);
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
