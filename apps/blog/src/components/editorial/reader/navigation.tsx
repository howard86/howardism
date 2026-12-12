import type { ChangeEvent, MouseEvent, ReactNode } from "react";
import { useCallback, useId, useRef, useState } from "react";
import type { ConceptNode, EditorialLocale, Note, NoteFilter } from "./model";
import { copy } from "./model";
import { MarginNote } from "./prose";

const loadLocalGraph = () => import("./graph");
// Keep in sync with the desktop reader layout in reader.css.
const desktopReader = "(min-width: 80rem)";

function hasDesktopRails(matches: boolean) {
  return matches && document.documentElement.dataset.focusMode !== "true";
}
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
    const toolbar = frame.querySelector<HTMLElement>(".er-mobile");
    const sections = [...content.querySelectorAll<HTMLElement>("section[id]")];
    const header = frame
      .closest(".journal")
      ?.querySelector<HTMLElement>(".journal-header");
    let offset = 0;
    let pendingFrame: number | undefined;

    function syncSection() {
      let [current] = sections;
      const scrollMargin = current
        ? Number.parseFloat(
            window.getComputedStyle(current).scrollMarginBlockStart
          )
        : 0;
      const readingLine = (scrollMargin || offset + 32) + 1;
      for (const section of sections) {
        if (section.getBoundingClientRect().top > readingLine) {
          break;
        }
        current = section;
      }
      const lastSection = sections.at(-1);
      const article = content?.getBoundingClientRect();
      if (
        lastSection &&
        article &&
        article.top < offset &&
        article.bottom <= window.innerHeight
      ) {
        current = lastSection;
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
    function updatePosition() {
      if (pendingFrame === undefined) {
        pendingFrame = window.requestAnimationFrame(() => {
          pendingFrame = undefined;
          syncProgress();
          syncSection();
        });
      }
    }
    function updateViewport() {
      const headerHeight = Math.ceil(
        header?.getBoundingClientRect().height ?? 0
      );
      offset = headerHeight + (toolbar?.offsetHeight ?? 0);
      frame?.style.setProperty("--er-header", `${headerHeight}px`);
      frame?.style.setProperty("--er-offset", `${offset}px`);
      syncSection();
      syncProgress();
    }
    function hashTarget() {
      const target = document.getElementById(window.location.hash.slice(1));
      return target && content?.contains(target) ? target : null;
    }
    function syncHash() {
      const section = hashTarget()?.closest("section[id]");
      if (section) {
        setActive(section.id);
      }
    }
    updateViewport();
    const initialTarget = hashTarget();
    if (initialTarget) {
      const { top } = initialTarget.getBoundingClientRect();
      if (top >= 0 && top < offset) {
        initialTarget.scrollIntoView({ behavior: "instant", block: "start" });
      }
    }
    syncHash();
    const resizeObserver =
      typeof ResizeObserver === "undefined"
        ? undefined
        : new ResizeObserver((entries) => {
            if (
              entries.some(
                (entry) => entry.target === header || entry.target === toolbar
              )
            ) {
              updateViewport();
            } else {
              updatePosition();
            }
          });
    resizeObserver?.observe(content);
    if (toolbar) {
      resizeObserver?.observe(toolbar);
    }
    if (header) {
      resizeObserver?.observe(header);
    }
    window.addEventListener("scroll", updatePosition, { passive: true });
    window.addEventListener("resize", updateViewport);
    window.addEventListener("hashchange", syncHash);
    return () => {
      resizeObserver?.disconnect();
      window.removeEventListener("scroll", updatePosition);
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
  loadGraph = loadLocalGraph,
  nodes,
}: {
  lang: EditorialLocale;
  loadGraph?: typeof loadLocalGraph;
  nodes: readonly ConceptNode[];
}) {
  const [expanded, setExpanded] = useState(false);
  const [graph, setGraph] = useState<
    Awaited<ReturnType<typeof loadLocalGraph>> | "loading" | "failed"
  >();
  const LocalGraph = typeof graph === "object" ? graph.default : undefined;
  const panel = useId();
  const labels = copy[lang];
  const toggle = useCallback(() => {
    setExpanded(!expanded);
    if (!expanded && (!graph || graph === "failed")) {
      setGraph("loading");
      void loadGraph().then(setGraph, () => setGraph("failed"));
    }
  }, [expanded, graph, loadGraph]);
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
        {expanded && graph === "loading" && (
          <p role="status">{labels.loading}</p>
        )}
        {expanded && graph === "failed" && (
          <p role="status">{labels.graphUnavailable}</p>
        )}
        {expanded && LocalGraph ? (
          <LocalGraph lang={lang} nodes={nodes} />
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
          <MarginNote note={note} onFragmentClick={select} />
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
  desktopFocus,
  label,
  lang,
  sizingLabel,
}: {
  children: (close: (id?: string) => void) => ReactNode;
  desktopFocus: string;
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
  const attachDialog = useCallback((element: HTMLDialogElement | null) => {
    dialog.current = element;
    if (!element) {
      return;
    }
    const desktop = window.matchMedia(desktopReader);
    function closeOnDesktop(event: MediaQueryListEvent) {
      if (hasDesktopRails(event.matches) && element?.open) {
        element.close();
        setOpen(false);
      }
    }
    desktop.addEventListener("change", closeOnDesktop);
    return () => {
      desktop.removeEventListener("change", closeOnDesktop);
    };
  }, []);
  const close = useCallback((anchor?: string) => {
    destination.current = anchor;
    dialog.current?.close();
    setOpen(false);
  }, []);
  const openDrawer = useCallback(() => {
    if (hasDesktopRails(window.matchMedia(desktopReader).matches)) {
      return;
    }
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
    } else if (hasDesktopRails(window.matchMedia(desktopReader).matches)) {
      trigger.current
        ?.closest(".er-reader")
        ?.querySelector<HTMLElement>(desktopFocus)
        ?.focus({ preventScroll: true });
    } else {
      trigger.current?.focus();
    }
  }, [desktopFocus]);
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
        ref={attachDialog}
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
