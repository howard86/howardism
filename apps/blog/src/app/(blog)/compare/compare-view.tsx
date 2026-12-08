"use client";

import { cn } from "@howardism/ui/lib/utils";
import type { ReactNode } from "react";
import { useCallback, useState } from "react";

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
 * to a tab bar that flips one panel into view at a time; all panels stay
 * mounted, so each keeps its scroll position across tab switches.
 */
/**
 * One tab in the narrow-viewport panel switcher. A component rather than an
 * inline `() => setActive(index)` so the click handler is stable per tab.
 */
function PanelTab({
  index,
  onSelect,
  selected,
  title,
}: {
  index: number;
  onSelect: (index: number) => void;
  selected: boolean;
  title: string;
}) {
  const handleClick = useCallback(() => onSelect(index), [index, onSelect]);
  return (
    <button
      aria-pressed={selected}
      className="border-border font-body text-foreground-subtle aria-pressed:border-brand/40 aria-pressed:bg-brand/10 aria-pressed:text-brand rounded-full border px-3 py-1.5 text-[13px] transition-colors"
      onClick={handleClick}
      type="button"
    >
      {title}
    </button>
  );
}

export function CompareView({ panels }: { panels: ComparePanel[] }) {
  const [active, setActive] = useState(0);

  return (
    <div className="max-w-wide px-gutter mx-auto py-6">
      <div className="mb-4 flex items-center justify-between gap-4">
        <h1 className="text-foreground-subtle font-mono text-[11px] tracking-[0.2em] uppercase">
          Comparing {panels.length}{" "}
          {panels.length === 1 ? "article" : "articles"}
        </h1>
        <InternalLink
          className="text-foreground-subtle hover:text-brand font-mono text-[11px] tracking-[0.16em] uppercase no-underline transition-colors"
          href="/articles"
        >
          All articles →
        </InternalLink>
      </div>

      {/* Mobile/tablet tab bar */}
      <fieldset
        aria-label="Choose an article to read"
        className="m-0 flex flex-wrap gap-1.5 border-0 p-0 lg:hidden"
      >
        {panels.map((panel, index) => (
          <PanelTab
            index={index}
            key={panel.slug}
            onSelect={setActive}
            selected={index === active}
            title={panel.title}
          />
        ))}
      </fieldset>

      <div
        className={cn(
          "grid grid-cols-1 gap-6",
          COLUMN_CLASS[panels.length] ?? COLUMN_CLASS[3]
        )}
      >
        {panels.map((panel, index) => (
          <section
            aria-label={panel.title}
            className={cn(
              PANEL_CLASS,
              index === active ? "block" : "hidden",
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
