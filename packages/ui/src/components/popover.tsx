"use client";

import * as PopoverPrimitive from "@ui-sdk/react/popover";
import type { ComponentProps } from "react";

import { usePopupContainer } from "@/lib/use-popup-container";
import { cn } from "@/lib/utils";

function Popover({ container, ...props }: PopoverPrimitive.PopoverProps) {
  const portalContainer = usePopupContainer(container);
  return <PopoverPrimitive.Popover container={portalContainer} {...props} />;
}

function PopoverContent({
  className,
  align = "center",
  sideOffset = 4,
  ...props
}: Omit<ComponentProps<typeof PopoverPrimitive.PopoverContent>, "className"> & {
  className?: string;
}) {
  return (
    <PopoverPrimitive.PopoverContent
      align={align}
      className={cn(
        "bg-popover text-popover-foreground ring-foreground/10 z-50 flex w-72 origin-(--transform-origin) flex-col gap-2.5 rounded-lg p-2.5 text-sm shadow-md ring-1 outline-hidden transition-[opacity,scale,translate] duration-100 data-ending-style:scale-95 data-ending-style:opacity-0 data-starting-style:scale-95 data-starting-style:opacity-0 data-[side=bottom]:data-starting-style:-translate-y-2 data-[side=left]:data-starting-style:translate-x-2 data-[side=right]:data-starting-style:-translate-x-2 data-[side=top]:data-starting-style:translate-y-2 motion-reduce:transition-none",
        className
      )}
      sideOffset={sideOffset}
      {...props}
    />
  );
}

function PopoverHeader({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn("flex flex-col gap-0.5 text-sm", className)}
      data-slot="popover-header"
      {...props}
    />
  );
}

function PopoverTitle({
  className,
  ...props
}: Omit<ComponentProps<typeof PopoverPrimitive.PopoverTitle>, "className"> & {
  className?: string;
}) {
  return (
    <PopoverPrimitive.PopoverTitle
      className={cn("font-medium", className)}
      {...props}
    />
  );
}

function PopoverDescription({
  className,
  ...props
}: Omit<
  ComponentProps<typeof PopoverPrimitive.PopoverDescription>,
  "className"
> & {
  className?: string;
}) {
  return (
    <PopoverPrimitive.PopoverDescription
      className={cn("text-muted-foreground", className)}
      {...props}
    />
  );
}

export { PopoverClose, PopoverTrigger } from "@ui-sdk/react/popover";
export {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
};
