import { ArrowRight02Icon, PlayCircleIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import Image from "next/image";

import { InternalLink } from "@/components/internal-link";
import { formatDateShort } from "@/utils/time";

import type { ReleaseEntry } from "./articles/service";

export function HomeCover({ issue }: { issue?: ReleaseEntry }) {
  return (
    <div className="px-gutter">
      <div className="border-border grid items-center gap-4 border-b py-5 md:grid-cols-2 md:gap-8 md:[@media(min-height:54rem)]:py-8">
        <div>
          {issue !== undefined && (
            <a
              className="text-muted-foreground hover:text-brand flex min-h-8 w-fit flex-wrap items-center gap-x-2 gap-y-1 font-mono text-xs tracking-[0.1em] uppercase no-underline sm:gap-x-3"
              href="#this-issue"
            >
              <span className="bg-brand h-px w-5 sm:w-8" />
              <span className="text-brand font-medium">Issue {issue.no}</span>
              <span aria-hidden="true">/</span>
              <time dateTime={issue.date}>{formatDateShort(issue.date)}</time>
            </a>
          )}
          <h1 className="font-display text-foreground mt-3 text-[clamp(2rem,12.6vw,4.75rem)] leading-[1.02] font-normal tracking-[-0.035em] text-balance md:text-[clamp(2.5rem,min(6.6vw,8.5svh),5rem)]">
            Field notes on{" "}
            <em className="text-brand block italic">AI in practice.</em>
          </h1>
          <p className="font-body text-muted-foreground mt-4 max-w-[24em] text-[clamp(1.08rem,1.55vw,1.31rem)] leading-[1.5] text-pretty">
            Howard Tai’s open notebook on AI agents, model behavior, and the
            research behind them.
          </p>
          <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-1 md:mt-6 lg:gap-x-6">
            <InternalLink
              className="group bg-foreground text-background font-body hover:bg-brand inline-flex min-h-12 items-center gap-2 rounded-full px-4 py-3 text-base font-medium no-underline transition-colors lg:gap-3 lg:px-5"
              href="/articles"
            >
              Browse articles
              <HugeiconsIcon
                aria-hidden="true"
                className="size-5 motion-safe:transition-transform group-hover:motion-safe:translate-x-1"
                icon={ArrowRight02Icon}
              />
            </InternalLink>
            <InternalLink
              aria-label="Watch the 30-second showreel →"
              className="font-body text-foreground hover:text-brand inline-flex min-h-12 items-center gap-2 text-base font-medium no-underline transition-colors"
              href="/showreel"
            >
              <HugeiconsIcon
                aria-hidden="true"
                className="size-6"
                icon={PlayCircleIcon}
              />
              <span className="hidden min-[381px]:inline">Watch showreel</span>
              <span className="min-[381px]:hidden">Showreel</span>
              <span
                aria-hidden="true"
                className="text-muted-foreground hidden font-mono text-xs lg:inline"
              >
                0:30
              </span>
            </InternalLink>
          </div>
        </div>
        <Image
          alt=""
          className="mx-auto h-auto w-[72%] max-w-[22rem] mix-blend-multiply md:w-full md:max-w-[clamp(26rem,60svh,34.5rem)] [html.dark_&]:mix-blend-screen [html.dark_&]:hue-rotate-180 [html.dark_&]:invert"
          fetchPriority="high"
          height={720}
          loading="eager"
          src="/field-notes.webp"
          unoptimized
          width={1080}
        />
      </div>
    </div>
  );
}
