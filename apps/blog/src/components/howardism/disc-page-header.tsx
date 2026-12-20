import { cn } from "@howardism/ui/lib/utils";
import type { ReactNode } from "react";

import { DataGrid } from "./data-grid";

interface DiscPageHeaderProps {
  /** Domain/kind tint for the compact top rule + title accent. */
  accent?: string;
  children?: ReactNode;
  data?: [string, ReactNode][];
  /** Right eyebrow content ("Plate · No.", or reader badges + brand). */
  eyebrowEnd: ReactNode;
  /** Left eyebrow content (volume, or "Plate II · domain" on the reader). */
  eyebrowStart: ReactNode;
  /** Large figures rendered between the title and the DataGrid (full variant). */
  figures?: ReactNode;
  /** Stack the DataGrid label over value — for the narrow compact column. */
  stackData?: boolean;
  title: string;
  titleAccent?: ReactNode;
  titleJoiner?: string;
  /** "full" — masthead double-rule + large title; "compact" — reading/shelf. */
  variant?: "full" | "compact";
}

export function DiscPageHeader({
  variant = "full",
  eyebrowStart,
  eyebrowEnd,
  title,
  titleAccent,
  titleJoiner = " ",
  accent,
  data,
  stackData = false,
  figures,
  children,
}: DiscPageHeaderProps) {
  if (variant === "compact") {
    const hasAccent = Boolean(accent);
    return (
      <section className="hw-grain relative">
        <div
          className={cn(
            "disc-compact-frame",
            hasAccent
              ? "border-b-border border-t-[3px] border-b border-double pt-3 pb-3 sm:pt-2.5 sm:pb-10"
              : "border-border border-b border-dashed pt-5 pb-3 sm:pt-8 sm:pb-6"
          )}
          style={hasAccent ? { borderTopColor: accent } : undefined}
        >
          <div className="mb-2 flex flex-wrap items-center justify-between gap-x-2 gap-y-1 sm:mb-7 sm:items-baseline sm:gap-x-4 sm:gap-y-2">
            <span
              className={cn(
                "inline-flex min-w-0 flex-wrap items-center font-mono text-[10px] tracking-[0.06em] uppercase sm:text-[10.5px] sm:tracking-[0.22em]",
                hasAccent ? null : "text-foreground-subtle"
              )}
              style={hasAccent ? { color: accent } : undefined}
            >
              {eyebrowStart}
            </span>
            <span className="text-foreground-subtle inline-flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 font-mono text-[10px] tracking-[0.06em] uppercase sm:gap-2 sm:text-[10.5px] sm:tracking-[0.22em]">
              {eyebrowEnd}
            </span>
          </div>
          <h1 className="disc-compact-title font-display text-foreground m-0 text-[clamp(1.75rem,7.6vw,2rem)] leading-[1.14] font-normal tracking-[-0.022em] sm:text-[27px] sm:leading-[1.2] sm:tracking-[-0.015em]">
            {title}
            {titleAccent ? (
              <>
                {titleJoiner}
                <em
                  className="italic"
                  style={{ color: accent ?? "var(--brand)" }}
                >
                  {titleAccent}
                </em>
              </>
            ) : null}
          </h1>
          {data ? (
            <div className="mt-3 sm:mt-5">
              <DataGrid maxWidth={280} rows={data} stack={stackData} />
            </div>
          ) : null}
          {children ? <div className="mt-3 sm:mt-5">{children}</div> : null}
        </div>
      </section>
    );
  }

  return (
    <section className="hw-grain relative">
      <div className="border-foreground flex items-baseline justify-between border-b-[3px] border-double pb-3">
        <span className="text-muted-foreground font-mono text-[11px] tracking-[0.18em] uppercase">
          {eyebrowStart}
        </span>
        <span className="text-foreground-subtle font-mono text-[11px] tracking-[0.14em] uppercase">
          {eyebrowEnd}
        </span>
      </div>

      <div className="py-8">
        <h1 className="font-display text-foreground m-0 text-[clamp(40px,6vw,72px)] leading-[1.05] font-normal tracking-[-0.03em]">
          {title}
          {titleAccent ? titleJoiner : null}
          {titleAccent ? (
            <em className="text-brand italic">{titleAccent}</em>
          ) : null}
        </h1>
        {figures}
        {data ? (
          <div className="mt-7">
            <DataGrid rows={data} />
          </div>
        ) : null}
        {children}
      </div>
    </section>
  );
}
