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
            hasAccent
              ? "border-b-border border-t-[3px] border-b border-double pt-2.5 pb-10"
              : "border-border border-b border-dashed pt-8 pb-6"
          )}
          style={hasAccent ? { borderTopColor: accent } : undefined}
        >
          <div className="mb-7 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2">
            <span
              className={cn(
                "inline-flex items-center font-mono text-[10.5px] tracking-[0.22em] uppercase",
                hasAccent ? null : "text-foreground-subtle"
              )}
              style={hasAccent ? { color: accent } : undefined}
            >
              {eyebrowStart}
            </span>
            <span className="text-foreground-subtle inline-flex flex-wrap items-center gap-2 font-mono text-[10.5px] tracking-[0.22em] uppercase">
              {eyebrowEnd}
            </span>
          </div>
          <h1 className="font-display text-foreground m-0 text-[27px] leading-[1.2] font-normal tracking-[-0.015em]">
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
            <div className="mt-5">
              <DataGrid maxWidth={280} rows={data} stack={stackData} />
            </div>
          ) : null}
          {children ? <div className="mt-5">{children}</div> : null}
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
