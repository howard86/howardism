"use client";

import { useMemo, useSyncExternalStore } from "react";

import type { ArticleHeading } from "@/app/(blog)/articles/service";
import {
  createArticleScrollStore,
  findActiveHeadingIndex,
} from "@/hooks/use-article-scroll";

interface ArticleReadingState {
  activeSection: string | null;
  progress: number;
}

const INITIAL_READING_STATE: ArticleReadingState = {
  activeSection: null,
  progress: 0,
};

export function useArticleReadingState(headings: ArticleHeading[]) {
  const store = useMemo(() => {
    const h2Headings = headings.filter((heading) => heading.depth === 2);
    const h2Ids = h2Headings.map((heading) => heading.id);
    const textById = new Map(h2Headings.map(({ id, text }) => [id, text]));
    return createArticleScrollStore(
      h2Ids,
      INITIAL_READING_STATE,
      (frame, previous) => {
        if (!frame) {
          return INITIAL_READING_STATE;
        }
        const progress = Math.round(frame.progress * 100);
        const index = findActiveHeadingIndex(frame);
        const activeSection =
          index < 0 ? null : (textById.get(frame.headings[index].id) ?? null);
        return progress === previous.progress &&
          activeSection === previous.activeSection
          ? previous
          : { activeSection, progress };
      }
    );
  }, [headings]);

  return useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
    store.getServerSnapshot
  );
}

export function formatMinutesLeft(
  readingTime: number | undefined,
  progress: number
): string | null {
  if (readingTime === undefined || readingTime <= 0) {
    return null;
  }
  const remaining = readingTime * (1 - Math.min(1, Math.max(0, progress)));
  if (remaining > 0 && remaining < 1) {
    return "<1 min left";
  }
  const minutes = Math.ceil(remaining);
  if (minutes <= 0) {
    return null;
  }
  return `${minutes} min left`;
}
