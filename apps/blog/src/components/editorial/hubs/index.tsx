"use client";

import Link from "next/link";
import type { ChangeEvent, ReactNode } from "react";
import { useCallback, useState } from "react";
import { editorialDataset } from "@/lib/editorial/dataset";
import type {
  ConceptNode,
  EditorialAnchor,
  EditorialLocale,
  Essay,
  LocalizedText,
  OpenQuestion,
} from "@/lib/editorial/schemas";
import { useJournal } from "../shell";
import {
  copy,
  domainOrder,
  domains,
  relations,
  statuses,
  statusOrder,
} from "./copy";
import {
  conceptDomains,
  conceptHref,
  essayHref,
  filterQuestions,
  linkedConcepts,
  paragraphHref,
  resolveAnchor,
} from "./model";
import "./hubs.css";

const { concepts, essays, openQuestions, readingPaths } = editorialDataset;
const conceptsById = new Map(concepts.map((concept) => [concept.id, concept]));
const essaysById = new Map(essays.map((essay) => [essay.id, essay]));
const questionIds = new Set(openQuestions.map(({ id }) => id));
const trailingSlash = /\/$/u;
const hubLinks = [
  { href: "/essays", title: copy.essays },
  { href: "/concepts", title: copy.concepts },
  { href: "/open-questions", title: copy.questions },
  { href: "/paths", title: copy.paths },
];

export function Hub({
  children,
  current,
  intro,
  kicker,
  title,
}: {
  children: ReactNode;
  current: string;
  intro?: string;
  kicker?: ReactNode;
  title: string;
}) {
  const { lang } = useJournal();
  return (
    <div className="editorial-hub" lang={lang}>
      <header className="editorial-hub__header">
        {kicker ? <p className="editorial-hub__meta">{kicker}</p> : null}
        <h1>{title}</h1>
        {intro ? <p>{intro}</p> : null}
      </header>
      {children}
      <nav
        aria-label={copy.explore[lang]}
        className="editorial-hub__jump editorial-hub__footer"
      >
        {hubLinks
          .filter(({ href }) => href !== current)
          .map(({ href, title: label }) => (
            <Link href={href} key={href}>
              {label[lang]}
            </Link>
          ))}
      </nav>
    </div>
  );
}

export function Gloss({ text }: { text: LocalizedText }) {
  const { gloss, lang } = useJournal();
  const alternate = lang === "en" ? "zh-Hant" : "en";
  return gloss ? (
    <span className="editorial-hub__gloss" lang={alternate}>
      {text[alternate]}
    </span>
  ) : null;
}

function Notes({ lang }: { lang: EditorialLocale }) {
  return (
    <section className="editorial-hub__aside">
      <h2>{copy.notes[lang]}</h2>
      <p>{copy.notesIntro[lang]}</p>
      <Link href="/articles">{copy.notesLink[lang]}</Link>
    </section>
  );
}

function EssayList({
  heading: Heading,
  items,
  lang,
}: {
  heading: "h2" | "h3";
  items: Essay[];
  lang: EditorialLocale;
}) {
  return (
    <ul className="editorial-hub__rows">
      {items.map((essay) => (
        <li className="editorial-hub__split" key={essay.id}>
          <div>
            <Heading>
              <Link href={essayHref(essay.id)}>{essay.title[lang]}</Link>
              <Gloss text={essay.title} />
            </Heading>
            <p>{essay.thesis[lang]}</p>
          </div>
          <p className="editorial-hub__meta editorial-hub__metadata">
            {lang === "en"
              ? `${essay.readingTimeMinutes.en} min read`
              : `閱讀約 ${essay.readingTimeMinutes["zh-Hant"]} 分鐘`}
          </p>
        </li>
      ))}
    </ul>
  );
}

export function Essays() {
  const { lang } = useJournal();
  return (
    <Hub
      current="/essays"
      intro={copy.essaysIntro[lang]}
      title={copy.essays[lang]}
    >
      <section className="editorial-hub__aside">
        <h2>{copy.start[lang]}</h2>
        <p>{copy.startIntro[lang]}</p>
        <Link href="/paths">{copy.paths[lang]}</Link>
      </section>
      <section aria-label={copy.essays[lang]}>
        {essays.length ? (
          <EssayList heading="h2" items={essays} lang={lang} />
        ) : (
          <p>{copy.emptyEssays[lang]}</p>
        )}
      </section>
      <Notes lang={lang} />
    </Hub>
  );
}

export function Concepts() {
  const { lang } = useJournal();
  return (
    <Hub
      current="/concepts"
      intro={copy.conceptsIntro[lang]}
      title={copy.concepts[lang]}
    >
      <nav aria-label={copy.domainIndex[lang]} className="editorial-hub__jump">
        {domainOrder.map((domain) => (
          <a href={`#${domain}`} key={domain}>
            {domains[domain].title[lang]}
          </a>
        ))}
      </nav>
      {domainOrder.map((domain) => {
        const items = concepts.filter((concept) => concept.domain === domain);
        return (
          <section className="editorial-hub__chapter" id={domain} key={domain}>
            <header>
              <h2>{domains[domain].title[lang]}</h2>
              <p>{domains[domain].summary[lang]}</p>
            </header>
            {items.length ? (
              <ul className="editorial-hub__rows">
                {items.map((concept) => (
                  <li key={concept.id}>
                    <h3>
                      <Link href={conceptHref(concept.id)}>
                        {concept.title[lang]}
                      </Link>
                      <Gloss text={concept.title} />
                    </h3>
                    <p>{concept.definition[lang]}</p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="editorial-hub__meta">{copy.emptyDomain[lang]}</p>
            )}
          </section>
        );
      })}
      <Notes lang={lang} />
    </Hub>
  );
}

function ConceptRelations({
  edges,
  lang,
  node,
  title,
}: {
  edges: ReturnType<typeof linkedConcepts>["outgoing"];
  lang: EditorialLocale;
  node: ConceptNode;
  title: string;
}) {
  if (!edges.length) {
    return null;
  }
  return (
    <section>
      <h2>{title}</h2>
      <ul className="editorial-hub__rows">
        {edges.map(({ kind, source, target }) => (
          <li key={`${source.id}-${kind}-${target.id}`}>
            {source.id === node.id ? (
              source.title[lang]
            ) : (
              <Link href={conceptHref(source.id)}>{source.title[lang]}</Link>
            )}{" "}
            <span className="editorial-hub__relation">
              {relations[kind][lang]}
            </span>{" "}
            {target.id === node.id ? (
              target.title[lang]
            ) : (
              <Link href={conceptHref(target.id)}>{target.title[lang]}</Link>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function Concept({ slug }: { slug: string }) {
  const { lang } = useJournal();
  const concept = conceptsById.get(slug);
  if (!concept) {
    return (
      <Hub current="" title={copy.missingConcept[lang]}>
        <Link href="/concepts">{copy.concepts[lang]}</Link>
      </Hub>
    );
  }

  const { incoming, outgoing } = linkedConcepts(concept, conceptsById);
  const appearances = essays.filter(({ conceptIds }) =>
    conceptIds.includes(slug)
  );
  const questions = openQuestions.filter(({ conceptIds }) =>
    conceptIds.includes(slug)
  );

  return (
    <Hub
      current=""
      intro={concept.definition[lang]}
      kicker={
        <Link href={`/concepts#${concept.domain}`}>
          {domains[concept.domain].title[lang]}
        </Link>
      }
      title={concept.title[lang]}
    >
      <ConceptRelations
        edges={outgoing}
        lang={lang}
        node={concept}
        title={copy.fromConcept[lang]}
      />
      <ConceptRelations
        edges={incoming}
        lang={lang}
        node={concept}
        title={copy.toConcept[lang]}
      />
      {appearances.length > 0 && (
        <section>
          <h2>{copy.essaysUsingConcept[lang]}</h2>
          <EssayList heading="h3" items={appearances} lang={lang} />
        </section>
      )}
      {questions.length > 0 && (
        <section>
          <h2>{copy.questionsUsingConcept[lang]}</h2>
          <ul className="editorial-hub__rows">
            {questions.map((question) => (
              <li key={question.id}>
                <Link href={`/open-questions#${question.id}`}>
                  {question.prompt[lang]}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      <Notes lang={lang} />
    </Hub>
  );
}

function PassageLink({
  anchor,
  lang,
}: {
  anchor: EditorialAnchor;
  lang: EditorialLocale;
}) {
  const passage = resolveAnchor(essaysById, anchor);
  if (!passage) {
    return null;
  }
  return (
    <Link className="editorial-hub__passage" href={paragraphHref(anchor)}>
      <span>{passage.essay.title[lang]}</span>
      <span>{passage.section.title[lang]}</span>
    </Link>
  );
}

function QuestionEntry({
  lang,
  question,
  scroll,
}: {
  lang: EditorialLocale;
  question: OpenQuestion;
  scroll?: (node: HTMLLIElement | null) => void;
}) {
  return (
    <li className="editorial-hub__question" id={question.id} ref={scroll}>
      <p className="editorial-hub__meta">
        <span className="editorial-hub__status">
          {statuses[question.status][lang]}
        </span>
        {conceptDomains(question.conceptIds, conceptsById).map((domain) => (
          <Link href={`/concepts#${domain}`} key={domain}>
            {domains[domain].title[lang]}
          </Link>
        ))}
      </p>
      <h2>{question.prompt[lang]}</h2>
      <ul className="editorial-hub__subquestions">
        {question.subquestions.map((text) => (
          <li key={text.en}>{text[lang]}</li>
        ))}
      </ul>
      <PassageLink anchor={question.anchor} lang={lang} />
    </li>
  );
}

export function Questions() {
  const { lang } = useJournal();
  const [domain, setDomain] = useState("");
  const [status, setStatus] = useState("");
  const [requestedQuestion, setRequestedQuestion] = useState<{
    id: string;
    scroll: (node: HTMLLIElement | null) => void;
  } | null>(null);
  const visible = filterQuestions(openQuestions, conceptsById, {
    domain,
    status,
  });

  const watchQuestionLinks = useCallback((node: HTMLDivElement | null) => {
    if (!node) {
      return;
    }

    function reveal(hash: string) {
      const id = hash.slice(1);
      if (questionIds.has(id)) {
        setDomain("");
        setStatus("");
        setRequestedQuestion({
          id,
          scroll: (question) => question?.scrollIntoView(),
        });
      }
    }

    function followLocation() {
      reveal(window.location.hash);
    }

    function followLink(event: MouseEvent) {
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
      const link = event.target.closest("a[href]");
      if (!(link instanceof HTMLAnchorElement) || link.target === "_blank") {
        return;
      }
      const destination = new URL(link.href);
      if (
        destination.origin === window.location.origin &&
        destination.pathname.replace(trailingSlash, "") ===
          window.location.pathname.replace(trailingSlash, "")
      ) {
        reveal(destination.hash);
      }
    }

    followLocation();
    window.addEventListener("hashchange", followLocation);
    window.addEventListener("popstate", followLocation);
    document.addEventListener("click", followLink);
    return () => {
      window.removeEventListener("hashchange", followLocation);
      window.removeEventListener("popstate", followLocation);
      document.removeEventListener("click", followLink);
    };
  }, []);

  const changeDomain = useCallback((event: ChangeEvent<HTMLSelectElement>) => {
    setRequestedQuestion(null);
    setDomain(event.currentTarget.value);
  }, []);

  const changeStatus = useCallback((event: ChangeEvent<HTMLSelectElement>) => {
    setRequestedQuestion(null);
    setStatus(event.currentTarget.value);
  }, []);

  const clearFilters = useCallback(() => {
    setRequestedQuestion(null);
    setDomain("");
    setStatus("");
  }, []);

  return (
    <Hub
      current="/open-questions"
      intro={copy.questionsIntro[lang]}
      title={copy.questions[lang]}
    >
      <div className="editorial-hub__filters" ref={watchQuestionLinks}>
        <label>
          {copy.domain[lang]}
          <select onChange={changeDomain} value={domain}>
            <option value="">{copy.allDomains[lang]}</option>
            {domainOrder.map((option) => (
              <option key={option} value={option}>
                {domains[option].title[lang]}
              </option>
            ))}
          </select>
        </label>
        <label>
          {copy.status[lang]}
          <select onChange={changeStatus} value={status}>
            <option value="">{copy.allStatuses[lang]}</option>
            {statusOrder.map((option) => (
              <option key={option} value={option}>
                {statuses[option][lang]}
              </option>
            ))}
          </select>
        </label>
        {domain !== "" || status !== "" ? (
          <button onClick={clearFilters} type="button">
            {copy.clearFilters[lang]}
          </button>
        ) : null}
      </div>
      <p className="editorial-hub__meta" role="status">
        {lang === "en"
          ? `${visible.length} of ${openQuestions.length} questions`
          : `顯示 ${visible.length} 道問題，共 ${openQuestions.length} 道`}
      </p>
      {visible.length ? (
        <ul className="editorial-hub__rows">
          {visible.map((question) => (
            <QuestionEntry
              key={question.id}
              lang={lang}
              question={question}
              scroll={
                requestedQuestion !== null &&
                requestedQuestion.id === question.id
                  ? requestedQuestion.scroll
                  : undefined
              }
            />
          ))}
        </ul>
      ) : (
        <p>{copy.emptyQuestions[lang]}</p>
      )}
      <section className="editorial-hub__aside">
        <h2>{copy.notesQuestions[lang]}</h2>
        <p>{copy.notesQuestionsIntro[lang]}</p>
        <Link href="/questions">{copy.notesQuestions[lang]}</Link>
      </section>
    </Hub>
  );
}

export function Paths() {
  const { lang } = useJournal();
  return (
    <Hub
      current="/paths"
      intro={copy.pathsIntro[lang]}
      title={copy.paths[lang]}
    >
      {readingPaths.length === 0 && <p>{copy.emptyPaths[lang]}</p>}
      {readingPaths.map((path, index) => (
        <section className="editorial-hub__chapter" id={path.id} key={path.id}>
          <header>
            {index === 0 && (
              <p className="editorial-hub__meta">{copy.start[lang]}</p>
            )}
            <h2>
              {path.title[lang]}
              <Gloss text={path.title} />
            </h2>
            <p>{path.description[lang]}</p>
          </header>
          <ol className="editorial-hub__steps">
            {path.steps.map(({ anchor, note }) => (
              <li
                key={`${anchor.essayId}/${anchor.sectionId}/${anchor.paragraphId}`}
              >
                <PassageLink anchor={anchor} lang={lang} />
                <p>{note[lang]}</p>
              </li>
            ))}
          </ol>
        </section>
      ))}
    </Hub>
  );
}
