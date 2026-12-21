"use client";

import { cn } from "@howardism/ui/lib/utils";
import {
  Progress,
  ProgressIndicator,
  ProgressTrack,
} from "@ui-sdk/react/progress";
import { memo, useMemo, useSyncExternalStore } from "react";

import type { ArticleHeading } from "@/app/(blog)/articles/service";
import type { ArticleScrollFrame } from "@/hooks/use-article-scroll";
import {
  createArticleScrollStore,
  findActiveHeadingIndex,
} from "@/hooks/use-article-scroll";

interface ReadingProgressProps {
  focusMode?: boolean;
  headings: ArticleHeading[];
}

interface TickPosition {
  id: string;
  isPast: boolean;
  offset: number;
}

interface ProgressSnapshot {
  generation: number;
  pastCount: number;
  progress: number;
  scrollable: number;
  ticks: readonly TickPosition[];
}

const INITIAL_PROGRESS: ProgressSnapshot = {
  generation: -1,
  pastCount: 0,
  progress: 0,
  scrollable: 0,
  ticks: [],
};

function buildTicks(
  frame: ArticleScrollFrame,
  pastCount: number
): readonly TickPosition[] {
  const { articleTop, headings, scrollable } = frame;
  const ticks: TickPosition[] = [];
  for (const [index, heading] of headings.entries()) {
    ticks.push({
      id: heading.id,
      isPast: index < pastCount,
      offset:
        scrollable > 0
          ? Math.min(1, Math.max(0, (heading.top - articleTop) / scrollable))
          : 0,
    });
  }
  return ticks;
}

function selectProgress(
  frame: ArticleScrollFrame | null,
  previous: ProgressSnapshot
): ProgressSnapshot {
  if (!frame) {
    return INITIAL_PROGRESS;
  }
  const { generation, progress, scrollable } = frame;
  const pastCount = findActiveHeadingIndex(frame) + 1;
  if (
    generation === previous.generation &&
    pastCount === previous.pastCount &&
    scrollable === previous.scrollable
  ) {
    return progress === previous.progress
      ? previous
      : { ...previous, progress };
  }
  return {
    generation,
    pastCount,
    progress,
    scrollable,
    ticks: buildTicks(frame, pastCount),
  };
}

/**
 * Memoised so a scroll tick that only moves the bar — the common case, since
 * tick offsets are document-space and `isPast` flips at most once per heading
 * per read — commits the bar width and nothing else.
 */
function TickRow({ ticks }: { ticks: readonly TickPosition[] }) {
  if (ticks.length === 0) {
    return null;
  }
  return (
    <div aria-hidden="true" className="absolute inset-0">
      {ticks.map((tick) => (
        <div
          className={
            tick.isPast
              ? "absolute top-0 h-full w-px bg-[var(--article-accent,var(--brand))]/30"
              : "bg-background/50 absolute top-0 h-full w-px"
          }
          key={tick.id}
          style={{ left: `${tick.offset * 100}%` }}
        />
      ))}
    </div>
  );
}

const TickLayer = memo(TickRow);

export function useReadingProgress(headings: ArticleHeading[]) {
  const store = useMemo(
    () =>
      createArticleScrollStore(
        headings.filter((heading) => heading.depth === 2).map(({ id }) => id),
        INITIAL_PROGRESS,
        selectProgress
      ),
    [headings]
  );
  return useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
    store.getServerSnapshot
  );
}

/**
 * Reading progress through the article body, rendered as the site bar's bottom
 * edge. Tracks scroll position relative to the page's `<article>` element so it
 * reflects body progress rather than whole-document scroll. H2 headings are
 * marked as ticks at their real offsets, filled in once scrolled past.
 */
export function ReadingProgress({
  focusMode = false,
  headings,
}: ReadingProgressProps) {
  const { progress, ticks } = useReadingProgress(headings);
  return (
    <Progress
      aria-label="Reading progress"
      className={cn(
        "pointer-events-none absolute inset-x-0 bottom-0 z-50 h-[3px] overflow-hidden",
        focusMode && "lg:pointer-fine:top-0 lg:pointer-fine:bottom-auto"
      )}
      data-appearance="editorial"
      value={progress * 100}
    >
      <ProgressTrack className="h-full" data-appearance="editorial">
        <ProgressIndicator
          className="h-full origin-left bg-[var(--article-accent,var(--brand))] supports-[scale:50%]:w-full! supports-[scale:50%]:[scale:var(--progress-value)_1]"
          data-appearance="editorial"
        />
        <TickLayer ticks={ticks} />
      </ProgressTrack>
    </Progress>
  );
}
