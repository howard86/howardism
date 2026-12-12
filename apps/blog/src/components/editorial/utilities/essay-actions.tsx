"use client";

import { useCallback, useSyncExternalStore } from "react";
import { useJournal } from "../shell";
import {
  getSaved,
  getServerSaved,
  readSection,
  subscribeSaved,
  toggleSaved,
  writeSection,
} from "./reader-storage";
import "./utilities.css";

const labels = {
  en: { print: "Print essay", save: "Save essay", saved: "Saved" },
  "zh-Hant": { print: "列印文章", save: "儲存文章", saved: "已儲存" },
};

function printEssay() {
  window.print();
}

function rememberSection(article: HTMLElement, slug: string) {
  const header = article.closest(".journal")?.querySelector(".journal-header");
  const sections = Array.from(
    article.querySelectorAll<HTMLElement>("section[id]")
  );
  let previous = readSection(slug);
  let frame: number | undefined;
  let restore: number | undefined;
  const saved = sections.find(({ id }) => id === previous);
  if (saved && !window.location.href.includes("#")) {
    restore = window.requestAnimationFrame(() => {
      restore = undefined;
      if (!window.location.href.includes("#")) {
        saved.scrollIntoView({ behavior: "instant", block: "start" });
      }
    });
  }

  function record() {
    if (frame !== undefined) {
      window.cancelAnimationFrame(frame);
      frame = undefined;
    }
    const readingLine =
      Math.max(0, header?.getBoundingClientRect().bottom ?? 0) + 32;
    const section =
      sections.findLast(
        (item) => item.getBoundingClientRect().top <= readingLine
      ) ?? sections.at(0);
    if (section && section.id !== previous) {
      previous = section.id;
      writeSection(slug, section.id);
    }
  }

  function schedule() {
    if (restore === undefined) {
      frame ??= window.requestAnimationFrame(record);
    }
  }

  function flush() {
    if (frame !== undefined) {
      record();
    }
  }

  window.addEventListener("scroll", schedule, { passive: true });
  window.addEventListener("pagehide", flush);
  return () => {
    window.removeEventListener("scroll", schedule);
    window.removeEventListener("pagehide", flush);
    if (frame !== undefined) {
      window.cancelAnimationFrame(frame);
    }
    if (restore !== undefined) {
      window.cancelAnimationFrame(restore);
    }
  };
}

export function EssayActions({ slug }: { slug: string }) {
  const { lang } = useJournal();
  const text = labels[lang];
  const saved = useSyncExternalStore(
    subscribeSaved,
    getSaved,
    getServerSaved
  ).includes(slug);

  const trackArticle = useCallback(
    (controls: HTMLDivElement | null) => {
      const article = controls
        ?.closest("main")
        ?.querySelector<HTMLElement>("article");
      return article ? rememberSection(article, slug) : undefined;
    },
    [slug]
  );

  const toggleEssay = useCallback(() => {
    toggleSaved(slug);
  }, [slug]);

  return (
    <div
      className="journal-utility-row"
      data-reader-utility=""
      ref={trackArticle}
    >
      <button
        aria-label={text.save}
        aria-pressed={saved}
        className="journal-utility-button"
        onClick={toggleEssay}
        type="button"
      >
        {saved ? text.saved : text.save}
      </button>
      <button
        className="journal-utility-button"
        onClick={printEssay}
        type="button"
      >
        {text.print}
      </button>
    </div>
  );
}
