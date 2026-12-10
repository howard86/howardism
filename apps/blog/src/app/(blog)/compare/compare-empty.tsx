import { cn } from "@howardism/ui/lib/utils";

import { InternalLink } from "@/components/internal-link";

export function CompareEmpty({
  articlesHref,
  compareHref,
}: {
  articlesHref: string;
  compareHref: string;
}) {
  return (
    <div className="max-w-read px-gutter mx-auto py-20 text-center">
      <h1 className="font-display text-foreground text-[22px] font-normal tracking-[-0.015em]">
        Nothing to compare.
      </h1>
      <p className="font-body text-muted-foreground mt-3 text-[15px] leading-[1.6]">
        Add up to three article slugs to the URL — e.g.{" "}
        <code className="bg-muted rounded-sm px-1.5 py-0.5 font-mono text-[13px]">
          {compareHref}?ids=slug-a,slug-b
        </code>
        .
      </p>
      <InternalLink
        className={cn(
          "mt-6 inline-block font-mono text-[11px] tracking-[0.16em] uppercase",
          "text-brand hover:text-foreground no-underline transition-colors"
        )}
        href={articlesHref}
      >
        Browse all articles →
      </InternalLink>
    </div>
  );
}
