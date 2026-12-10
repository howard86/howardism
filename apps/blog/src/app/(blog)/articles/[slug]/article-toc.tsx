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
  const activeId = useScrollSpy({
    defaultSectionId: sectionIds[0] ?? null,
    enabled: headings.length >= 2 && (surface === "drawer" || railMatches),
    sectionIds,
  });

  // A single-entry TOC offers no navigation value — stay quiet until there are
  // at least two headings to move between.
  if (headings.length < 2) {
    return null;
  }

  return (
    <nav aria-label="On this page" className="font-mono text-xs">
      {!hideLabel && (
        <div className="text-foreground-subtle mb-3 font-medium tracking-[0.16em] uppercase">
          On this page
        </div>
      )}
      <ol className="m-0 flex list-none flex-col gap-1.5 pl-0">
        {headings.map((heading) => {
          const isActive = activeId === heading.id;
          return (
            <li
              className={cn(
                "border-l-2 border-transparent pl-3 leading-[1.4] transition-colors",
                heading.depth === 3 && "pl-6",
                isActive && "text-foreground border-[var(--article-accent)]"
              )}
              key={heading.id}
            >
              <a
                aria-current={isActive ? "location" : undefined}
                className={cn(
                  "hover:text-foreground no-underline transition-colors [@media(pointer:coarse)]:flex [@media(pointer:coarse)]:min-h-11 [@media(pointer:coarse)]:items-center",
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
                {heading.text}
              </a>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
