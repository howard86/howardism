"use client";

import * as ScrollAreaPrimitive from "@ui-sdk/react/scroll-area";
import type * as React from "react";

import { cn } from "@/lib/utils";

function ScrollArea({
  className,
  scrollHideDelay = 600,
  ...props
}: React.ComponentProps<typeof ScrollAreaPrimitive.ScrollArea> & {
  className?: string;
}) {
  return (
    <ScrollAreaPrimitive.ScrollArea
      className={cn(
        "relative overflow-visible rounded-none border-0 [font-size:inherit]",
        className
      )}
      scrollHideDelay={scrollHideDelay}
      {...props}
    />
  );
}

function ScrollAreaViewport({
  className,
  ...props
}: React.ComponentProps<typeof ScrollAreaPrimitive.ScrollAreaViewport> & {
  className?: string;
}) {
  return (
    <ScrollAreaPrimitive.ScrollAreaViewport
      className={cn(
        "focus-visible:ring-ring/50 size-full rounded-[inherit] outline-offset-0 transition-[color,box-shadow] outline-none focus-visible:ring-[3px] focus-visible:outline-1",
        className
      )}
      {...props}
    />
  );
}

function ScrollAreaContent({
  className,
  ...props
}: React.ComponentProps<typeof ScrollAreaPrimitive.ScrollAreaContent> & {
  className?: string;
}) {
  return (
    <ScrollAreaPrimitive.ScrollAreaContent
      className={cn("p-0", className)}
      {...props}
    />
  );
}

function ScrollAreaScrollbar({
  className,
  orientation = "vertical",
  ...props
}: React.ComponentProps<typeof ScrollAreaPrimitive.ScrollAreaScrollbar> & {
  className?: string;
}) {
  return (
    <ScrollAreaPrimitive.ScrollAreaScrollbar
      className={cn(
        "flex touch-none p-px opacity-0 transition-colors select-none data-visible:opacity-100 data-[orientation=horizontal]:h-2.5 data-[orientation=horizontal]:flex-col data-[orientation=horizontal]:border-t data-[orientation=horizontal]:border-t-transparent data-[orientation=vertical]:w-2.5 data-[orientation=vertical]:border-s data-[orientation=vertical]:border-s-transparent",
        className
      )}
      orientation={orientation}
      {...props}
    />
  );
}

function ScrollAreaThumb({
  className,
  ...props
}: React.ComponentProps<typeof ScrollAreaPrimitive.ScrollAreaThumb> & {
  className?: string;
}) {
  return (
    <ScrollAreaPrimitive.ScrollAreaThumb
      className={cn(
        "bg-border relative shrink-0 rounded-full data-[orientation=horizontal]:h-full data-[orientation=vertical]:w-full",
        className
      )}
      {...props}
    />
  );
}

export { ScrollAreaCorner } from "@ui-sdk/react/scroll-area";
export {
  ScrollArea,
  ScrollAreaContent,
  ScrollAreaScrollbar,
  ScrollAreaThumb,
  ScrollAreaViewport,
};
