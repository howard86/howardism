"use client";

import { cn } from "@howardism/ui/lib/utils";
import type { Ref } from "react";
import { useMemo, useSyncExternalStore } from "react";

import useScrollSpy from "@/hooks/use-scroll-spy";

import type { ArticleHeading } from "../service";

interface ArticleTocProps {
  activeLinkRef?: Ref<HTMLAnchorElement>;
  headings: ArticleHeading[];
  hideLabel?: boolean;
  onNavigate?: (id: string) => void;
  surface?: "rail" | "drawer";
}

function createRailMediaStore() {
  let media: MediaQueryList | undefined;
  const getMedia = () => {
    media ??= window.matchMedia("(min-width: 80rem)");
    return media;
  };
  return {
    getServerSnapshot: () => false,
    getSnapshot: () => getMedia().matches,
    subscribe(notify: () => void) {
      const query = getMedia();
      query.addEventListener("change", notify);
      return () => query.removeEventListener("change", notify);
    },
  };
}

export function ArticleToc({
  activeLinkRef,
  headings,
  hideLabel = false,
  onNavigate,
  surface = "rail",
}: ArticleTocProps) {
  const sectionIds = useMemo(() => headings.map((h) => h.id), [headings]);
  const rail = useMemo(createRailMediaStore, []);
  const railMatches = useSyncExternalStore(
    rail.subscribe,
    rail.getSnapshot,
    rail.getServerSnapshot
  );
  const minimumHeadings = surface === "drawer" ? 1 : 2;
  const activeId = useScrollSpy({
    defaultSectionId: sectionIds[0] ?? null,
    enabled:
      headings.length >= minimumHeadings &&
      (surface === "drawer" || railMatches),
    sectionIds,
  });

  // The rail stays quiet for a single entry (no navigation value), while a
  // deliberately opened drawer lists even one useful heading.
  if (headings.length < minimumHeadings) {
    return null;
  }

  return (
    <nav
      aria-label="On this page"
      className="font-interface text-[13px] leading-[1.45]"
    >
      {!hideLabel && (
        <div className="text-muted-foreground mb-4 text-sm font-semibold">
          On this page
        </div>
      )}
      <ol className="m-0 flex list-none flex-col gap-2 pl-0">
        {headings.map((heading) => {
          const isActive = activeId === heading.id;
          return (
            <li
              className={cn(
                "min-w-0 border-l-2 border-transparent pl-3 leading-[1.4] transition-colors",
                heading.depth === 3 && "pl-6",
                isActive && "text-foreground border-[var(--article-accent)]"
              )}
              key={heading.id}
            >
              <a
                aria-current={isActive ? "location" : undefined}
                className={cn(
                  "hover:text-foreground flex min-h-[44px] min-w-0 items-center [overflow-wrap:anywhere] no-underline transition-colors lg:pointer-fine:inline lg:pointer-fine:min-h-0",
                  isActive ? "text-foreground" : "text-foreground-subtle"
                )}
                href={`#${heading.id}`}
                onClick={
                  onNavigate
                    ? (event) => {
                        event.preventDefault();
                        onNavigate(heading.id);
                      }
                    : undefined
                }
                ref={isActive ? activeLinkRef : undefined}
              >
                <span className="min-w-0 [overflow-wrap:anywhere]">
                  {heading.text}
                </span>
              </a>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
