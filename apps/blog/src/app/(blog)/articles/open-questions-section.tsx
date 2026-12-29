import type { OpenQuestion } from "@howardism/article-contract/manifests/open-questions";
import type { InlineSegment } from "@howardism/article-contract/markup";
import {
  parseInline,
  segmentsToText,
} from "@howardism/article-contract/markup";
import type { ReactNode } from "react";

import { InternalLink } from "@/components/internal-link";

import type { OpenQuestionConcept } from "./service";
import type { TriageBucket } from "./triage-meta";
import { bucketOf, TRIAGE_META } from "./triage-meta";

/**
 * One ledger line. `segments` is what renders — the vault's inline markup,
 * already parsed — and `text` is the same line stripped to plain prose, which
 * is what search matches and what keys the row.
 */
export interface QuestionLine {
  bucket: TriageBucket;
  segments: InlineSegment[];
  text: string;
}

const toLine = (bucket: TriageBucket, raw: string): QuestionLine => {
  const segments = parseInline(raw);
  return { bucket, segments, text: segmentsToText(segments) };
};

/** Flatten a concept into ledger lines, open questions first, settled last. */
export const linesOf = (concept: OpenQuestionConcept): QuestionLine[] => [
  ...concept.questions.map((question: OpenQuestion) =>
    toLine(bucketOf(question), question.text)
  ),
  ...concept.resolved.map((raw) => toLine("resolved", raw)),
];

/**
 * Wrap every match of `pattern` in a `<mark>`. The pattern must carry exactly
 * one capture group, so `split` returns match and non-match parts alternating.
 */
function Highlighted({
  pattern,
  text,
}: {
  pattern: RegExp | null;
  text: string;
}): ReactNode {
  if (!pattern) {
    return text;
  }
  // `split` builds the parts array whether or not anything matched, and most
  // segments hold no match; `test` stops at the first hit. The pattern is /g,
  // so its cursor is reset before each use.
  pattern.lastIndex = 0;
  if (!pattern.test(text)) {
    return text;
  }
  const parts = text.split(pattern);
  if (parts.length === 1) {
    return text;
  }
  // Odd indices are the captured matches. Keys are the part's offset in the
  // source string, which stays unique when the same word matches twice.
  const nodes: ReactNode[] = [];
  let offset = 0;
  for (const [index, part] of parts.entries()) {
    if (index % 2 === 1) {
      nodes.push(
        <mark
          className="bg-brand/15 text-foreground rounded-[3px] px-0.5 font-medium"
          key={`${offset}-${part}`}
        >
          {part}
        </mark>
      );
    } else {
      nodes.push(part);
    }
    offset += part.length;
  }
  return nodes;
}

/**
 * Only these schemes become anchors. Manifest strings are authored in the vault
 * rather than in this repo, so the href is content, and content does not get to
 * choose the scheme it navigates with.
 */
const isSafeHref = (href: string): boolean =>
  href.startsWith("/") ||
  href.startsWith("https://") ||
  href.startsWith("http://");

const LINK_CLASS = "text-brand underline-offset-2 hover:underline";

/**
 * Render one parsed line: markup as elements, the search match still marked.
 * Emphasis nests, so this recurses with the parser — which is what puts a
 * highlight inside a bold run rather than around it.
 */
function InlineText({
  pattern,
  segments,
}: {
  pattern: RegExp | null;
  segments: readonly InlineSegment[];
}): ReactNode {
  return segments.map((segment, index) => {
    const key = `${index}-${segment.kind}`;

    if (segment.kind === "text") {
      return <Highlighted key={key} pattern={pattern} text={segment.text} />;
    }
    if (segment.kind === "code") {
      return (
        <code
          className="bg-secondary rounded-[3px] px-1 py-0.5 font-mono text-[0.85em]"
          key={key}
        >
          <Highlighted pattern={pattern} text={segment.text} />
        </code>
      );
    }

    const children = (
      <InlineText key={key} pattern={pattern} segments={segment.children} />
    );

    if (segment.kind === "strong") {
      return (
        <strong className="text-foreground font-medium" key={key}>
          {children}
        </strong>
      );
    }
    if (segment.kind === "em") {
      return (
        <em className="italic" key={key}>
          {children}
        </em>
      );
    }
    if (!isSafeHref(segment.href)) {
      return <span key={key}>{children}</span>;
    }
    return segment.href.startsWith("/") ? (
      <InternalLink className={LINK_CLASS} href={segment.href} key={key}>
        {children}
      </InternalLink>
    ) : (
      <a
        className={LINK_CLASS}
        href={segment.href}
        key={key}
        rel="noreferrer"
        target="_blank"
      >
        {children}
      </a>
    );
  });
}

interface ConceptStanzaProps {
  /** Accent for the 2px rule that opens the stanza's line list. */
  color: string;
  /** Pre-filtered lines; the stanza renders exactly what it is handed. */
  lines: QuestionLine[];
  /** Highlight pattern from the worklist's search field. */
  pattern?: RegExp | null;
  slug: string;
  title: string;
}

/**
 * One concept's ledger stanza — the note that raised the questions, then its
 * lines on hairline rules. Shared by the domain pages and the `/questions`
 * worklist so a question reads the same way wherever it surfaces.
 */
export function ConceptStanza({
  color,
  lines,
  pattern = null,
  slug,
  title,
}: ConceptStanzaProps) {
  const open = lines.filter((line) => line.bucket !== "resolved").length;

  return (
    <li
      className="grid min-w-0 grid-cols-1 gap-3 border-t-2 pt-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,2.5fr)] lg:gap-10 lg:pt-6"
      style={{ borderColor: color }}
    >
      <div className="flex items-baseline justify-between gap-3 lg:flex-col lg:justify-start">
        <InternalLink
          className="font-display text-foreground hover:text-brand text-[21px] leading-[1.22] font-medium tracking-[-0.015em] wrap-anywhere no-underline transition-colors lg:text-2xl"
          href={`/articles/${slug}#open-questions`}
        >
          <Highlighted pattern={pattern} text={title} />
        </InternalLink>
        <span className="font-interface text-muted-foreground shrink-0 text-[13px] font-medium tabular-nums">
          {open} open
        </span>
      </div>
      <ul className="m-0 max-w-[76ch] min-w-0 list-none p-0">
        {lines.map((line) => {
          const meta = TRIAGE_META[line.bucket];
          const settled = line.bucket === "resolved";
          return (
            <li
              className={`border-border font-body border-b py-4 text-[17px] leading-[1.62] wrap-anywhere first:pt-0 last:border-b-0 last:pb-0 sm:text-lg ${
                settled ? "text-muted-foreground" : "text-foreground"
              }`}
              key={`${line.bucket}-${line.text}`}
            >
              {meta.code ? (
                <span
                  className="font-interface mr-2 text-xs font-semibold tracking-[0.05em] uppercase"
                  style={{
                    color: `color-mix(in oklab, ${meta.tone} 65%, var(--foreground))`,
                  }}
                >
                  {meta.code}
                </span>
              ) : null}
              <InlineText pattern={pattern} segments={line.segments} />
            </li>
          );
        })}
      </ul>
    </li>
  );
}

interface OpenQuestionsSectionProps {
  /** Accent color token for the rule + concept markers. */
  color?: string;
  concepts: OpenQuestionConcept[];
  /** Section heading; omit to render the list without its own header. */
  heading?: string;
}

/**
 * A grouped open-questions list — one stanza per concept. Used by the domain
 * pages, where the list is short enough to read straight through; `/questions`
 * renders the same stanzas behind its own search and triage controls.
 */
export function OpenQuestionsSection({
  concepts,
  heading,
  color = "var(--brand)",
}: OpenQuestionsSectionProps) {
  if (concepts.length === 0) {
    return null;
  }

  const total = concepts.reduce((sum, c) => sum + c.questions.length, 0);

  return (
    <section className="mt-12">
      {heading ? (
        <h2
          className="font-display text-foreground m-0 border-t-2 pt-3 text-[clamp(22px,3vw,28px)] font-normal tracking-[-0.02em]"
          style={{ borderColor: color }}
        >
          {heading}{" "}
          <span className="text-foreground-subtle font-mono text-[12px] tracking-[0.12em]">
            {total} open
          </span>
        </h2>
      ) : null}
      <ul className="m-0 mt-6 flex list-none flex-col gap-7 p-0">
        {concepts.map((concept) => (
          <ConceptStanza
            color={color}
            key={concept.slug}
            lines={linesOf(concept)}
            slug={concept.slug}
            title={concept.title}
          />
        ))}
      </ul>
    </section>
  );
}
