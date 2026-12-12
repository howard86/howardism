"use client";

import type { FocusEvent, MouseEvent } from "react";
import { useCallback, useRef, useState } from "react";
import { SITE_NAME } from "@/app/constants";
import { env } from "@/config/env";
import { essays } from "@/lib/editorial/dataset";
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

export function CitationTools({ slug }: { slug: string }) {
  const { lang } = useJournal();
  const text = labels[lang];
  const [feedback, setFeedback] = useState<{ slug: string; manual: string }>();
  const attempt = useRef(0);
  const essay = essays.find(({ id }) => id === slug);

  const copy = useCallback(
    async (event: MouseEvent<HTMLButtonElement>) => {
      if (!essay) {
        return;
      }
      const title = essay.title[lang];
      const { date, version } = essay.revision;
      const url = new URL(`/essays/${essay.id}`, env.NEXT_PUBLIC_DOMAIN_NAME)
        .href;
      const value =
        event.currentTarget.value === "bibtex"
          ? [
              `@misc{${essay.id},`,
              `  author = {{${bibtexText(SITE_NAME)}}},`,
              `  title = {{${bibtexText(title)}}},`,
              `  year = {${date.slice(0, 4)}},`,
              `  howpublished = {${bibtexText(SITE_NAME)}},`,
              `  note = {Version ${version}, revised ${date}},`,
              `  url = {${bibtexText(url)}}`,
              "}",
            ].join("\n")
          : `${SITE_NAME}. (${date}). ${title} (v${version}). ${url}`;

      attempt.current += 1;
      const id = attempt.current;
      setFeedback(undefined);
      let manual = "";
      try {
        await navigator.clipboard.writeText(value);
      } catch {
        manual = value;
      }
      if (attempt.current === id) {
        setFeedback({ slug, manual });
      }
    },
    [essay, lang, slug]
  );

  if (!essay) {
    return null;
  }

  const current = feedback && feedback.slug === slug ? feedback : undefined;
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
