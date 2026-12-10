import { cn } from "@howardism/ui/lib/utils";
import { AvatarFallback, Avatar as SdkAvatar } from "@ui-sdk/react/avatar";
import type { ComponentProps } from "react";

import { InternalLink } from "@/components/internal-link";

interface AvatarProps
  extends Omit<
    ComponentProps<typeof InternalLink>,
    "children" | "href" | "size"
  > {
  href?: string;
  label?: string;
  size?: number;
}

export function Avatar({
  size = 36,
  href = "/",
  className,
  label = "Home",
  ...props
}: AvatarProps) {
  return (
    <SdkAvatar
      aria-label={label}
      className={cn(
        "bg-brand font-display text-card inline-flex flex-shrink-0 items-center justify-center rounded-full font-medium select-none",
        className
      )}
      data-appearance="editorial"
      render={<InternalLink href={href} {...props} />}
      style={{ width: size, height: size, fontSize: size * 0.45 }}
    >
      <AvatarFallback aria-hidden>H</AvatarFallback>
    </SdkAvatar>
  );
}
