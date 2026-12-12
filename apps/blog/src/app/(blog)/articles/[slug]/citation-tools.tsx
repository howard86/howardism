"use client";

import type { FocusEvent, MouseEvent } from "react";
import { useCallback, useRef, useState } from "react";
import { AUTHOR_NAME, SITE_NAME } from "@/app/constants";
import type { Locale } from "../service";
import "./citation-tools.css";

const labels = {
  en: {
    bibtex: "Copy BibTeX",
    copied: "Citation copied.",
    failed: "Copy failed. Select the citation below to copy it manually.",
    manual: "Citation text",
    plain: "Copy citation",
  },
  "zh-TW": {
    bibtex: "複製 BibTeX",
    copied: "已複製引用資料。",
    failed: "複製失敗，請手動選取並複製下方的引用資料。",
    manual: "引用文字",
    plain: "複製引用",
  },
};

const texSpecial = /[\\{}&%$#_^~]/gu;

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

function selectCitation(event: FocusEvent<HTMLTextAreaElement>) {
  event.currentTarget.select();
}

interface CitationToolsProps {
  date: string;
  locale: Locale;
  slug: string;
  title: string;
  url: string;
}

type CopyFeedback = { status: "copied" } | { status: "failed"; value: string };

export function CitationTools({
  date,
  locale,
  slug,
  title,
  url,
}: CitationToolsProps) {
  const text = labels[locale];
  const [feedback, setFeedback] = useState<CopyFeedback | undefined>(undefined);
  const attempt = useRef(0);
  const copy = useCallback(
    async (event: MouseEvent<HTMLButtonElement>) => {
      const key = locale === "en" ? slug : `${slug}:${locale}`;
      const value =
        event.currentTarget.value === "bibtex"
          ? [
              `@misc{${key},`,
              `  author = {${bibtexText(AUTHOR_NAME)}},`,
              `  title = {{${bibtexText(title)}}},`,
              `  year = {${date.slice(0, 4)}},`,
              `  howpublished = {${bibtexText(SITE_NAME)}},`,
              `  url = {${bibtexText(url)}}`,
              "}",
            ].join("\n")
          : `${AUTHOR_NAME}. (${date}). ${title}. ${SITE_NAME}. ${url}`;

      attempt.current += 1;
      const { current } = attempt;
      setFeedback(undefined);
      let result: CopyFeedback;
      try {
        await navigator.clipboard.writeText(value);
        result = { status: "copied" };
      } catch {
        result = { status: "failed", value };
      }
      if (attempt.current === current) {
        setFeedback(result);
      }
    },
    [date, locale, slug, title, url]
  );

  return (
    <div className="citation-tools" lang={locale}>
      <div className="citation-tools__actions">
        <button onClick={copy} type="button" value="bibtex">
          {text.bibtex}
        </button>
        <button onClick={copy} type="button" value="plain">
          {text.plain}
        </button>
      </div>
      <output className="citation-tools__status">
        {feedback ? text[feedback.status] : ""}
      </output>
      {feedback?.status === "failed" ? (
        <textarea
          aria-label={text.manual}
          className="citation-tools__manual"
          onFocus={selectCitation}
          readOnly
          rows={4}
          value={feedback.value}
        />
      ) : null}
    </div>
  );
}
