import { ArrowRight02Icon, PlayCircleIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import "./home-cover.css";

import { InternalLink } from "@/components/internal-link";
import { formatDateShort } from "@/utils/time";

import type { ReleaseEntry } from "./articles/service";

export function HomeCover({ issue }: { issue?: ReleaseEntry }) {
  return (
    <div className="home-cover border-border relative isolate border-b">
      <div className="max-w-wide px-gutter mx-auto flex h-full w-full items-center">
        <div className="min-w-0">
          {issue !== undefined && (
            <a
              className="text-muted-foreground hover:text-brand mb-2 flex min-h-7 w-fit flex-wrap items-center gap-x-3 gap-y-1 font-mono text-xs tracking-[0.08em] uppercase no-underline pointer-coarse:min-h-11"
              href="#this-issue"
            >
              <span className="bg-brand h-px w-5 sm:w-8" />
              <span className="text-brand font-medium">Issue {issue.no}</span>
              <span aria-hidden="true">/</span>
              <time dateTime={issue.date}>{formatDateShort(issue.date)}</time>
            </a>
          )}
          <h1 className="font-display text-foreground text-[clamp(2.25rem,13.1vw,4.5rem)] leading-[1.02] font-normal tracking-[-0.034em] md:text-[clamp(3.5rem,6.45vw,5.65rem)]">
            Field notes on{" "}
            <em className="text-brand block font-[family-name:var(--font-display-italic)] italic">
              AI in practice.
            </em>
          </h1>
          <p className="font-body text-muted-foreground mt-4 max-w-[23em] text-[clamp(1.125rem,1.6vw,1.375rem)] leading-[1.45] text-pretty md:max-w-[min(23em,43vw)]">
            Howard Tai’s open notebook on AI agents, model behavior, and applied
            research.
          </p>
          <div className="font-interface mt-5 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm font-semibold max-[360px]:gap-x-2 max-[360px]:text-[13px] sm:gap-x-6 md:mt-6 lg:text-[15px]">
            <InternalLink
              className="group bg-foreground text-background hover:bg-brand inline-flex min-h-12 items-center gap-2 rounded-lg px-4 py-3 no-underline transition-colors max-[360px]:px-3 lg:gap-4 lg:px-5"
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
              className="text-foreground hover:text-brand inline-flex min-h-12 items-center gap-2 no-underline transition-colors"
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
                className="text-muted-foreground hidden font-mono text-xs font-normal lg:inline"
              >
                0:30
              </span>
            </InternalLink>
          </div>
        </div>
      </div>
    </div>
  );
}
