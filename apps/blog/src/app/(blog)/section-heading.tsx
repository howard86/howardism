import { ArrowRight02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";

import { InternalLink } from "@/components/internal-link";

export function SectionHeading({
  id,
  title,
  href,
  action,
}: {
  id: string;
  title: string;
  href: string;
  action: string;
}) {
  return (
    <div className="mb-4 flex items-center gap-4 sm:gap-6">
      <h2
        className="font-display text-foreground text-[clamp(1.625rem,3vw,2.375rem)] leading-tight font-medium tracking-[-0.035em] text-balance"
        id={id}
      >
        {title}
      </h2>
      <span aria-hidden="true" className="bg-border h-px flex-1" />
      <InternalLink
        className="font-interface text-brand hover:text-foreground group inline-flex min-h-11 shrink-0 items-center gap-2 text-sm font-semibold no-underline transition-colors"
        href={href}
      >
        {action}
        <HugeiconsIcon
          aria-hidden="true"
          className="size-[18px] motion-safe:transition-transform group-hover:motion-safe:translate-x-1"
          icon={ArrowRight02Icon}
        />
      </InternalLink>
    </div>
  );
}
