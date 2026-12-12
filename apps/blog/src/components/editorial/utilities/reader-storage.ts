import {
  MIN_RECORD_PCT,
  perSlugKey,
  recordProgress,
} from "@/lib/reading-store";
import { isInProgress } from "@/lib/shelf-view";
import { throttle } from "@/utils/throttle";

interface SavedPosition {
  headingId: string;
  pct: number;
}

function readPosition(key: string): SavedPosition | null {
  try {
    const position = JSON.parse(
      localStorage.getItem(key) ?? "null"
    ) as Partial<SavedPosition> | null;
    if (
      typeof position?.headingId === "string" &&
      typeof position.pct === "number" &&
      position.pct >= MIN_RECORD_PCT &&
      isInProgress(position.pct)
    ) {
      return { headingId: position.headingId, pct: position.pct };
    }
  } catch {
    return null;
  }
  return null;
}

export function trackEssayProgress(article: HTMLElement, readingKey: string) {
  const header = article.closest(".journal")?.querySelector(".journal-header");
  const sections = [...article.querySelectorAll<HTMLElement>("section[id]")];
  const [firstSection] = sections;
  if (!firstSection) {
    return;
  }

  const storageKey = perSlugKey(readingKey);
  const position = readPosition(storageKey);
  const saved = sections.find(({ id }) => id === position?.headingId);
  let restore: number | undefined;
  let restoredScrollY: number | undefined;
  if (saved && !window.location.hash) {
    restore = window.requestAnimationFrame(() => {
      if (!window.location.hash) {
        saved.scrollIntoView({ behavior: "instant", block: "start" });
        // The scroll event may arrive after this callback has finished.
        restoredScrollY = window.scrollY;
      }
      restore = undefined;
    });
  }

  let pending = false;
  function persistPosition() {
    pending = false;
    const { height, top } = article.getBoundingClientRect();
    const offset =
      Math.ceil(header?.getBoundingClientRect().height ?? 0) +
      (article.closest(".er-reader")?.querySelector<HTMLElement>(".er-mobile")
        ?.offsetHeight ?? 0);
    const distance = height - window.innerHeight + offset;
    const progress =
      distance > 0 ? (offset - top) / distance : Number(top <= offset);
    const pct = Math.min(1, progress);
    if (height <= 0 || pct < MIN_RECORD_PCT) {
      return;
    }
    const scrollMargin = Number.parseFloat(
      window.getComputedStyle(firstSection).scrollMarginBlockStart
    );
    const readingLine = (scrollMargin || offset + 32) + 1;
    const section =
      sections.findLast(
        (item) => item.getBoundingClientRect().top <= readingLine
      ) ?? firstSection;
    recordProgress(readingKey, pct, section.id);
  }

  const persist = throttle(persistPosition, 2000);
  function onScroll() {
    if (restore !== undefined || window.scrollY === restoredScrollY) {
      return;
    }
    restoredScrollY = undefined;
    pending = true;
    persist();
  }
  function flush() {
    persist.cancel();
    if (pending && article.isConnected) {
      persistPosition();
    }
  }
  function flushIfHidden() {
    if (document.visibilityState === "hidden") {
      flush();
    }
  }

  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("pagehide", flush);
  document.addEventListener("visibilitychange", flushIfHidden);
  return () => {
    window.removeEventListener("scroll", onScroll);
    window.removeEventListener("pagehide", flush);
    document.removeEventListener("visibilitychange", flushIfHidden);
    flush();
    if (restore !== undefined) {
      window.cancelAnimationFrame(restore);
    }
  };
}
