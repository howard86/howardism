"use client";

import {
  Drawer,
  DrawerBackdrop,
  DrawerClose,
  DrawerContent,
  DrawerTitle,
  DrawerTrigger,
} from "@howardism/ui/components/drawer";
import { cn } from "@howardism/ui/lib/utils";
import {
  LeftToRightListBulletIcon,
  Menu01Icon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Button } from "@ui-sdk/react/button";
import { usePathname } from "next/navigation";
import type { Ref } from "react";
import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";

import type { ArticleHeading } from "@/app/(blog)/articles/service";
import { useArticleNav } from "@/components/article-nav-context";
import { ReadingProgress } from "@/components/howardism/reading-progress";
import { InternalLink } from "@/components/internal-link";
import { SearchTrigger } from "@/components/search/search-trigger";
import { TocDrawer } from "@/components/toc-drawer";
import { ReaderSettings } from "@/components/tweaks/reader-settings";
import { useTweaks } from "@/components/tweaks/tweaks-provider";
import {
  formatMinutesLeft,
  useArticleReadingState,
} from "@/hooks/use-article-reading-state";
import useHasScrolled from "@/hooks/use-has-scrolled";
import { useScrollDirection } from "@/hooks/use-scroll-direction";

import { Avatar } from "./avatar";
import { NAV_SECTION_KEYS, NavSection } from "./constants";

const LOCALE_PREFIX = /^\/zh-TW(?=\/|$)/u;
const FIRST_FOCUSABLE_SELECTOR = [
  'a[href]:not([tabindex="-1"])',
  "button:not([disabled])",
  'input:not([disabled]):not([type="hidden"])',
  "select:not([disabled])",
  "textarea:not([disabled])",
  "summary",
  '[tabindex]:not([tabindex="-1"]):not([disabled])',
].join(", ");

function shouldRevealChromeOnTab({
  active,
  header,
  main,
  shiftKey,
}: {
  active: Element | null;
  header: HTMLElement | null;
  main: HTMLElement | null;
  shiftKey: boolean;
}): boolean {
  if (active && header?.contains(active)) {
    if (active === header.querySelector('a[href="#main-content"]')) {
      return !shiftKey;
    }
    return shiftKey;
  }
  return Boolean(
    shiftKey && active === main?.querySelector(FIRST_FOCUSABLE_SELECTOR)
  );
}

export function isRouteActive(pathname: string | null, href: string): boolean {
  const normalizedPath = pathname?.replace(LOCALE_PREFIX, "") || "/";
  return (
    pathname !== null &&
    (normalizedPath === href ||
      (href !== "/" && normalizedPath.startsWith(href)))
  );
}

function NavLink({
  href,
  isActive,
  label,
}: {
  href: string;
  isActive: boolean;
  label: string;
}) {
  return (
    <InternalLink
      aria-current={isActive ? "page" : undefined}
      className="font-body text-muted-foreground hover:text-foreground aria-[current=page]:bg-brand/10 aria-[current=page]:text-brand inline-flex min-h-[44px] items-center rounded-full px-4 py-2 text-[0.9rem] font-medium transition-colors lg:pointer-fine:min-h-0"
      href={href}
    >
      {label}
    </InternalLink>
  );
}

function DesktopNav({ isCondensed }: { isCondensed: boolean }) {
  const pathname = usePathname();

  // Condensed, the pill sheds its own surface: the bar already has one.
  return (
    <nav
      aria-label="Primary"
      className={cn(
        "hidden gap-0.5 rounded-full @min-[38.37em]:flex",
        isCondensed ? "p-0" : "border-border bg-card shadow-paper border p-1.5"
      )}
    >
      {NAV_SECTION_KEYS.map((key) => (
        <NavLink
          href={NavSection[key]}
          isActive={isRouteActive(pathname, NavSection[key])}
          key={key}
          label={key}
        />
      ))}
    </nav>
  );
}

function MobileNav() {
  const pathname = usePathname();

  return (
    <div className="hidden @max-[38.37em]:block">
      <Drawer side="top">
        <DrawerTrigger
          aria-label="Menu"
          className="text-muted-foreground hover:bg-accent hover:text-foreground flex size-[44px] shrink-0 items-center justify-center rounded-full transition-colors"
          data-appearance="editorial"
        >
          <HugeiconsIcon className="size-[18px]" icon={Menu01Icon} />
        </DrawerTrigger>
        <DrawerBackdrop />
        <DrawerContent className="mx-auto mt-[max(1rem,env(safe-area-inset-top))] mb-[env(safe-area-inset-bottom)] max-h-[calc(100dvh_-_2rem_-_env(safe-area-inset-top)_-_env(safe-area-inset-bottom))] w-[calc(100%-2rem)] rounded-3xl border-b p-6 sm:p-8">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <DrawerClose
                data-appearance="editorial"
                render={<Avatar label="Home" size={44} />}
              />
              <div className="flex flex-col gap-px">
                <DrawerTitle
                  className="font-display text-foreground text-[15px] leading-none font-medium tracking-[-0.015em]"
                  data-appearance="editorial"
                >
                  Howardism
                </DrawerTitle>
              </div>
            </div>
            <DrawerClose
              className="border-border font-body inline-flex min-h-11 shrink-0 items-center rounded-full border px-4 text-sm"
              data-appearance="editorial"
            >
              Close
            </DrawerClose>
          </div>
          <nav
            aria-label="Mobile primary"
            className="mt-6 min-h-0 overflow-y-auto"
          >
            <ul className="border-border m-0 flex list-none flex-col gap-0 border-t p-0">
              {NAV_SECTION_KEYS.map((label) => {
                const href = NavSection[label];
                return (
                  <li className="border-border border-b" key={label}>
                    <DrawerClose
                      data-appearance="editorial"
                      render={
                        <InternalLink
                          aria-current={
                            isRouteActive(pathname, href) ? "page" : undefined
                          }
                          className="font-body text-foreground aria-[current=page]:bg-brand/10 aria-[current=page]:text-brand flex min-h-12 items-center justify-between rounded-lg px-2 text-[15px] transition-colors"
                          href={href}
                        />
                      }
                    >
                      <span>{label}</span>
                    </DrawerClose>
                  </li>
                );
              })}
            </ul>
          </nav>
        </DrawerContent>
      </Drawer>
    </div>
  );
}

function FocusPlate({
  exitRef,
  headings,
  onExit,
}: {
  exitRef: Ref<HTMLButtonElement>;
  headings: ArticleHeading[];
  onExit: () => void;
}) {
  const { activeSection, progress } = useArticleReadingState(headings);

  const progressPercent = progress;

  return (
    <div className="bg-background pointer-events-none relative z-40 pt-[env(safe-area-inset-top)] lg:pointer-fine:flex lg:pointer-fine:justify-center lg:pointer-fine:bg-transparent lg:pointer-fine:pt-[max(1rem,env(safe-area-inset-top))] lg:pointer-fine:pr-[max(0.5rem,env(safe-area-inset-right))] lg:pointer-fine:pb-2 lg:pointer-fine:pl-[max(0.5rem,env(safe-area-inset-left))]">
      <div className="border-border lg:pointer-fine:bg-card pointer-events-auto flex min-h-11 w-full min-w-0 items-center gap-1.5 border-b pr-[max(0.25rem,env(safe-area-inset-right))] pl-[max(0.75rem,env(safe-area-inset-left))] lg:pointer-fine:min-h-0 lg:pointer-fine:w-auto lg:pointer-fine:max-w-full lg:pointer-fine:gap-3 lg:pointer-fine:rounded-full lg:pointer-fine:border lg:pointer-fine:py-2.5 lg:pointer-fine:pr-5 lg:pointer-fine:pl-5 lg:pointer-fine:shadow-lg">
        <div
          aria-hidden="true"
          className="text-foreground-subtle flex min-w-0 flex-1 items-center gap-[6px] font-mono text-xs tracking-[0.02em] lg:pointer-fine:flex-none lg:pointer-fine:gap-[8px] lg:pointer-fine:text-[11px]"
        >
          <span className={cn("shrink-0", activeSection && "hidden sm:inline")}>
            Reading
          </span>
          {activeSection ? (
            <>
              <span
                className={cn("shrink-0", activeSection && "hidden sm:inline")}
              >
                ·
              </span>
              <span className="min-w-0 truncate sm:max-w-[200px]">
                {activeSection}
              </span>
              <span className="shrink-0">·</span>
            </>
          ) : (
            <span className="shrink-0">·</span>
          )}
          <span className="shrink-0 tabular-nums">{progressPercent}%</span>
        </div>
        <TocDrawer />
        <Button
          aria-label="Exit focus mode"
          className="text-foreground-subtle hover:bg-accent hover:text-foreground flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-full px-[12px] py-[8px] font-mono text-xs font-medium transition-colors duration-[120ms] motion-reduce:transition-none lg:pointer-fine:min-h-[24px] lg:pointer-fine:min-w-[24px] lg:pointer-fine:px-[10px] lg:pointer-fine:py-[4px] lg:pointer-fine:text-[10px]"
          data-appearance="editorial"
          onClick={onExit}
          ref={exitRef}
          title="Exit focus mode"
          type="button"
        >
          EXIT
        </Button>
      </div>
    </div>
  );
}

function RunningHead({
  headings,
  readingTime,
}: {
  headings: ArticleHeading[];
  readingTime?: number;
}) {
  const { activeSection, progress } = useArticleReadingState(headings);
  const timeLeft = formatMinutesLeft(readingTime, progress / 100);
  if (headings.length === 0) {
    return (
      <div
        aria-hidden="true"
        className="rail:hidden border-border bg-background text-foreground-subtle flex h-[44px] items-center justify-center gap-[8px] border-t px-[12px] font-mono text-xs lg:pointer-fine:h-[28px] lg:pointer-fine:px-[16px] lg:pointer-fine:text-[11px]"
      >
        {timeLeft ? (
          <span className="shrink-0 whitespace-nowrap tabular-nums">
            {timeLeft}
          </span>
        ) : null}
      </div>
    );
  }
  return (
    <DrawerTrigger
      aria-label={activeSection ? `Contents: ${activeSection}` : "Contents"}
      className="rail:hidden border-border bg-background text-foreground-subtle active:bg-accent/50 @container flex h-[44px] w-full min-w-0 items-center justify-center gap-[6px] border-t px-[12px] font-mono text-xs lg:pointer-fine:h-[28px] lg:pointer-fine:gap-[8px] lg:pointer-fine:px-[16px] lg:pointer-fine:text-[11px]"
      data-appearance="editorial"
      data-running-head=""
    >
      <HugeiconsIcon
        aria-hidden="true"
        className="size-[18px] shrink-0 lg:pointer-fine:size-4"
        icon={LeftToRightListBulletIcon}
      />
      <span
        className={cn(
          activeSection ? "shrink-0 @max-[19em]:hidden" : "min-w-0 truncate"
        )}
      >
        Contents
      </span>
      {activeSection ? (
        <>
          <span aria-hidden="true" className="shrink-0 @max-[19em]:hidden">
            ·
          </span>
          <span className="min-w-0 truncate lg:pointer-fine:max-w-[min(65vw,384px)]">
            {activeSection}
          </span>
        </>
      ) : null}
      {timeLeft ? (
        <>
          <span aria-hidden="true" className="shrink-0">
            ·
          </span>
          <span className="shrink-0 whitespace-nowrap tabular-nums">
            {timeLeft}
          </span>
        </>
      ) : null}
    </DrawerTrigger>
  );
}

/**
 * Shared, context-aware top bar. Owns route nav + theme on every page, and
 * on article pages gains reader controls (TOC, find, reader settings) plus the
 * reading-progress bar rendered as its bottom edge. Condenses to a 48px bar on
 * scroll; on article pages it slides away while scrolling down, leaving the
 * progress edge (and, below the rail breakpoint, the running head). In focus
 * mode the chrome collapses to the focus plate instead.
 */
export function SiteBar() {
  const isScrolled = useHasScrolled({ offsetPx: 80 });
  const articleNav = useArticleNav();
  const isArticle = articleNav !== null;
  const { state, setFocusMode } = useTweaks();
  const chromeRef = useRef<HTMLDivElement>(null);
  const exitRef = useRef<HTMLButtonElement>(null);
  const focusEntryRequested = useRef(false);
  const hiddenOnScrollRef = useRef(false);
  const [isChromeFocused, setIsChromeFocused] = useState(false);
  // focusMode is persisted, so scope it to article pages: elsewhere there is no
  // running head to carry EXIT, and collapsed chrome would be a dead end.
  const isFocusMode = isArticle && state.focusMode;
  const scrollDirection = useScrollDirection(isArticle, isFocusMode);
  const isHiddenOnScroll =
    isArticle && !isFocusMode && scrollDirection === "down" && !isChromeFocused;
  const exitFocusMode = useCallback(() => setFocusMode(false), [setFocusMode]);
  const requestFocusEntry = useCallback(() => {
    focusEntryRequested.current = true;
  }, []);
  // Keyboard focus pins the bar while focus stays within the header, so
  // focused controls are never stranded off-screen, including after leaving
  // focus mode. Pointer focus never pins, and pointer/touch interaction
  // outside the chrome releases the pin so scrolling can hide the bar.
  useLayoutEffect(() => {
    hiddenOnScrollRef.current = isHiddenOnScroll;
  }, [isHiddenOnScroll]);
  useLayoutEffect(() => {
    const node = chromeRef.current;
    if (!node) {
      return;
    }
    const { ownerDocument } = node;
    const header = node.closest("header");
    const main = ownerDocument.getElementById("main-content");
    let lastFocusWasPointer = false;
    const revealBeforeFocus = () => {
      flushSync(() => setIsChromeFocused(true));
    };
    const handlePointerDown = (event: PointerEvent) => {
      lastFocusWasPointer = true;
      if (!(event.target instanceof Node && node.contains(event.target))) {
        setIsChromeFocused(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      lastFocusWasPointer = false;
      if (
        event.key === "Tab" &&
        hiddenOnScrollRef.current &&
        shouldRevealChromeOnTab({
          active: ownerDocument.activeElement,
          header,
          main,
          shiftKey: event.shiftKey,
        })
      ) {
        revealBeforeFocus();
      }
    };
    const handleFocusIn = (event: FocusEvent) => {
      const { target } = event;
      if (!(target instanceof Node)) {
        return;
      }
      if (header?.contains(target)) {
        if (!lastFocusWasPointer) {
          setIsChromeFocused(true);
        }
      } else {
        setIsChromeFocused(false);
      }
    };
    const handleFocusOut = (event: FocusEvent) => {
      const { relatedTarget } = event;
      if (!(relatedTarget instanceof Node && header?.contains(relatedTarget))) {
        setIsChromeFocused(false);
      }
    };
    node.addEventListener("focusout", handleFocusOut);
    ownerDocument.addEventListener("pointerdown", handlePointerDown, true);
    ownerDocument.addEventListener("keydown", handleKeyDown, true);
    ownerDocument.addEventListener("focusin", handleFocusIn);
    return () => {
      node.removeEventListener("focusout", handleFocusOut);
      ownerDocument.removeEventListener("pointerdown", handlePointerDown, true);
      ownerDocument.removeEventListener("keydown", handleKeyDown, true);
      ownerDocument.removeEventListener("focusin", handleFocusIn);
    };
  }, []);
  // User-initiated focus-mode entry hands focus to the visible Exit control
  // after the closing popover returns focus. Persisted focus mode or deep
  // links never set focusEntryRequested.
  useLayoutEffect(() => {
    if (!(isFocusMode && focusEntryRequested.current)) {
      return;
    }
    focusEntryRequested.current = false;
    const frame = requestAnimationFrame(() => {
      exitRef.current?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [isFocusMode]);

  let chromeClass = "py-[4px] opacity-100 lg:pointer-fine:py-[16px]";
  if (isFocusMode) {
    chromeClass = "pointer-events-none h-0 overflow-hidden py-0 opacity-0";
  } else if (isScrolled) {
    chromeClass = "h-[48px] py-0 opacity-100";
  }

  return (
    <header
      className={cn(
        "sticky top-0 z-50 duration-200 motion-reduce:transition-none",
        isChromeFocused && !isFocusMode
          ? "transition-none"
          : "transition-[top,color,background-color,border-color]",
        isFocusMode && "pointer-events-none",
        // Slide the 48px bar off: below the rail breakpoint the running head
        // stays; above it, a 3px sliver keeps the progress edge in view.
        // Keyboard focus inside the header temporarily cancels the hidden
        // offset with a non-animated translation, so Chrome sees the focused
        // control on screen before scrolling to it; once focus lands, the
        // existing focus handler pins the header normally.
        isHiddenOnScroll &&
          "rail:top-[-45px] max-rail:top-[-48px] rail:[&:has(:focus-visible)]:translate-y-[45px] max-rail:[&:has(:focus-visible)]:translate-y-[48px] duration-[120ms] [&:has(:focus-visible)]:transition-none",
        // Opaque rather than translucent + backdrop-blur: the blur re-rasterised
        // the sticky bar on every scrolled frame.
        isScrolled && !isFocusMode && "border-border bg-background border-b"
      )}
    >
      <div className="max-w-wide px-gutter relative mx-auto w-full">
        <a
          className="focus:bg-card focus:text-foreground focus:shadow-paper sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[60] focus:rounded-full focus:px-4 focus:py-2"
          href="#main-content"
        >
          Skip to content
        </a>
        <div className="@container">
          <div
            className={cn(
              "flex items-center gap-[8px] sm:gap-[12px]",
              chromeClass,
              isHiddenOnScroll &&
                "pointer-events-none opacity-0 [header:has(:focus-visible)_&]:pointer-events-auto [header:has(:focus-visible)_&]:opacity-100"
            )}
            inert={isFocusMode}
            ref={chromeRef}
          >
            {/* Wordmark + avatar pill */}
            <div className="flex min-w-0 flex-1 items-center gap-[12px]">
              <Avatar
                className={cn(
                  "[&>span]:bg-brand [&>span]:text-card size-[44px]! shrink-0 overflow-visible rounded-full bg-transparent [&>span]:flex [&>span]:items-center [&>span]:justify-center [&>span]:rounded-full",
                  isScrolled
                    ? "-mx-[7px] -my-[7px] [&>span]:size-[30px]"
                    : "-m-[4px] [&>span]:size-[36px]"
                )}
                size={isScrolled ? 30 : 36}
              />
              <div
                className={cn(
                  "min-w-0 flex-col gap-px @max-[14em]:hidden",
                  isArticle ? "hidden sm:flex" : "flex"
                )}
              >
                <span className="font-display text-foreground text-[15px] leading-none font-medium tracking-[-0.015em]">
                  Howardism
                </span>
              </div>
            </div>

            {/* Nav */}
            <DesktopNav isCondensed={isScrolled} />

            <SearchTrigger />
            <ReaderSettings onFocusModeEntry={requestFocusEntry} />
            <MobileNav />
          </div>
        </div>
      </div>

      {isArticle && !isFocusMode && (
        <TocDrawer>
          <RunningHead
            headings={articleNav.headings}
            readingTime={articleNav.readingTime}
          />
        </TocDrawer>
      )}

      {isArticle && (
        <ReadingProgress
          focusMode={isFocusMode}
          headings={articleNav.headings}
        />
      )}

      {isFocusMode ? (
        <FocusPlate
          exitRef={exitRef}
          headings={articleNav.headings}
          onExit={exitFocusMode}
        />
      ) : null}
    </header>
  );
}
