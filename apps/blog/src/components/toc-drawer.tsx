"use client";

import {
  Drawer,
  DrawerBackdrop,
  DrawerClose,
  DrawerContent,
  DrawerTitle,
  DrawerTrigger,
} from "@howardism/ui/components/drawer";
import {
  Cancel01Icon,
  LeftToRightListBulletIcon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { createDrawerController } from "@ui-sdk/react/drawer";
import type { ReactNode } from "react";
import { useCallback, useRef, useState } from "react";

import { ArticleToc } from "@/app/(blog)/articles/[slug]/article-toc";

import { useArticleNav } from "./article-nav-context";
import { PassageSources } from "./passage-sources";

function centerActiveHeading(active: HTMLAnchorElement | null) {
  const container = active?.closest<HTMLElement>("[data-toc-scroll]");
  if (container && active) {
    container.scrollTop +=
      active.getBoundingClientRect().top -
      container.getBoundingClientRect().top -
      (container.clientHeight - active.clientHeight) / 2;
  }
}

/**
 * Section navigation reachable from the site bar on article pages. Mirrors the
 * desktop rail's scroll-spy TOC, but always reachable while scrolling — and the
 * only TOC on viewports below the `rail:` breakpoint. Hidden when the article
 * has too few headings to navigate.
 */
export function TocDrawer({
  children,
  open: controlledOpen,
  onOpenChange,
}: {
  children?: ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
} = {}) {
  const nav = useArticleNav();
  const [controller] = useState(createDrawerController);
  const pendingId = useRef<string | null>(null);
  const navigate = useCallback(
    (id: string) => {
      pendingId.current = id;
      if (!controller.close()) {
        pendingId.current = null;
      }
    },
    [controller]
  );
  const handleOpenChangeComplete = useCallback((isOpen: boolean) => {
    if (isOpen) {
      return;
    }
    const id = pendingId.current;
    pendingId.current = null;
    if (!id) {
      return;
    }
    requestAnimationFrame(() => {
      const reducedMotion =
        window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ??
        false;
      document
        .getElementById(id)
        ?.scrollIntoView(
          reducedMotion
            ? { behavior: "instant", block: "start" }
            : { block: "start" }
        );
      history.pushState(null, "", `#${encodeURIComponent(id)}`);
    });
  }, []);

  if (!nav || nav.headings.length === 0) {
    return children ?? null;
  }

  return (
    <Drawer
      controller={controller}
      onOpenChange={onOpenChange}
      onOpenChangeComplete={handleOpenChangeComplete}
      open={controlledOpen}
      side="left"
    >
      {children ??
        (controlledOpen === undefined ? (
          <DrawerTrigger
            aria-label="On this page"
            className="text-muted-foreground hover:bg-accent hover:text-foreground flex size-[44px] shrink-0 items-center justify-center rounded-full transition-colors lg:pointer-fine:size-[36px]"
            data-appearance="editorial"
          >
            <HugeiconsIcon
              className="size-[18px] lg:pointer-fine:size-[16px]"
              icon={LeftToRightListBulletIcon}
            />
          </DrawerTrigger>
        ) : null)}
      <DrawerBackdrop />
      <DrawerContent
        className="h-full w-[min(85vw,18rem)] border-r"
        initialFocus="content"
      >
        <div className="flex items-center justify-between gap-3 pt-[max(1rem,env(safe-area-inset-top))] pr-[max(0.75rem,env(safe-area-inset-right))] pb-0 pl-[max(1rem,env(safe-area-inset-left))]">
          <DrawerTitle
            className="font-display text-foreground min-w-0 truncate text-lg font-medium tracking-[-0.015em]"
            data-appearance="editorial"
          >
            On this page
          </DrawerTitle>
          <DrawerClose
            aria-label="Close"
            className="hover:bg-muted hover:text-foreground focus-visible:ring-ring inline-flex size-[44px] shrink-0 items-center justify-center rounded-lg transition-colors focus-visible:ring-2 lg:pointer-fine:size-[28px]"
            data-appearance="editorial"
          >
            <HugeiconsIcon
              className="size-[18px] lg:pointer-fine:size-[16px]"
              icon={Cancel01Icon}
            />
          </DrawerClose>
        </div>
        <div
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain pr-[max(1rem,env(safe-area-inset-right))] pb-[max(1rem,env(safe-area-inset-bottom))] pl-[max(1rem,env(safe-area-inset-left))]"
          data-toc-scroll=""
        >
          <ArticleToc
            activeLinkRef={centerActiveHeading}
            headings={nav.headings}
            hideLabel
            onNavigate={navigate}
            surface="drawer"
          />
          <PassageSources
            chinese={nav.chinese}
            onNavigate={navigate}
            sources={nav.references}
          />
        </div>
      </DrawerContent>
    </Drawer>
  );
}
