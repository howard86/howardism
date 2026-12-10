"use client";

import * as DrawerPrimitive from "@ui-sdk/react/drawer";
import type { ComponentProps } from "react";

import { usePopupContainer } from "@/lib/use-popup-container";
import { cn } from "@/lib/utils";

function Drawer({ container, ...props }: DrawerPrimitive.DrawerProps) {
  const popupContainer = usePopupContainer(container);
  return <DrawerPrimitive.Drawer container={popupContainer} {...props} />;
}

function DrawerBackdrop(
  props: ComponentProps<typeof DrawerPrimitive.DrawerBackdrop>
) {
  return (
    <DrawerPrimitive.DrawerBackdrop
      className="fixed inset-0 z-50 bg-black/10 supports-backdrop-filter:backdrop-blur-xs"
      data-appearance="editorial"
      {...props}
    />
  );
}

function DrawerContent({
  className,
  ...props
}: Omit<ComponentProps<typeof DrawerPrimitive.DrawerContent>, "className"> & {
  className?: string;
}) {
  return (
    <DrawerPrimitive.DrawerContent
      className={cn(
        "bg-popover text-popover-foreground relative flex flex-col gap-4 bg-clip-padding text-sm shadow-lg outline-none",
        className
      )}
      data-appearance="editorial"
      {...props}
    />
  );
}

export {
  DrawerClose,
  DrawerDescription,
  DrawerTitle,
  DrawerTrigger,
} from "@ui-sdk/react/drawer";
export { Drawer, DrawerBackdrop, DrawerContent };
