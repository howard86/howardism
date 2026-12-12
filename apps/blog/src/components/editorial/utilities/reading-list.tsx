"use client";

import Link from "next/link";
import type { MouseEvent } from "react";
import { useSyncExternalStore } from "react";
import type { Source } from "@/lib/editorial/schemas";
import {
  getSaved,
  getServerReadingSnapshot,
  isSaved,
  subscribeReadingStore,
  toggleSave,
} from "@/lib/reading-store";
import { requestShelfManifest, useShelfManifest } from "@/lib/shelf-manifest";
import { copy } from "../hubs/copy";
import { useJournal } from "../shell";
import "../hubs/hubs.css";
import "./utilities.css";

const labels = {
  en: {
    empty: "Nothing saved yet.",
    error: "Could not load your saved reading.",
    loading: "Loading your saved reading…",
    remove: "Remove",
    retry: "Try again",
    saved: "Saved for later",
    sources: "Sources",
    title: "Reading list",
  },
  "zh-Hant": {
    empty: "尚未儲存任何文章。",
    error: "無法載入已儲存的文章。",
    loading: "正在載入已儲存的文章…",
    remove: "移除",
    retry: "重試",
    saved: "稍後閱讀",
    sources: "參考資料",
    title: "閱讀清單",
  },
};

const hubLinks = [
  { href: "/essays", title: copy.essays },
  { href: "/concepts", title: copy.concepts },
  { href: "/open-questions", title: copy.questions },
  { href: "/paths", title: copy.paths },
];

export type ReadingListSource = Pick<
  Source,
  "authors" | "id" | "relevance" | "title" | "url" | "year"
>;

function removeSaved(event: MouseEvent<HTMLButtonElement>) {
  const key = event.currentTarget.value;
  if (isSaved(key)) {
    toggleSave(key);
  }
}

function SavedReading() {
  const { lang } = useJournal();
  const text = labels[lang];
  const saved = useSyncExternalStore(
    subscribeReadingStore,
    getSaved,
    getServerReadingSnapshot
  );
  const manifest = useShelfManifest(Boolean(saved?.length));
  if (!saved) {
    return null;
  }
  if (saved.length === 0) {
    return <p className="journal-utility-status">{text.empty}</p>;
  }
  if (manifest.status === "error") {
    return (
      <>
        <p role="alert">{text.error}</p>
        <button
          className="journal-utility-button"
          onClick={requestShelfManifest}
          type="button"
        >
          {text.retry}
        </button>
      </>
    );
  }
  if (manifest.status !== "ready") {
    return <p role="status">{text.loading}</p>;
  }

  const entries = saved.flatMap(({ slug }) => {
    const entry = manifest.entries.get(slug);
    return entry ? [entry] : [];
  });
  if (entries.length === 0) {
    return <p className="journal-utility-status">{text.empty}</p>;
  }

  return (
    <ul className="journal-utility-list">
      {entries.map((entry) => {
        const title = entry.localizedTitle?.[lang] ?? entry.title;
        return (
          <li className="journal-utility-row" key={entry.slug}>
            <Link href={entry.href} prefetch={false}>
              {title}
            </Link>
            <button
              aria-label={`${text.remove} ${title}`}
              className="journal-utility-button"
              data-reader-utility=""
              onClick={removeSaved}
              type="button"
              value={entry.slug}
            >
              {text.remove}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

export function ReadingList({
  sources,
}: {
  sources: readonly ReadingListSource[];
}) {
  const { gloss, lang } = useJournal();
  const text = labels[lang];
  const alternate = lang === "en" ? "zh-Hant" : "en";

  return (
    <div className="editorial-hub" lang={lang}>
      <header className="editorial-hub__header">
        <h1>{text.title}</h1>
      </header>
      <section className="editorial-hub__chapter">
        <h2>{text.saved}</h2>
        <SavedReading />
      </section>
      <h2>{text.sources}</h2>
      {sources.map((source) => (
        <section
          className="editorial-hub__chapter"
          id={source.id}
          key={source.id}
        >
          <header>
            <h3>
              <a href={source.url}>{source.title[lang]}</a>
              {gloss ? (
                <span className="editorial-hub__gloss" lang={alternate}>
                  {source.title[alternate]}
                </span>
              ) : null}
            </h3>
            <p className="editorial-hub__meta">
              <span lang="en">{source.authors.join(", ")}</span> · {source.year}
            </p>
          </header>
          <p>{source.relevance[lang]}</p>
        </section>
      ))}
      <nav
        aria-label={copy.explore[lang]}
        className="editorial-hub__jump editorial-hub__footer"
      >
        {hubLinks.map(({ href, title }) => (
          <Link href={href} key={href}>
            {title[lang]}
          </Link>
        ))}
      </nav>
    </div>
  );
}
