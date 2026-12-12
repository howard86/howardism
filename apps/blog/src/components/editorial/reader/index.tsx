"use client";

import "./reader.css";
import Link from "next/link";
import type { ReactNode } from "react";
import { useState } from "react";
import { ReaderGrid } from "@/components/reader-grid";
import { useJournal } from "../shell";
import type {
  EditorialLocale,
  Note,
  NoteFilter,
  ReaderData,
  Source,
} from "./model";
import {
  bibliographyId,
  conceptHref,
  continuationsId,
  copy,
  essayHref,
  filterNotes,
  getNotes,
  paragraphAnchor,
  sourceAnchor,
  synthesisId,
} from "./model";
import {
  Contents,
  Drawer,
  GraphDisclosure,
  MobileNotes,
  NoteControls,
  useReadingPosition,
} from "./navigation";
import { Citations, Illustration, MarginNote, Prose } from "./prose";

interface Slots {
  actions?: ReactNode;
  tools?: ReactNode;
}
type IndexedSources = Map<string, { number: number; source: Source }>;

function alternateEdition(lang: EditorialLocale): EditorialLocale {
  return lang === "en" ? "zh-Hant" : "en";
}

function EditionSpace({
  children,
  sizing,
  sizingLang,
}: {
  children: ReactNode;
  sizing: ReactNode;
  sizingLang: EditorialLocale;
}) {
  return (
    <div className="er-editions">
      {children}
      <div aria-hidden="true" className="er-edition-sizing" lang={sizingLang}>
        {sizing}
      </div>
    </div>
  );
}

function EssayMetadata({
  essay,
  lang,
}: {
  essay: ReaderData["essay"];
  lang: EditorialLocale;
}) {
  const labels = copy[lang];
  const revisionDate = new Intl.DateTimeFormat(lang, {
    dateStyle: "medium",
    timeZone: "UTC",
  }).format(new Date(`${essay.revision.date}T00:00:00Z`));
  return (
    <div className="er-metadata">
      <span>{labels.essay}</span>
      <span>
        {essay.readingTimeMinutes[lang]} {labels.minute}
      </span>
      <span>
        {labels.revision} {essay.revision.version} ·{" "}
        <time dateTime={essay.revision.date}>{revisionDate}</time>
      </span>
    </div>
  );
}

function EssayHeader({
  actions,
  essay,
  lang,
}: Slots & { essay: ReaderData["essay"]; lang: EditorialLocale }) {
  const alternate = alternateEdition(lang);
  return (
    <header className="er-header">
      <div className="er-header-bar">
        <EditionSpace
          sizing={<EssayMetadata essay={essay} lang={alternate} />}
          sizingLang={alternate}
        >
          <EssayMetadata essay={essay} lang={lang} />
        </EditionSpace>
        {actions ? <div className="er-actions">{actions}</div> : null}
      </div>
      <EditionSpace
        sizing={<span className="er-title">{essay.title[alternate]}</span>}
        sizingLang={alternate}
      >
        <h1 className="er-title">{essay.title[lang]}</h1>
      </EditionSpace>
      <EditionSpace
        sizing={<span className="er-alternate-title">{essay.title[lang]}</span>}
        sizingLang={lang}
      >
        <p className="er-alternate-title" lang={alternate}>
          {essay.title[alternate]}
        </p>
      </EditionSpace>
      <EditionSpace
        sizing={
          <span className="er-revision">{essay.revision.note[alternate]}</span>
        }
        sizingLang={alternate}
      >
        <p className="er-revision">{essay.revision.note[lang]}</p>
      </EditionSpace>
    </header>
  );
}

function Bibliography({
  indexed,
  lang,
}: {
  indexed: IndexedSources;
  lang: EditorialLocale;
}) {
  const labels = copy[lang];
  const entries = [...indexed.values()];
  return (
    <section
      className="er-backmatter er-bibliography"
      id={bibliographyId}
      tabIndex={-1}
    >
      <h2>{labels.bibliography}</h2>
      {(Object.keys(labels.sourceCategories) as Source["category"][]).map(
        (category) => {
          const group = entries.filter(
            ({ source }) => source.category === category
          );
          return (
            group.length > 0 && (
              <div className="er-source-group" key={category}>
                <h3>{labels.sourceCategories[category]}</h3>
                <ol>
                  {group.map(({ number, source }) => (
                    <li
                      id={sourceAnchor(source.id)}
                      key={source.id}
                      tabIndex={-1}
                      value={number}
                    >
                      <a href={source.url}>
                        <cite>{source.title[lang]}</cite>
                      </a>
                      <p className="er-source-meta">
                        {source.authors.join(", ")} · {source.year}
                      </p>
                      <p>{source.relevance[lang]}</p>
                    </li>
                  ))}
                </ol>
              </div>
            )
          );
        }
      )}
    </section>
  );
}

function Continuations({
  concepts,
  data,
  lang,
}: {
  concepts: ReaderData["concepts"];
  data: ReaderData;
  lang: EditorialLocale;
}) {
  const labels = copy[lang];
  const { relatedEssays, readingPaths } = data;
  return (
    <section
      className="er-backmatter er-continuations"
      id={continuationsId}
      tabIndex={-1}
    >
      <h2>{labels.continue}</h2>
      {(relatedEssays.length > 0 || concepts.length > 0) && (
        <ul className="er-related">
          {relatedEssays.map((entry) => (
            <li key={`essay-${entry.id}`}>
              <Link href={essayHref(entry.id)}>
                {entry.title[lang]} <span aria-hidden="true">↗</span>
              </Link>
            </li>
          ))}
          {concepts.map((entry) => (
            <li key={`concept-${entry.id}`}>
              <Link href={conceptHref(entry.id)}>
                {entry.title[lang]} <span aria-hidden="true">↗</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <div className="er-continuation-links">
        <Link href="/open-questions">
          {labels.openQuestions} <span aria-hidden="true">↗</span>
        </Link>
        <Link href="/paths">
          {labels.paths} <span aria-hidden="true">↗</span>
        </Link>
      </div>
      {readingPaths.length > 0 && (
        <ul className="er-path-titles">
          {readingPaths.map((entry) => (
            <li key={entry.id}>
              <Link href={`/paths#${entry.id}`}>{entry.title[lang]}</Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Reader({ actions, data, tools }: Slots & { data: ReaderData }) {
  const { concepts: graph, essay } = data;
  const { lang, gloss } = useJournal();
  const alternate = alternateEdition(lang);
  const labels = copy[lang];
  const [filter, setFilter] = useState<NoteFilter>("all");
  const { active, articleRef, setActive } = useReadingPosition();
  const indexed: IndexedSources = new Map(
    data.sources.map((source, index) => [
      source.id,
      { number: index + 1, source },
    ])
  );
  const anchors = new Map<string, string>();
  for (const section of essay.sections) {
    for (const paragraph of section.paragraphs) {
      anchors.set(paragraphAnchor(section.id, paragraph.id), paragraph.id);
    }
  }
  const notes = filterNotes(getNotes(data, lang), filter).filter((note) =>
    anchors.has(note.anchor)
  );
  const byAnchor = new Map<string, Note[]>();
  for (const note of notes) {
    const entries = byAnchor.get(note.anchor);
    if (entries) {
      entries.push(note);
    } else {
      byAnchor.set(note.anchor, [note]);
    }
  }
  const concepts = graph.filter((node) => essay.conceptIds.includes(node.id));
  const headings = [
    ...essay.sections.map((section) => ({
      id: section.id,
      sizingTitle: section.title[alternate],
      title: section.title[lang],
    })),
    {
      id: synthesisId,
      sizingTitle: copy[alternate].synthesis,
      title: labels.synthesis,
    },
    ...(indexed.size
      ? [
          {
            id: bibliographyId,
            sizingTitle: copy[alternate].bibliography,
            title: labels.bibliography,
          },
        ]
      : []),
    {
      id: continuationsId,
      sizingTitle: copy[alternate].continue,
      title: labels.continue,
    },
  ];
  function renderContents(close: (id: string) => void) {
    return (
      <>
        <Contents
          active={active}
          headings={headings}
          lang={lang}
          onNavigate={close}
          onSelect={setActive}
        />
        <GraphDisclosure lang={lang} nodes={graph} />
      </>
    );
  }
  return (
    <div className="er-reader" lang={lang}>
      <progress
        aria-label={labels.progress}
        className="er-progress"
        max={1}
        value={0}
      />
      <EssayHeader actions={actions} essay={essay} lang={lang} />
      <div className="er-mobile">
        <Drawer
          desktopFocus=".er-left .er-toc a[aria-current]"
          label={labels.contents}
          lang={lang}
          sizingLabel={copy[alternate].contents}
        >
          {renderContents}
        </Drawer>
        <Drawer
          desktopFocus=".er-right input:checked"
          label={labels.notes}
          lang={lang}
          sizingLabel={copy[alternate].notes}
        >
          {(close) => (
            <>
              <NoteControls filter={filter} lang={lang} onChange={setFilter} />
              <MobileNotes
                anchors={anchors}
                jump={close}
                lang={lang}
                notes={notes}
              />
            </>
          )}
        </Drawer>
      </div>
      <ReaderGrid className="er-layout">
        <aside className="er-left reader-left">
          <h2>{labels.contents}</h2>
          <Contents
            active={active}
            headings={headings}
            lang={lang}
            onSelect={setActive}
          />
          <GraphDisclosure lang={lang} nodes={graph} />
        </aside>
        <aside aria-label={labels.notes} className="er-right reader-right">
          <h2>{labels.notes}</h2>
          <NoteControls filter={filter} lang={lang} onChange={setFilter} />
        </aside>
        <article
          aria-label={essay.title[lang]}
          className="er-article"
          ref={articleRef}
        >
          <div className="er-thesis er-callout">
            <EditionSpace
              sizing={
                <>
                  <span className="er-thesis-label">
                    {copy[alternate].thesis}
                  </span>
                  <p>{essay.thesis[alternate]}</p>
                </>
              }
              sizingLang={alternate}
            >
              <div>
                <h2 className="er-thesis-label">{labels.thesis}</h2>
                <Prose
                  concepts={concepts}
                  gloss={gloss}
                  lang={lang}
                  text={essay.thesis[lang]}
                />
              </div>
            </EditionSpace>
          </div>
          {essay.sections.map((section, sectionIndex) => (
            <section
              className="er-section"
              id={section.id}
              key={section.id}
              tabIndex={-1}
            >
              {sectionIndex === 0 ? (
                <EditionSpace
                  sizing={
                    <span className="er-section-heading">
                      {section.title[alternate]}
                    </span>
                  }
                  sizingLang={alternate}
                >
                  <h2>{section.title[lang]}</h2>
                </EditionSpace>
              ) : (
                <h2>{section.title[lang]}</h2>
              )}
              {section.paragraphs.map((paragraph) => {
                const margin = byAnchor.get(
                  paragraphAnchor(section.id, paragraph.id)
                );
                return (
                  <div className="er-paragraph" key={paragraph.id}>
                    <div className="er-paragraph-body">
                      <Prose
                        concepts={concepts}
                        gloss={gloss}
                        id={paragraph.id}
                        lang={lang}
                        text={paragraph.text[lang]}
                      />
                      {paragraph.sourceIds?.some((id) => indexed.has(id)) && (
                        <Citations
                          ids={paragraph.sourceIds}
                          indexedSources={indexed}
                          lang={lang}
                        />
                      )}
                      {paragraph.illustration ? (
                        <Illustration
                          illustration={paragraph.illustration}
                          lang={lang}
                        />
                      ) : null}
                    </div>
                    {margin && (
                      <aside aria-label={labels.notes} className="er-margin">
                        {margin.map((note) => (
                          <MarginNote
                            key={`${note.kind}-${note.id}`}
                            note={note}
                          />
                        ))}
                      </aside>
                    )}
                  </div>
                );
              })}
            </section>
          ))}
          <section
            className="er-backmatter er-synthesis"
            id={synthesisId}
            tabIndex={-1}
          >
            <h2>{labels.synthesis}</h2>
            <Prose
              concepts={concepts}
              gloss={gloss}
              lang={lang}
              text={essay.synthesis[lang]}
            />
          </section>
          {indexed.size > 0 && <Bibliography indexed={indexed} lang={lang} />}
          <Continuations concepts={concepts} data={data} lang={lang} />
        </article>
        {tools ? <div className="er-tools">{tools}</div> : null}
      </ReaderGrid>
    </div>
  );
}

export function EssayReader(props: Slots & { data: ReaderData }) {
  return <Reader key={props.data.essay.id} {...props} />;
}
