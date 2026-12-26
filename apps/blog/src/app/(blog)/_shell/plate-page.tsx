import { cn } from "@howardism/ui/lib/utils";
import type { CSSProperties, ReactNode } from "react";

import { DiscPageHeader } from "@/components/howardism/disc-page-header";
import { DomainLabel } from "@/components/howardism/domain-label";

import { BlogShell } from "../(layout)/blog-shell";
import type { ArticleDomain } from "../articles/service";
import type { PlateKey } from "../plate-meta";
import { PLATE_META } from "../plate-meta";

const VOLUME = "Howardism · Vol. 03";

const WIDTH_CLASS = {
  read: "max-w-read",
  index: "max-w-index",
  wide: "max-w-wide",
} as const;

interface PlatePageProps {
  /** Domain/kind tint for the compact header. */
  accent?: string;
  /** Body owns its own horizontal gutter (full-bleed banded sections). */
  bleed?: boolean;
  children: ReactNode;
  /** Plate II leaf — surfaces "Plate II · {domain}" in the compact eyebrow. */
  domain?: ArticleDomain;
  /** Override the right eyebrow (reader badges + brand). */
  eyebrowEnd?: ReactNode;
  /** Large figures between the title and the header DataGrid (full header). */
  figures?: ReactNode;
  /** Collections lead with a heading and summary. Readers supply their own header. */
  header?: "full" | "compact" | "collection" | "none";
  /** Rendered under the header DataGrid (intro copy, save button). */
  headerChildren?: ReactNode;
  headerData?: [string, ReactNode][];
  plate: PlateKey;
  /** Reading column: `max-w-read` widening to `max-w-index` at the rail bp. */
  rail?: boolean;
  stackData?: boolean;
  /** Merged onto the outer container (e.g. the reader's --article-accent). */
  style?: CSSProperties;
  /** Defaults to the plate's canonical title. */
  title?: string;
  titleAccent?: ReactNode;
  titleJoiner?: string;
  /** Semantic content width; ignored when `rail` is set. */
  width: "read" | "index" | "wide";
}

/**
 * The plate owns the content width (one of three semantic stops), the
 * responsive page gutter, the page-enter animation, and — unless
 * `header="none"` — the shared `DiscPageHeader`, numbered from the taxonomy.
 *
 * The shell is a flex item of `main`, so its automatic minimum size is its
 * min-content width; `min-w-0` is what keeps one wide child (a nowrap filter
 * row, a long unbreakable token) from stretching the whole page frame past the
 * viewport instead of scrolling or wrapping inside it.
 */
export function PlateContent({
  width,
  plate,
  domain,
  header = "full",
  title,
  titleAccent,
  titleJoiner,
  accent,
  headerData,
  headerChildren,
  eyebrowEnd,
  figures,
  stackData,
  rail = false,
  bleed = false,
  style,
  children,
}: PlatePageProps) {
  const meta = PLATE_META[plate];
  const widthClass = rail ? "max-w-read rail:max-w-index" : WIDTH_CLASS[width];

  let headerNode: ReactNode = null;
  if (header === "collection") {
    headerNode = (
      <div className="pt-7 pb-5 sm:pt-10 sm:pb-7">
        <h1 className="font-display text-foreground text-[clamp(2.4rem,5vw,4rem)] leading-[1.08] font-normal tracking-[-0.035em]">
          {title ?? meta.title}
        </h1>
        {headerChildren}
      </div>
    );
  } else if (header !== "none") {
    const eyebrowStart =
      header === "compact" && domain ? (
        <>
          {meta.label}
          <span aria-hidden="true" className="mx-1.5">
            ·
          </span>
          <DomainLabel domain={domain} />
        </>
      ) : (
        VOLUME
      );
    headerNode = (
      <DiscPageHeader
        accent={accent}
        data={headerData}
        eyebrowEnd={eyebrowEnd ?? `${meta.label} · No. ${meta.number}`}
        eyebrowStart={eyebrowStart}
        figures={figures}
        stackData={stackData}
        title={title ?? meta.title}
        titleAccent={titleAccent}
        titleJoiner={titleJoiner}
        variant={header}
      >
        {headerChildren}
      </DiscPageHeader>
    );
  }

  if (bleed) {
    return (
      <div
        className={cn(
          "hw-page-enter mx-auto w-full min-w-0 overflow-x-clip",
          widthClass
        )}
        style={style}
      >
        {headerNode ? <div className="px-gutter">{headerNode}</div> : null}
        {children}
      </div>
    );
  }

  return (
    <div
      className={cn(
        "hw-page-enter px-gutter mx-auto w-full min-w-0 overflow-x-clip pb-20",
        widthClass
      )}
      style={style}
    >
      {headerNode}
      {children}
    </div>
  );
}

export function PlatePage({
  cover,
  lang,
  ...props
}: PlatePageProps & { cover?: ReactNode; lang?: string }) {
  return (
    <BlogShell lang={lang}>
      {cover}
      <PlateContent {...props} />
    </BlogShell>
  );
}
