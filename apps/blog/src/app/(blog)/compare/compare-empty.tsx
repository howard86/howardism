import { cn } from "@howardism/ui/lib/utils";

import { InternalLink } from "@/components/internal-link";

export function CompareEmpty({
  articlesHref,
  shelfHref,
}: {
  articlesHref: string;
  shelfHref: string;
}) {
  return (
    <div className="max-w-read px-gutter mx-auto py-20 text-center">
      <h1 className="font-display text-foreground text-[22px] font-normal tracking-[-0.015em]">
        Nothing to compare.
      </h1>
      <p className="font-body text-muted-foreground mt-3 text-[15px] leading-[1.6]">
        Pick two or three articles on your Shelf: press Compare, tick the
        articles, then open them side by side.
      </p>
      <div className="mt-3 flex flex-wrap justify-center gap-x-6 gap-y-1">
        <InternalLink
          className={cn(
            "font-mono text-[11px] tracking-[0.16em] uppercase",
            "text-brand hover:text-foreground py-3 no-underline transition-colors"
          )}
          href={shelfHref}
        >
          Go to your Shelf →
        </InternalLink>
        <InternalLink
          className={cn(
            "font-mono text-[11px] tracking-[0.16em] uppercase",
            "text-brand hover:text-foreground py-3 no-underline transition-colors"
          )}
          href={articlesHref}
        >
          Browse all articles →
        </InternalLink>
      </div>
    </div>
  );
}
