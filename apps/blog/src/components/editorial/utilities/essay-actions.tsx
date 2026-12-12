"use client";

import { useCallback, useSyncExternalStore } from "react";
import {
  essayReadingKey,
  isSaved,
  subscribeReadingStore,
  toggleSave,
} from "@/lib/reading-store";
import { useJournal } from "../shell";
import { trackEssayProgress } from "./reader-storage";
import "./utilities.css";

const labels = {
  en: { print: "Print essay", save: "Save essay", saved: "Saved" },
  "zh-Hant": { print: "列印文章", save: "儲存文章", saved: "已儲存" },
};

function printEssay() {
  window.print();
}

const getServerSaved = () => false;

export function EssayActions({ slug }: { slug: string }) {
  const { lang } = useJournal();
  const text = labels[lang];
  const readingKey = essayReadingKey(slug);
  const saved = useSyncExternalStore(
    subscribeReadingStore,
    useCallback(() => isSaved(readingKey), [readingKey]),
    getServerSaved
  );

  const trackArticle = useCallback(
    (controls: HTMLDivElement | null) => {
      const article = controls
        ?.closest(".er-reader")
        ?.querySelector<HTMLElement>(".er-article");
      return article ? trackEssayProgress(article, readingKey) : undefined;
    },
    [readingKey]
  );

  const toggleEssay = useCallback(() => {
    toggleSave(readingKey);
  }, [readingKey]);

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
