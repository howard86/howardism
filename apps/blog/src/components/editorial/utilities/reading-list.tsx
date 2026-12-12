"use client";

import Link from "next/link";
import type { MouseEvent } from "react";
import { useSyncExternalStore } from "react";
import { essays } from "@/lib/editorial/dataset";
import { useJournal } from "../shell";
import {
  getSaved,
  getServerSaved,
  subscribeSaved,
  toggleSaved,
} from "./reader-storage";
import "./utilities.css";

const labels = {
  en: {
    empty: "No saved essays yet.",
    remove: "Remove",
    title: "Reading List",
  },
  "zh-Hant": { empty: "尚未儲存任何文章。", remove: "移除", title: "閱讀清單" },
};

function removeEssay(event: MouseEvent<HTMLButtonElement>) {
  toggleSaved(event.currentTarget.value);
}

export function ReadingList() {
  const { lang } = useJournal();
  const text = labels[lang];
  const slugs = useSyncExternalStore(subscribeSaved, getSaved, getServerSaved);
  const saved = slugs.flatMap((slug) => {
    const essay = essays.find(({ id }) => id === slug);
    return essay ? [essay] : [];
  });

  return (
    <div className="journal-reading-list">
      <h1>{text.title}</h1>
      {saved.length === 0 ? (
        <p className="journal-utility-status">{text.empty}</p>
      ) : (
        <ul className="journal-utility-list">
          {saved.map((essay) => (
            <li className="journal-utility-row" key={essay.id}>
              <Link href={`/essays/${essay.id}`}>{essay.title[lang]}</Link>
              <button
                aria-label={`${text.remove} ${essay.title[lang]}`}
                className="journal-utility-button"
                data-reader-utility=""
                onClick={removeEssay}
                type="button"
                value={essay.id}
              >
                {text.remove}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
