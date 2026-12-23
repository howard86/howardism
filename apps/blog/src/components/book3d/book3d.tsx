/**
 * The 3D books on the Shelf: pure CSS 3D and no hooks of its own, so the same
 * markup renders in server and client components. The links go through
 * `InternalLink` — a client component — so a book never prefetches the article
 * it points at while the shelf renders. A book that points at a fragment of
 * the page it stands on is a plain anchor instead: only the browser’s own
 * navigation scrolls to the fragment and marks it `:target`. Sizes and colour
 * ride along as the
 * `--bk-*` custom properties set inline; the design itself lives in
 * `book3d.css`.
 */

import type { CSSProperties, ReactNode } from "react";
import { Children } from "react";
import { InternalLink } from "@/components/internal-link";

import "./book3d.css";

/** Thinnest and widest a book may stand. */
const MIN_THICKNESS = 18;
const MAX_THICKNESS = 60;
/** Base spine width and how much the square root of the size adds. */
const BASE_THICKNESS = 12;
const PER_UNIT = 5;
/** Shortest and tallest a book may stand, in 6px steps. */
const MIN_HEIGHT = 148;
const HEIGHT_STEP = 6;
const HEIGHT_VARIANTS = 5;
/** Seed multiplier for `bookHeight`. */
const SEED_BASE = 7;
const SEED_MULTIPLIER = 31;
/** 2^32: the modulus that keeps the running hash inside 32-bit range. */
const UINT32_MODULUS = 4_294_967_296;

/**
 * Spine width in px for a book of `size` (reading minutes or article count):
 * `12 + 5 × √size`, rounded and clamped to [18, 60]. A `size` that is not a
 * finite number greater than 0 counts as 0.
 */
export function bookThickness(size: number): number {
  const units = size > 0 && Number.isFinite(size) ? size : 0;
  return Math.max(
    MIN_THICKNESS,
    Math.min(
      MAX_THICKNESS,
      Math.round(BASE_THICKNESS + PER_UNIT * Math.sqrt(units))
    )
  );
}

/**
 * Stable book height in px derived from `seed`: a 32-bit hash of the seed's
 * UTF-16 code units spread over five heights (148–172, step 6), so the same
 * title always stands the same height.
 */
export function bookHeight(seed: string): number {
  let hash = SEED_BASE;
  for (let index = 0; index < seed.length; index += 1) {
    // `h * 31 + c` never leaves the exactly-representable integer range, so
    // `% 2^32` reproduces the spec's `>>> 0` wrap-around bit for bit.
    hash = (hash * SEED_MULTIPLIER + seed.charCodeAt(index)) % UINT32_MODULUS;
  }
  return MIN_HEIGHT + (hash % HEIGHT_VARIANTS) * HEIGHT_STEP;
}

export interface Book3DProps {
  /** CSS colour of the cloth, e.g. "var(--domain-agent-systems)". */
  accent: string;
  href: string;
  /** Short caption: a domain label or a date. */
  label: string;
  /** Footer line on the cover, e.g. "45% · 11′". Omitted when undefined. */
  meta?: string;
  /** Render pulled out and turned, as a static illustration. */
  open?: boolean;
  /** Show the in-progress ribbon. */
  ribbon?: boolean;
  /** Reading minutes or article count; drives the thickness. */
  size: number;
  title: string;
}

/**
 * One book on the shelf: an `<a>` whose spine faces the reader, turning to
 * show its cover on hover or focus (or permanently with `open`). The spine
 * title is the only text exposed to assistive technology, so the link's
 * accessible name is the title alone.
 */
export function Book3D({
  accent,
  href,
  label,
  meta,
  open,
  ribbon,
  size,
  title,
}: Book3DProps) {
  const style = {
    "--bk-t": `${bookThickness(size)}px`,
    "--bk-h": `${bookHeight(title)}px`,
    "--bk-c": accent,
  } as CSSProperties;
  const body = (
    <span className="book3d-body">
      <span aria-hidden="true" className="book3d-face book3d-back" />
      <span aria-hidden="true" className="book3d-face book3d-fore" />
      <span aria-hidden="true" className="book3d-face book3d-top" />
      <span aria-hidden="true" className="book3d-face book3d-cover">
        <span className="book3d-cover-label">{label}</span>
        <span className="book3d-cover-title">{title}</span>
        {meta !== undefined && (
          <span className="book3d-cover-meta">{meta}</span>
        )}
      </span>
      <span className="book3d-face book3d-spine">
        <span className="book3d-title">{title}</span>
        <span aria-hidden="true" className="book3d-label">
          {label}
        </span>
      </span>
      {ribbon ? <span aria-hidden="true" className="book3d-ribbon" /> : null}
    </span>
  );
  if (href.startsWith("#")) {
    return (
      <a
        className="book3d"
        data-open={open ? "" : undefined}
        href={href}
        style={style}
      >
        {body}
      </a>
    );
  }
  return (
    <InternalLink
      className="book3d"
      data-open={open ? "" : undefined}
      href={href}
      style={style}
    >
      {body}
    </InternalLink>
  );
}

/**
 * The shelf itself: a `<ul>` of books standing on boards. Each child keeps
 * its own key inside its `<li>`.
 */
export function Bookshelf({
  children,
  label,
}: {
  children: ReactNode;
  label: string;
}) {
  return (
    <ul aria-label={label} className="bookshelf">
      {Children.toArray(children).map((child) => (
        <li key={(child as { key: string | null }).key}>{child}</li>
      ))}
    </ul>
  );
}
