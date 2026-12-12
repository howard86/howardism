"use client";

import Link from "next/link";
import { concepts } from "@/lib/editorial/concepts";
import type {
  EditorialIllustration,
  EditorialLocale,
  Essay,
} from "@/lib/editorial/schemas";
import { sources } from "@/lib/editorial/sources";
import { useJournal } from "../shell";
import { copy } from "./copy";
import { Gloss, Hub } from "./index";
import { conceptHref } from "./model";

const readingListHref = "/reading-list";
const readingCopy = {
  concepts: { en: "Related concepts", "zh-Hant": "相關概念" },
  readingList: { en: "Reading list", "zh-Hant": "閱讀清單" },
  sources: { en: "Sources", "zh-Hant": "參考資料" },
  synthesis: { en: "Synthesis", "zh-Hant": "綜合整理" },
};
const sourcesById = new Map(sources.map((source) => [source.id, source]));

function Illustration({
  illustration,
  lang,
}: {
  illustration: EditorialIllustration;
  lang: EditorialLocale;
}) {
  if (illustration.kind === "formula") {
    return (
      <figure>
        <p>
          <code>{illustration.expression}</code>
        </p>
        <figcaption>{illustration.caption[lang]}</figcaption>
      </figure>
    );
  }

  return (
    <table>
      <caption>{illustration.caption[lang]}</caption>
      <thead>
        <tr>
          {illustration.headers.map((header) => (
            <th key={header.en} scope="col">
              {header[lang]}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {illustration.rows.map((row) => (
          <tr key={row.map((cell) => cell.en).join("|")}>
            {row.map((cell, index) =>
              index === 0 ? (
                <th key={illustration.headers[index].en} scope="row">
                  {cell[lang]}
                </th>
              ) : (
                <td key={illustration.headers[index].en}>{cell[lang]}</td>
              )
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function EssayReading({ essay }: { essay: Essay }) {
  const { lang } = useJournal();
  const relatedConcepts = concepts.filter(({ id }) =>
    essay.conceptIds.includes(id)
  );

  return (
    <Hub
      current=""
      intro={essay.thesis[lang]}
      kicker={<Link href="/essays">{copy.essays[lang]}</Link>}
      title={essay.title[lang]}
    >
      {essay.sections.map((section) => (
        <section
          className="editorial-hub__chapter editorial-hub__reading"
          id={section.id}
          key={section.id}
        >
          <h2>{section.title[lang]}</h2>
          {section.paragraphs.map((paragraph) => (
            <div key={paragraph.id}>
              <p id={paragraph.id}>
                {paragraph.text[lang]}
                {paragraph.sourceIds?.map((id) => {
                  const source = sourcesById.get(id);
                  return source ? (
                    <sup key={id}>
                      {" "}
                      <Link href={`${readingListHref}#${id}`}>
                        [
                        {source.authors
                          .map((author) => author.split(" ").at(-1))
                          .join(" & ")}{" "}
                        {source.year}]
                      </Link>
                    </sup>
                  ) : null;
                })}
              </p>
              {paragraph.illustration ? (
                <Illustration
                  illustration={paragraph.illustration}
                  lang={lang}
                />
              ) : null}
            </div>
          ))}
        </section>
      ))}
      <section className="editorial-hub__chapter">
        <h2>{readingCopy.synthesis[lang]}</h2>
        <p>{essay.synthesis[lang]}</p>
      </section>
      <section className="editorial-hub__chapter">
        <h2>{readingCopy.concepts[lang]}</h2>
        <ul className="editorial-hub__rows">
          {relatedConcepts.map((concept) => (
            <li key={concept.id}>
              <Link href={conceptHref(concept.id)}>{concept.title[lang]}</Link>
            </li>
          ))}
        </ul>
      </section>
      <section className="editorial-hub__chapter">
        <h2>{readingCopy.sources[lang]}</h2>
        <ul className="editorial-hub__rows">
          {essay.bibliography.map((id) => {
            const source = sourcesById.get(id);
            return source ? (
              <li key={id}>
                <Link href={`${readingListHref}#${id}`}>
                  {source.title[lang]}
                </Link>
              </li>
            ) : null;
          })}
        </ul>
      </section>
    </Hub>
  );
}

export function ReadingList() {
  const { lang } = useJournal();

  return (
    <Hub current={readingListHref} title={readingCopy.readingList[lang]}>
      {sources.map((source) => (
        <section
          className="editorial-hub__chapter"
          id={source.id}
          key={source.id}
        >
          <header>
            <h2>
              <a href={source.url}>{source.title[lang]}</a>
              <Gloss text={source.title} />
            </h2>
            <p className="editorial-hub__meta">
              <span lang="en">{source.authors.join(", ")}</span> · {source.year}
            </p>
          </header>
          <p>{source.relevance[lang]}</p>
        </section>
      ))}
    </Hub>
  );
}
