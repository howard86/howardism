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
  "max-h-[calc(100dvh-9rem)] overflow-y-auto rounded-md border border-border bg-card/40 p-5 text-[0.95rem] [--prose-font-scale:0.8] [&_.prose]:text-[0.95rem] [&_.prose]:leading-[1.65]";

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
    <div className="max-w-wide px-gutter mx-auto py-6">
      <div className="mb-4 flex items-center justify-between gap-4">
        <h1 className="text-foreground-subtle font-mono text-[11px] tracking-[0.2em] uppercase">
          Comparing {panels.length}{" "}
          {panels.length === 1 ? "article" : "articles"}
        </h1>
        <div className="flex gap-x-5">
          <InternalLink
            className="text-foreground-subtle hover:text-brand font-mono text-[11px] tracking-[0.16em] uppercase no-underline transition-colors"
            href={shelfHref}
          >
            New comparison →
          </InternalLink>
          <InternalLink
            className="text-foreground-subtle hover:text-brand font-mono text-[11px] tracking-[0.16em] uppercase no-underline transition-colors"
            href={articlesHref}
          >
            All articles →
          </InternalLink>
        </div>
      </div>

      <SegmentedControl
        aria-label="Choose an article to read"
        className="m-0 flex flex-wrap gap-1.5 border-0 p-0 lg:hidden"
        data-appearance="editorial"
        onValueChange={setActive}
        value={activeSlug}
      >
        {panels.map((panel) => (
          <SegmentedControlItem
            className="border-border font-body text-foreground-subtle data-checked:border-brand/40 data-checked:bg-brand/10 data-checked:text-brand rounded-full border px-3 py-1.5 text-[13px] transition-colors"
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
            <header className="border-border mb-5 border-b border-dashed pb-3">
              <InternalLink
                className="font-display text-foreground hover:text-brand text-[18px] leading-[1.25] no-underline transition-colors"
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
