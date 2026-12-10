"use client";

import * as HoverCardPrimitive from "@ui-sdk/react/hover-card";
import type * as React from "react";

import { usePopupContainer } from "@/lib/use-popup-container";
import { cn } from "@/lib/utils";

function HoverCard({ container, ...props }: HoverCardPrimitive.HoverCardProps) {
  const portalContainer = usePopupContainer(container);
  return (
    <HoverCardPrimitive.HoverCard container={portalContainer} {...props} />
  );
}

function HoverCardContent({
  className,
  align = "center",
  sideOffset = 4,
  ...props
}: Omit<
  React.ComponentProps<typeof HoverCardPrimitive.HoverCardContent>,
  "className"
> & {
  className?: string;
}) {
  return (
    <HoverCardPrimitive.HoverCardContent
      align={align}
      className={cn(
        "bg-popover text-popover-foreground ring-foreground/10 z-50 origin-(--transform-origin) rounded-lg p-3 text-sm shadow-md ring-1 outline-hidden transition-[opacity,scale,translate] duration-100 data-ending-style:scale-95 data-ending-style:opacity-0 data-starting-style:scale-95 data-starting-style:opacity-0 data-[side=bottom]:data-starting-style:-translate-y-2 data-[side=left]:data-starting-style:translate-x-2 data-[side=right]:data-starting-style:-translate-x-2 data-[side=top]:data-starting-style:translate-y-2 motion-reduce:transition-none",
        className
      )}
      sideOffset={sideOffset}
      {...props}
    />
  );
}

export { HoverCardTrigger } from "@ui-sdk/react/hover-card";
export { HoverCard, HoverCardContent };
