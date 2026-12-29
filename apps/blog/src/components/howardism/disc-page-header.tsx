import { cn } from "@howardism/ui/lib/utils";
import type { ReactNode } from "react";

import { DataGrid } from "./data-grid";

interface DiscPageHeaderProps {
  /** Domain/kind tint for the compact top rule + title accent. */
  accent?: string;
  children?: ReactNode;
  data?: [string, ReactNode][];
  /** Right eyebrow content ("Plate · No.", or translation links). */
  eyebrowEnd: ReactNode;
  /** Left eyebrow content (volume, or the domain on the reader). */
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
              ? "border-b-border border-t-2 border-b pt-4 pb-4 sm:pt-6 sm:pb-6"
              : "border-border border-b border-dashed pt-5 pb-3 sm:pt-8 sm:pb-6"
          )}
          style={hasAccent ? { borderTopColor: accent } : undefined}
        >
          <div className="font-interface mb-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-3 text-[13px] sm:mb-4 sm:text-sm">
            <span
              className={cn(
                "inline-flex min-w-0 flex-wrap items-center font-semibold",
                hasAccent ? null : "text-foreground-subtle"
              )}
              style={
                hasAccent
                  ? {
                      color: `color-mix(in oklab, ${accent} 80%, var(--foreground))`,
                    }
                  : undefined
              }
            >
              {eyebrowStart}
            </span>
            <span className="text-muted-foreground inline-flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
              {eyebrowEnd}
            </span>
          </div>
          <h1 className="disc-compact-title font-display text-foreground m-0 text-[clamp(2rem,4vw,3rem)] leading-[1.12] font-normal tracking-[-0.035em] text-balance wrap-anywhere">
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
          {children ? <div className="mt-3 sm:mt-4">{children}</div> : null}
        </div>
      </section>
    );
  }

  return (
    <section className="hw-grain relative">
      <div className="border-foreground flex items-baseline justify-between border-b-[3px] border-double pb-3">
        <span className="text-muted-foreground font-mono text-xs tracking-[0.08em] uppercase">
          {eyebrowStart}
        </span>
        <span className="text-foreground-subtle font-mono text-xs tracking-[0.08em] uppercase">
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
