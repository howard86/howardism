"use client";

import { cn } from "@howardism/ui/lib/utils";
import {
  SegmentedControl,
  SegmentedControlItem,
} from "@ui-sdk/react/segmented-control";
import type { ReactNode } from "react";
import { useState } from "react";

import { InternalLink } from "@/components/internal-link";

export interface ComparePanel {
  body: ReactNode;
  href: string;
  slug: string;
  title: string;
}

/** Static column-count classes so Tailwind keeps them (no interpolation). */
const COLUMN_CLASS: Record<number, string> = {
  1: "lg:grid-cols-1",
  2: "lg:grid-cols-2",
  3: "lg:grid-cols-3",
};

const PANEL_CLASS =
  "max-h-[max(18rem,calc(100dvh-14rem))] min-w-0 overflow-y-auto rounded-lg border border-border bg-card p-4 sm:p-5 text-base [--prose-font-scale:0.85] [&_.prose]:text-base [&_.prose]:leading-[1.7] [&_.heading-anchor]:ml-2 [&_.heading-anchor]:font-interface [&_.heading-anchor]:text-sm [&_.heading-anchor]:text-muted-foreground [&_.heading-anchor]:no-underline lg:max-h-[calc(100dvh-10rem)]";

/**
 * Side-by-side reader for up to three article bodies. On wide screens the
 * panels sit in parallel, each scrolling on its own. Below `lg` they collapse
 * to a selector that shows one panel at a time. Keeping the panels mounted
 * preserves each scroll position when the selection changes.
 */
export function CompareView({
  articlesHref = "/articles",
  panels,
  shelfHref = "/shelf",
}: {
  articlesHref?: string;
  panels: ComparePanel[];
  shelfHref?: string;
}) {
  const [active, setActive] = useState<string | null>(null);
  const activeSlug = panels.some((panel) => panel.slug === active)
    ? active
    : (panels[0]?.slug ?? null);

  return (
    <div className="max-w-wide px-gutter mx-auto py-5 lg:py-3">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-x-4">
        <h1 className="font-display text-foreground text-[26px] leading-tight tracking-[-0.035em] sm:text-[32px]">
          Comparing {panels.length}{" "}
          {panels.length === 1 ? "article" : "articles"}
        </h1>
        <div className="flex flex-wrap gap-x-5">
          <InternalLink
            className="font-interface text-brand hover:text-foreground inline-flex min-h-11 items-center text-sm font-medium no-underline transition-colors"
            href={shelfHref}
          >
            New comparison →
          </InternalLink>
          <InternalLink
            className="font-interface text-brand hover:text-foreground inline-flex min-h-11 items-center text-sm font-medium no-underline transition-colors"
            href={articlesHref}
          >
            All articles →
          </InternalLink>
        </div>
      </div>

      <SegmentedControl
        aria-label="Choose an article to read"
        className="m-0 mb-4 grid gap-2 border-0 p-0 lg:hidden"
        data-appearance="editorial"
        onValueChange={setActive}
        value={activeSlug}
      >
        {panels.map((panel) => (
          <SegmentedControlItem
            className="border-border font-interface text-muted-foreground bg-card data-checked:border-foreground data-checked:bg-foreground data-checked:text-background min-h-11 rounded-lg border px-3 py-2 text-left text-sm font-medium text-pretty wrap-anywhere transition-colors"
            data-appearance="editorial"
            key={panel.slug}
            value={panel.slug}
          >
            {panel.title}
          </SegmentedControlItem>
        ))}
      </SegmentedControl>

      <div
        className={cn(
          "grid grid-cols-1 gap-6",
          COLUMN_CLASS[panels.length] ?? COLUMN_CLASS[3]
        )}
      >
        {panels.map((panel) => (
          <section
            aria-label={panel.title}
            className={cn(
              PANEL_CLASS,
              panel.slug === activeSlug ? "block" : "hidden",
              "lg:block"
            )}
            key={panel.slug}
          >
            <header className="border-border mb-4 border-b pb-3 lg:min-h-17">
              <InternalLink
                className="font-display text-foreground hover:text-brand text-xl leading-snug tracking-[-0.02em] wrap-anywhere no-underline transition-colors"
                href={panel.href}
              >
                {panel.title}
              </InternalLink>
            </header>
            {panel.body}
          </section>
        ))}
      </div>
    </div>
  );
}
