import Link from "next/link";
import type { MouseEventHandler, ReactNode } from "react";
import { useCallback, useId, useLayoutEffect, useRef, useState } from "react";
import type {
  ConceptNode,
  EditorialIllustration,
  EditorialLocale,
  Note,
  Source,
} from "./model";
import { conceptHref, copy, sourceAnchor } from "./model";

function positionPreview(card: HTMLSpanElement, trigger: HTMLElement) {
  const origin = card.parentElement?.getBoundingClientRect();
  if (!origin) {
    return;
  }
  const header = card.closest(".journal")?.querySelector(".journal-header");
  const viewport = document.documentElement;
  const gutter = 8;
  const top = Math.max(0, header?.getBoundingClientRect().bottom ?? 0) + gutter;
  const bottom = (viewport.clientHeight || window.innerHeight) - gutter;
  const right = (viewport.clientWidth || window.innerWidth) - gutter;
  const anchor = trigger.getBoundingClientRect();
  const left = Math.max(
    gutter,
    Math.min(anchor.left, right - card.offsetWidth)
  );

  card.style.maxHeight = `${Math.max(0, bottom - top)}px`;
  card.style.overflowY = "auto";
  const height = card.offsetHeight;
  const roomBelow = bottom - anchor.bottom;
  const roomAbove = anchor.top - top;
  const preferred =
    height > roomBelow && roomAbove > roomBelow
      ? anchor.top - height
      : anchor.bottom;
  const aligned = Math.max(top, Math.min(preferred, bottom - height));
  card.style.left = `${left - origin.left}px`;
  card.style.top = `${aligned - origin.top}px`;
}

function Preview({
  children,
  description,
  highlighted,
  href,
  label,
  linkLabel,
  linkTrigger,
}: {
  children: ReactNode;
  description: string;
  highlighted?: boolean;
  href: string;
  label: string;
  linkLabel: string;
  linkTrigger?: boolean;
}) {
  const [mode, setMode] = useState<"closed" | "hover" | "pinned">("closed");
  const id = useId();
  const root = useRef<HTMLSpanElement>(null);
  const trigger = useRef<HTMLElement>(null);
  const connectTrigger = useCallback((element: HTMLElement | null) => {
    trigger.current = element;
  }, []);
  const previewCard = useRef<HTMLSpanElement>(null);
  const open = mode !== "closed";
  const position = useCallback(() => {
    if (previewCard.current && trigger.current) {
      positionPreview(previewCard.current, trigger.current);
    }
  }, []);
  useLayoutEffect(position);

  const connectRoot = useCallback((element: HTMLSpanElement | null) => {
    root.current = element;
    if (!element) {
      return;
    }
    function enter(event: PointerEvent) {
      if (event.pointerType === "mouse") {
        setMode((current) => (current === "closed" ? "hover" : current));
      }
    }
    function leave() {
      if (!root.current?.contains(document.activeElement)) {
        setMode((current) => (current === "hover" ? "closed" : current));
      }
    }
    function blur(event: FocusEvent) {
      if (
        !(
          event.relatedTarget instanceof Node &&
          root.current?.contains(event.relatedTarget)
        )
      ) {
        setMode("closed");
      }
    }
    element.addEventListener("pointerenter", enter);
    element.addEventListener("pointerleave", leave);
    element.addEventListener("focusout", blur);
    return () => {
      root.current = null;
      element.removeEventListener("pointerenter", enter);
      element.removeEventListener("pointerleave", leave);
      element.removeEventListener("focusout", blur);
    };
  }, []);

  const connectCard = useCallback(
    (element: HTMLSpanElement | null) => {
      previewCard.current = element;
      if (!element) {
        return;
      }
      function dismissOutside(event: PointerEvent) {
        if (
          event.target instanceof Node &&
          !root.current?.contains(event.target)
        ) {
          setMode("closed");
        }
      }
      function dismissOnEscape(event: KeyboardEvent) {
        if (event.key === "Escape") {
          if (root.current?.contains(document.activeElement)) {
            trigger.current?.focus();
          }
          setMode("closed");
        }
      }
      window.addEventListener("resize", position);
      window.addEventListener("scroll", position, { passive: true });
      document.addEventListener("pointerdown", dismissOutside);
      document.addEventListener("keydown", dismissOnEscape);
      return () => {
        previewCard.current = null;
        window.removeEventListener("resize", position);
        window.removeEventListener("scroll", position);
        document.removeEventListener("pointerdown", dismissOutside);
        document.removeEventListener("keydown", dismissOnEscape);
      };
    },
    [position]
  );

  const toggle = useCallback(() => {
    setMode((current) => (current === "pinned" ? "closed" : "pinned"));
  }, []);
  const activateLink = useCallback<MouseEventHandler<HTMLAnchorElement>>(
    (event) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey
      ) {
        return;
      }
      event.preventDefault();
      toggle();
    },
    [toggle]
  );
  const dismiss = useCallback(() => {
    setMode("closed");
  }, []);

  const triggerProps = {
    "aria-controls": open ? id : undefined,
    "aria-describedby": open ? `${id}-description` : undefined,
    "aria-expanded": open,
    "aria-label": label,
    className: highlighted
      ? "er-preview-trigger er-gloss"
      : "er-preview-trigger",
    ref: connectTrigger,
  };

  return (
    <span className="er-preview" ref={connectRoot}>
      {linkTrigger ? (
        <a {...triggerProps} href={href} onClick={activateLink}>
          {children}
        </a>
      ) : (
        <button {...triggerProps} onClick={toggle} type="button">
          {children}
        </button>
      )}
      {open && (
        <span className="er-preview-card" id={id} ref={connectCard}>
          <strong>{label}</strong>
          <span id={`${id}-description`}>{description}</span>
          <Link href={href} onClick={dismiss}>
            {linkLabel} <span aria-hidden="true">↗</span>
          </Link>
        </span>
      )}
    </span>
  );
}

interface InlineProps {
  concepts: readonly ConceptNode[];
  gloss: boolean;
  lang: EditorialLocale;
  text: string;
}

const escapePattern = /[.*+?^${}()|[\]\\]/gu;
const englishTerm = /^[\p{L}\p{N}]/u;
const latinOrNumber = /[\p{Script=Latin}\p{N}]/u;
const explicitTermPattern = String.raw`\[\[([a-z0-9-]+)(?:\|([^\]]+))?\]\]`;

function Inline({ concepts, gloss, lang, text }: InlineProps) {
  const conceptsById = new Map(
    concepts.map((concept) => [concept.id, concept])
  );
  const terms = new Map<string, ConceptNode>();
  for (const concept of concepts) {
    terms.set(concept.title[lang].toLowerCase(), concept);
  }
  const patterns = [...terms.keys()]
    .sort((first, second) => second.length - first.length)
    .map((term) => {
      const literal = term.replace(escapePattern, "\\$&");
      return englishTerm.test(term) && latinOrNumber.test(term[0] ?? "")
        ? String.raw`(?<![\p{Script=Latin}\p{N}])${literal}(?![\p{Script=Latin}\p{N}])`
        : literal;
    });
  const pattern = new RegExp(
    [explicitTermPattern, ...patterns].join("|"),
    "giu"
  );
  const output: ReactNode[] = [];
  let index = 0;
  for (const match of text.matchAll(pattern)) {
    const [token, id, authoredLabel] = match;
    const concept = id ? conceptsById.get(id) : terms.get(token.toLowerCase());
    output.push(text.slice(index, match.index));
    output.push(
      concept ? (
        <Preview
          description={concept.definition[lang]}
          highlighted={gloss}
          href={conceptHref(concept.id)}
          key={match.index}
          label={concept.title[lang]}
          linkLabel={copy[lang].concept}
        >
          {authoredLabel ?? (id ? concept.title[lang] : token)}
        </Preview>
      ) : (
        (authoredLabel ?? token)
      )
    );
    index = match.index + token.length;
  }
  output.push(text.slice(index));
  return output;
}

export function Prose({ id, ...props }: InlineProps & { id?: string }) {
  return (
    <p id={id} tabIndex={id ? -1 : undefined}>
      <Inline {...props} />
    </p>
  );
}

export function Illustration({
  illustration,
  lang,
}: {
  illustration: EditorialIllustration;
  lang: EditorialLocale;
}) {
  if (illustration.kind === "formula") {
    return (
      <figure className="er-formula">
        <code>{illustration.expression}</code>
        <figcaption>{illustration.caption[lang]}</figcaption>
      </figure>
    );
  }
  const { caption, headers, rows } = illustration;
  return (
    <div className="er-table-scroll">
      <table>
        <caption>{caption[lang]}</caption>
        <thead>
          <tr>
            {headers.map((header) => (
              <th key={header.en} scope="col">
                {header[lang]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(([first, ...cells]) => (
            <tr key={first.en}>
              <th scope="row">{first[lang]}</th>
              {cells.map((cell, index) => (
                <td key={headers[index + 1]?.en}>{cell[lang]}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Citations({
  ids,
  indexedSources,
  lang,
}: {
  ids: readonly string[];
  indexedSources: ReadonlyMap<string, { number: number; source: Source }>;
  lang: EditorialLocale;
}) {
  const labels = copy[lang];
  return (
    <div className="er-citations">
      {[...new Set(ids)].map((id) => {
        const item = indexedSources.get(id);
        if (!item) {
          return null;
        }
        const { number, source } = item;
        return (
          <Preview
            description={`${source.authors.join(", ")} · ${source.year}. ${source.relevance[lang]}`}
            href={`#${sourceAnchor(id)}`}
            key={id}
            label={`${labels.sourceLabel} ${number} · ${source.title[lang]}`}
            linkLabel={labels.source}
            linkTrigger
          >
            [{number}]
          </Preview>
        );
      })}
    </div>
  );
}

export function MarginNote({
  note,
  onFragmentClick,
}: {
  note: Note;
  onFragmentClick?: MouseEventHandler<HTMLAnchorElement>;
}) {
  const linkLabel = (
    <>
      {note.linkLabel} <span aria-hidden="true">↗</span>
    </>
  );
  let link: ReactNode;
  if (note.href) {
    link = note.href.startsWith("#") ? (
      <a href={note.href} onClick={onFragmentClick}>
        {linkLabel}
      </a>
    ) : (
      <Link href={note.href}>{linkLabel}</Link>
    );
  }
  return (
    <div className="er-note" data-kind={note.kind}>
      <strong className="er-note-label">{note.title}</strong>
      <p>{note.body}</p>
      {link}
    </div>
  );
}
