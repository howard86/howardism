"use client";

import { Button } from "@ui-sdk/react/button";
import { useMemo, useSyncExternalStore } from "react";
import type { ArticleScrollFrame } from "@/hooks/use-article-scroll";
import {
  findActiveHeadingIndex,
  subscribeToArticleScroll,
} from "@/hooks/use-article-scroll";
import { perSlugKey, recordProgress } from "@/lib/reading-store";
import { throttle } from "@/utils/throttle";

import type { ArticleHeading } from "../service";

const MIN_PCT = 0.25; // below this, "resume" isn't worth offering
const MAX_PCT = 0.9; // above this, the reader has effectively finished
const PERSIST_THROTTLE_MS = 2000;

function prefersReducedMotion(): boolean {
  return (
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false
  );
}

interface SavedProgress {
  headingId: string;
  pct: number;
}

function readSaved(slug: string): SavedProgress | null {
  try {
    const raw = localStorage.getItem(perSlugKey(slug));
    if (!raw) {
      return null;
    }
    const parsed = JSON.parse(raw) as Partial<SavedProgress>;
    if (
      typeof parsed.headingId !== "string" ||
      typeof parsed.pct !== "number"
    ) {
      return null;
    }
    return { headingId: parsed.headingId, pct: parsed.pct };
  } catch {
    return null;
  }
}

interface ResumeReadingProps {
  headings: ArticleHeading[];
  slug: string;
}

function getOffer(slug: string, sectionIds: readonly string[]) {
  const saved = sectionIds.length >= 2 ? readSaved(slug) : null;
  if (
    !saved ||
    saved.pct < MIN_PCT ||
    saved.pct > MAX_PCT ||
    !sectionIds.includes(saved.headingId) ||
    !document.getElementById(saved.headingId)
  ) {
    return null;
  }
  return saved;
}

function createResumeController(slug: string, sectionIds: readonly string[]) {
  let resume: SavedProgress | null = null;
  let notify: (() => void) | null = null;

  const dismiss = () => {
    if (resume) {
      resume = null;
      notify?.();
    }
  };

  const subscribe = (onChange: () => void) => {
    const initialScrollY = window.scrollY;
    resume = getOffer(slug, sectionIds);
    notify = onChange;
    let frame: ArticleScrollFrame | null = null;
    const unsubscribeScroll = subscribeToArticleScroll(sectionIds, (next) => {
      frame = next;
    });

    const persistNow = () => {
      const { scrollY, innerHeight } = window;
      const scrollable = document.documentElement.scrollHeight - innerHeight;
      if (scrollable <= 0 || scrollY <= 0) {
        return;
      }
      const pct = Math.min(1, scrollY / scrollable);
      // Remember this read on the Shelf once it crosses the resume threshold.
      recordProgress(slug, pct);
      const index = frame ? findActiveHeadingIndex({ ...frame, scrollY }) : -1;
      const headingId =
        index >= 0 && frame ? frame.headings[index].id : sectionIds[0];
      if (!headingId) {
        return;
      }
      try {
        localStorage.setItem(
          perSlugKey(slug),
          JSON.stringify({ headingId, pct })
        );
      } catch {
        // ignore storage errors (quota / private mode)
      }
    };
    const persist = throttle(persistNow, PERSIST_THROTTLE_MS);
    const onScroll = () => {
      if (Math.abs(window.scrollY - initialScrollY) > window.innerHeight) {
        dismiss();
      }
      persist();
    };
    const flush = () => {
      persist.cancel();
      persistNow();
    };
    const flushIfHidden = () => {
      if (document.visibilityState === "hidden") {
        flush();
      }
    };

    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", flushIfHidden);
    return () => {
      notify = null;
      persist.cancel();
      unsubscribeScroll();
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", flushIfHidden);
    };
  };

  const jump = () => {
    if (resume) {
      document.getElementById(resume.headingId)?.scrollIntoView({
        behavior: prefersReducedMotion() ? "instant" : "smooth",
        block: "start",
      });
    }
    dismiss();
  };

  return { dismiss, getSnapshot: () => resume, jump, subscribe };
}

const getServerSnapshot = () => null;

/**
 * Offers a dismissible "Resume ↓" chip when reopening an article left partway
 * through. Persists the last-passed heading id so the anchor survives a rebuild.
 */
export function ResumeReading({ headings, slug }: ResumeReadingProps) {
  const controller = useMemo(
    () =>
      createResumeController(
        slug,
        headings.filter(({ depth }) => depth === 2).map(({ id }) => id)
      ),
    [headings, slug]
  );
  const resume = useSyncExternalStore(
    controller.subscribe,
    controller.getSnapshot,
    getServerSnapshot
  );

  if (!resume) {
    return null;
  }

  return (
    <div
      className="pointer-events-none fixed right-[max(1.25rem,env(safe-area-inset-right))] bottom-[max(1.25rem,env(safe-area-inset-bottom))] left-[max(1.25rem,env(safe-area-inset-left))] z-40 flex justify-end"
      data-reader-overlay=""
    >
      <div className="bg-card shadow-paper-lg pointer-events-auto flex max-w-full items-center gap-0.5 rounded-full border border-[var(--article-accent,var(--brand))] px-1 py-0.5 lg:pointer-fine:py-1">
        <Button
          className="hover:text-foreground min-h-11 rounded-full px-3 py-2 font-mono text-xs tracking-[0.16em] whitespace-nowrap text-[var(--article-accent,var(--brand))] uppercase transition-colors lg:pointer-fine:min-h-0 lg:pointer-fine:py-1.5 lg:pointer-fine:text-[11px]"
          data-appearance="editorial"
          onClick={controller.jump}
        >
          Resume · {Math.round(resume.pct * 100)}%{" "}
          <span aria-hidden="true">↓</span>
        </Button>
        <Button
          aria-label="Dismiss resume"
          className="text-foreground-subtle hover:text-foreground flex size-11 shrink-0 items-center justify-center rounded-full transition-colors lg:pointer-fine:size-6"
          data-appearance="editorial"
          onClick={controller.dismiss}
        >
          <span aria-hidden="true">×</span>
        </Button>
      </div>
    </div>
  );
}
