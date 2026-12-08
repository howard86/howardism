import { cn } from "@howardism/ui/lib/utils";

import { InternalLink } from "@/components/internal-link";

interface AvatarProps {
  className?: string;
  href?: string;
  label?: string;
  size?: number;
}

export function Avatar({
  size = 36,
  href = "/",
  className,
  label = "Home",
}: AvatarProps) {
  return (
    <InternalLink
      aria-label={label}
      className={cn(
        "bg-brand font-display text-card inline-flex flex-shrink-0 items-center justify-center rounded-full font-medium select-none",
        className
      )}
      href={href}
      style={{ width: size, height: size, fontSize: size * 0.45 }}
    >
      H
    </InternalLink>
  );
}
