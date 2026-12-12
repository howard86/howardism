"use client";

import type { FocusEvent, MouseEvent } from "react";
import { useCallback, useRef, useState } from "react";
import { SITE_NAME } from "@/app/constants";
import { env } from "@/config/env";
import type { EditorialLocale, Essay } from "@/lib/editorial/schemas";
import { useJournal } from "../shell";
import "./utilities.css";

const labels = {
  en: {
    bibtex: "Copy BibTeX",
    copied: "Citation copied.",
    failed: "Copy failed. Select the citation below to copy it manually.",
    manual: "Citation text",
    plain: "Copy citation",
  },
  "zh-Hant": {
    bibtex: "複製 BibTeX",
    copied: "已複製引用資料。",
    failed: "複製失敗，請手動選取並複製下方的引用資料。",
    manual: "引用文字",
    plain: "複製引用",
  },
};

const texSpecial = /[\\{}&%$#_^~]/gu;

function selectCitation(event: FocusEvent<HTMLTextAreaElement>) {
  event.currentTarget.select();
}

function bibtexText(value: string) {
  return value.replace(texSpecial, (character) => {
    switch (character) {
      case "\\":
        return "\\textbackslash{}";
      case "^":
        return "\\textasciicircum{}";
      case "~":
        return "\\textasciitilde{}";
      default:
        return `\\${character}`;
    }
  });
}

interface CitationToolsProps {
  revision: Pick<Essay["revision"], "date" | "version">;
  slug: string;
  title: Essay["title"];
}

interface CitationFeedback {
  lang: EditorialLocale;
  manual: string;
  slug: string;
}

export function CitationTools({ revision, slug, title }: CitationToolsProps) {
  const { lang } = useJournal();
  const text = labels[lang];
  const [feedback, setFeedback] = useState<CitationFeedback | null>(null);
  const attempt = useRef(0);
  const localizedTitle = title[lang];
  const { date, version } = revision;

  const copy = useCallback(
    async (event: MouseEvent<HTMLButtonElement>) => {
      const url = new URL(`/essays/${slug}`, env.NEXT_PUBLIC_DOMAIN_NAME).href;
      const value =
        event.currentTarget.value === "bibtex"
          ? [
              `@misc{${slug},`,
              `  author = {{${bibtexText(SITE_NAME)}}},`,
              `  title = {{${bibtexText(localizedTitle)}}},`,
              `  year = {${date.slice(0, 4)}},`,
              `  howpublished = {${bibtexText(SITE_NAME)}},`,
              `  note = {Version ${version}, revised ${date}},`,
              `  url = {${bibtexText(url)}}`,
              "}",
            ].join("\n")
          : `${SITE_NAME}. (${date}). ${localizedTitle} (v${version}). ${url}`;

      attempt.current += 1;
      const id = attempt.current;
      setFeedback(null);
      let manual = "";
      try {
        await navigator.clipboard.writeText(value);
      } catch {
        manual = value;
      }
      if (attempt.current === id) {
        setFeedback({ lang, manual, slug });
      }
    },
    [date, lang, localizedTitle, slug, version]
  );

  const current =
    feedback?.slug === slug && feedback.lang === lang ? feedback : null;
  let status = "";
  if (current) {
    status = current.manual ? text.failed : text.copied;
  }
  return (
    <div data-reader-utility="">
      <div className="journal-utility-row">
        <button
          className="journal-utility-button"
          onClick={copy}
          type="button"
          value="bibtex"
        >
          {text.bibtex}
        </button>
        <button
          className="journal-utility-button"
          onClick={copy}
          type="button"
          value="plain"
        >
          {text.plain}
        </button>
      </div>
      <output className="journal-utility-status">{status}</output>
      {current?.manual ? (
        <textarea
          aria-label={text.manual}
          className="journal-citation-text"
          onFocus={selectCitation}
          readOnly
          rows={4}
          value={current.manual}
        />
      ) : null}
    </div>
  );
}
