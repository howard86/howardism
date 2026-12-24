/**
 * Coming back to a history entry whose URL has a fragment, from another
 * page, Chrome scrolls to the fragment again and drops the place the reader
 * had scrolled on to (an entry without a fragment comes back where it was
 * left). This puts the reader back there.
 *
 * It needs the Navigation API to tell history entries and kinds of move
 * apart, and does nothing without it.
 */

interface HistoryEntry {
  key: string;
  url: string | null;
}

interface EntryChange extends Event {
  from: HistoryEntry;
  navigationType: string | null;
}

interface NavigationLike extends EventTarget {
  currentEntry: HistoryEntry | null;
}

interface Place {
  /** The page's full height then; a different one means a different layout. */
  height: number;
  top: number;
}

/** Where the reader last was on each fragment entry, by entry key. */
const places = new Map<string, Place>();

/** How long a place is held against the browser's own scroll. */
const HOLD_MS = 1000;
/**
 * Heights this close count as the same layout. The site bar hides as the
 * reader scrolls down and takes its own height off the page.
 */
const SAME_LAYOUT_PX = 64;
/** What a reader does to move on; any of these ends a hold. */
const TAKEOVERS = [
  "wheel",
  "touchstart",
  "keydown",
  "pointerdown",
  "click",
] as const;

let release: (() => void) | null = null;

function getNavigation() {
  return (
    (window as unknown as { navigation?: NavigationLike }).navigation ?? null
  );
}

function pageHeight() {
  return document.documentElement.scrollHeight;
}

function notePlace() {
  const key = getNavigation()?.currentEntry?.key;
  if (key && window.location.hash) {
    places.set(key, { height: pageHeight(), top: window.scrollY });
  }
}

/**
 * Keeps the page at `place` while the browser scrolls to the fragment, until
 * the reader takes over, the layout turns out to differ, or the scroll has
 * had time to finish.
 */
function hold(place: Place) {
  let frame = 0;
  const keep = () => {
    const grown = pageHeight() - place.height;
    if (grown > SAME_LAYOUT_PX) {
      // Not the page as it was left: the place would point somewhere else.
      stop();
      return;
    }
    if (grown < -SAME_LAYOUT_PX) {
      // Shorter: a list that is still arriving, or a part now folded. Look
      // again at the next frame; a folded part just runs the time out.
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(keep);
      return;
    }
    if (Math.abs(window.scrollY - place.top) > 1) {
      window.scrollTo({ top: place.top, behavior: "instant" });
    }
  };
  const stop = () => {
    window.removeEventListener("scroll", keep);
    for (const takeover of TAKEOVERS) {
      window.removeEventListener(takeover, stop, true);
    }
    clearTimeout(timer);
    cancelAnimationFrame(frame);
    release = null;
  };
  window.addEventListener("scroll", keep, { passive: true });
  for (const takeover of TAKEOVERS) {
    window.addEventListener(takeover, stop, { capture: true, passive: true });
  }
  const timer = setTimeout(() => {
    keep();
    release?.();
  }, HOLD_MS);
  // The page being returned to is on screen by the next frame.
  frame = requestAnimationFrame(keep);
  release = stop;
}

function isThisPage(url: string | null) {
  if (url === null) {
    return false;
  }
  const { pathname, search } = new URL(url);
  return (
    pathname === window.location.pathname && search === window.location.search
  );
}

function onEntryChange(event: Event) {
  const { from, navigationType } = event as EntryChange;
  // Not the reader moving: the router rewrites an entry's state right after
  // coming back to it, and a click on the fragment already in the URL, which
  // has to scroll to it, replaces the entry too.
  if (navigationType === "replace") {
    return;
  }
  release?.();
  // Only an entry the reader has been on has a place, so this is a return.
  const key = getNavigation()?.currentEntry?.key;
  const place = key ? places.get(key) : undefined;
  // Between entries of one page the browser returns to the right place.
  if (place && !isThisPage(from.url)) {
    hold(place);
  }
}

/** Starts noting and restoring places; returns the function that stops it. */
export function watchPlaces() {
  const navigation = getNavigation();
  if (!navigation) {
    return () => undefined;
  }
  window.addEventListener("scroll", notePlace, { passive: true });
  navigation.addEventListener("currententrychange", onEntryChange);
  return () => {
    window.removeEventListener("scroll", notePlace);
    navigation.removeEventListener("currententrychange", onEntryChange);
    release?.();
  };
}
