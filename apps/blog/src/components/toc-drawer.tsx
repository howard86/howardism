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
      document.getElementById(id)?.scrollIntoView({ block: "start" });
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
            className="text-muted-foreground hover:bg-accent hover:text-foreground flex size-9 items-center justify-center rounded-full transition-colors"
            data-appearance="editorial"
          >
            <HugeiconsIcon
              className="size-4"
              icon={LeftToRightListBulletIcon}
            />
          </DrawerTrigger>
        ) : null)}
      <DrawerBackdrop />
      <DrawerContent
        className="h-full w-3/4 max-w-72 border-r"
        initialFocus="content"
      >
        <div className="p-4">
          <DrawerTitle
            className="font-display text-foreground text-lg font-medium tracking-[-0.015em]"
            data-appearance="editorial"
          >
            On this page
          </DrawerTitle>
          <DrawerClose
            aria-label="Close"
            className="hover:bg-muted hover:text-foreground focus-visible:ring-ring absolute top-3 right-3 inline-flex size-7 items-center justify-center rounded-lg transition-colors focus-visible:ring-2"
            data-appearance="editorial"
          >
            <HugeiconsIcon className="size-4" icon={Cancel01Icon} />
          </DrawerClose>
        </div>
        <div
          className="min-h-0 flex-1 overflow-y-auto px-4 pb-4"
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
