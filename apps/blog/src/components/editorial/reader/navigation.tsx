import type { ChangeEvent, MouseEvent, ReactNode } from "react";
import { lazy, Suspense, useCallback, useId, useRef, useState } from "react";
import type { ConceptNode, EditorialLocale, Note, NoteFilter } from "./model";
import { copy } from "./model";
import { MarginNote } from "./prose";

const LocalGraph = lazy(() => import("./graph"));
export interface Heading {
  id: string;
  sizingTitle: string;
  title: string;
}

function EditionLabel({
  active,
  lang,
  sizing,
}: {
  active: string;
  lang: EditorialLocale;
  sizing: string;
}) {
  return (
    <span className="er-editions">
      <span>{active}</span>
      <span
        aria-hidden="true"
        className="er-edition-sizing"
        lang={lang === "en" ? "zh-Hant" : "en"}
      >
        {sizing}
      </span>
    </span>
  );
}

export function useReadingPosition() {
  const [active, setActive] = useState("");
  const articleRef = useCallback((content: HTMLElement | null) => {
    const frame = content?.closest<HTMLElement>(".er-reader");
    if (!(frame && content)) {
      return;
    }
    const meter = frame.querySelector<HTMLProgressElement>(".er-progress");
    const sections = [...content.querySelectorAll<HTMLElement>("section[id]")];
    const header = frame
      .closest(".journal")
      ?.querySelector<HTMLElement>(".journal-header");
    let offset = 0;
    let observer: IntersectionObserver | undefined;
    let pendingFrame: number | undefined;

    function syncSection() {
      let [current] = sections;
      for (const section of sections) {
        if (section.getBoundingClientRect().top > offset + 32) {
          break;
        }
        current = section;
      }
      setActive(current?.id ?? "");
    }
    function syncProgress() {
      if (!(meter && content)) {
        return;
      }
      const { top, height } = content.getBoundingClientRect();
      const distance = height - window.innerHeight + offset;
      const ratio =
        distance > 0 ? (offset - top) / distance : Number(top <= offset);
      meter.value = Math.min(1, Math.max(0, ratio));
    }
    function updateProgress() {
      if (pendingFrame === undefined) {
        pendingFrame = window.requestAnimationFrame(() => {
          pendingFrame = undefined;
          syncProgress();
          if (!observer) {
            syncSection();
          }
        });
      }
    }
    function updateViewport() {
      offset = Math.ceil(header?.getBoundingClientRect().height ?? 0);
      frame?.style.setProperty("--er-header", `${offset}px`);
      observer?.disconnect();
      if (typeof IntersectionObserver !== "undefined") {
        observer = new IntersectionObserver(syncSection, {
          rootMargin: `-${offset + 32}px 0px 0px`,
        });
        for (const section of sections) {
          observer.observe(section);
        }
      }
      syncSection();
      syncProgress();
    }
    function syncHash() {
      const target = document.getElementById(window.location.hash.slice(1));
      const section = target?.closest("section[id]");
      if (section && content?.contains(section)) {
        setActive(section.id);
      }
    }
    updateViewport();
    syncHash();
    const resizeObserver =
      typeof ResizeObserver === "undefined"
        ? undefined
        : new ResizeObserver((entries) => {
            if (entries.some((entry) => entry.target === header)) {
              updateViewport();
            } else {
              updateProgress();
            }
          });
    resizeObserver?.observe(content);
    if (header) {
      resizeObserver?.observe(header);
    }
    window.addEventListener("scroll", updateProgress, { passive: true });
    window.addEventListener("resize", updateViewport);
    window.addEventListener("hashchange", syncHash);
    return () => {
      observer?.disconnect();
      resizeObserver?.disconnect();
      window.removeEventListener("scroll", updateProgress);
      window.removeEventListener("resize", updateViewport);
      window.removeEventListener("hashchange", syncHash);
      if (pendingFrame !== undefined) {
        window.cancelAnimationFrame(pendingFrame);
      }
    };
  }, []);
  return { active, articleRef, setActive };
}

export function Contents({
  active,
  headings,
  lang,
  onNavigate,
  onSelect,
}: {
  active: string;
  headings: Heading[];
  lang: EditorialLocale;
  onNavigate?: (id: string) => void;
  onSelect: (id: string) => void;
}) {
  const select = useCallback(
    (event: MouseEvent<HTMLAnchorElement>) => {
      if (!(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)) {
        const anchor = event.currentTarget.hash.slice(1);
        onSelect(anchor);
        onNavigate?.(anchor);
      }
    },
    [onNavigate, onSelect]
  );
  return (
    <nav aria-label={copy[lang].contents} className="er-toc">
      <ol>
        {headings.map(({ id, sizingTitle, title }) => (
          <li key={id}>
            <a
              aria-current={active === id ? "location" : undefined}
              href={`#${id}`}
              onClick={select}
            >
              <EditionLabel active={title} lang={lang} sizing={sizingTitle} />
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}

export function GraphDisclosure({
  lang,
  nodes,
}: {
  lang: EditorialLocale;
  nodes: ConceptNode[];
}) {
  const [expanded, setExpanded] = useState(false);
  const panel = useId();
  const labels = copy[lang];
  const toggle = useCallback(() => {
    setExpanded((current) => !current);
  }, []);
  if (!nodes.length) {
    return null;
  }
  return (
    <div className="er-graph-disclosure">
      <button
        aria-controls={panel}
        aria-expanded={expanded}
        className="er-control"
        onClick={toggle}
        type="button"
      >
        {labels.graph} <span aria-hidden="true">{expanded ? "−" : "+"}</span>
      </button>
      <div hidden={!expanded} id={panel}>
        {expanded ? (
          <Suspense fallback={<p role="status">{labels.loading}</p>}>
            <LocalGraph lang={lang} nodes={nodes} />
          </Suspense>
        ) : null}
      </div>
    </div>
  );
}

export function NoteControls({
  filter,
  lang,
  onChange,
}: {
  filter: NoteFilter;
  lang: EditorialLocale;
  onChange: (filter: NoteFilter) => void;
}) {
  const name = useId();
  const labels = copy[lang];
  const alternate = copy[lang === "en" ? "zh-Hant" : "en"];
  const change = useCallback(
    (event: ChangeEvent<HTMLInputElement>) => {
      onChange(event.currentTarget.value as NoteFilter);
    },
    [onChange]
  );
  return (
    <fieldset className="er-note-controls">
      <legend className="er-visually-hidden">{labels.noteFilter}</legend>
      {(["all", "questions", "hidden"] as const).map((option) => (
        <label key={option}>
          <input
            checked={filter === option}
            className="er-visually-hidden"
            name={name}
            onChange={change}
            type="radio"
            value={option}
          />
          <span className="er-note-option">
            <EditionLabel
              active={labels[option]}
              lang={lang}
              sizing={alternate[option]}
            />
          </span>
        </label>
      ))}
    </fieldset>
  );
}

export function MobileNotes({
  anchors,
  lang,
  notes,
  jump,
}: {
  anchors: ReadonlyMap<string, string>;
  lang: EditorialLocale;
  notes: Note[];
  jump: (id?: string) => void;
}) {
  const labels = copy[lang];
  const select = useCallback(
    (event: MouseEvent<HTMLAnchorElement>) => {
      if (!(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)) {
        jump(event.currentTarget.hash.slice(1));
      }
    },
    [jump]
  );
  return notes.length ? (
    <ol className="er-drawer-notes">
      {notes.map((note) => (
        <li key={`${note.kind}-${note.id}`}>
          <MarginNote note={note} />
          <a href={`#${anchors.get(note.anchor)}`} onClick={select}>
            {labels.essay} <span aria-hidden="true">↗</span>
          </a>
        </li>
      ))}
    </ol>
  ) : (
    <p>{labels.noNotes}</p>
  );
}

export function Drawer({
  children,
  label,
  lang,
  sizingLabel,
}: {
  children: (close: (id?: string) => void) => ReactNode;
  label: string;
  lang: EditorialLocale;
  sizingLabel: string;
}) {
  const [open, setOpen] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const destination = useRef<string | undefined>(undefined);
  const id = useId();
  const heading = useId();
  const close = useCallback((anchor?: string) => {
    destination.current = anchor;
    dialog.current?.close();
    setOpen(false);
  }, []);
  const openDrawer = useCallback(() => {
    dialog.current?.showModal();
    setOpen(true);
  }, []);
  const dismiss = useCallback(() => {
    close();
  }, [close]);
  const restoreFocus = useCallback(() => {
    setOpen(false);
    const target =
      destination.current && document.getElementById(destination.current);
    destination.current = undefined;
    if (target) {
      target.focus({ preventScroll: true });
    } else {
      trigger.current?.focus();
    }
  }, []);
  return (
    <>
      <button
        aria-controls={id}
        aria-expanded={open}
        aria-haspopup="dialog"
        className="er-control"
        onClick={openDrawer}
        ref={trigger}
        type="button"
      >
        <EditionLabel active={label} lang={lang} sizing={sizingLabel} />
      </button>
      <dialog
        aria-labelledby={heading}
        className="er-drawer"
        id={id}
        onClose={restoreFocus}
        ref={dialog}
      >
        <div className="er-drawer-heading">
          <h2 id={heading}>{label}</h2>
          <button className="er-control" onClick={dismiss} type="button">
            {copy[lang].close}
          </button>
        </div>
        <div className="er-drawer-body">{open ? children(close) : null}</div>
      </dialog>
    </>
  );
}
