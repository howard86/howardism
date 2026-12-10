"use client";

import * as DialogPrimitive from "@ui-sdk/react/dialog";
import type * as React from "react";

import { usePopupContainer } from "@/lib/use-popup-container";
import { cn } from "@/lib/utils";

function Dialog({ container, ...props }: DialogPrimitive.DialogProps) {
  const portalContainer = usePopupContainer(container);
  return <DialogPrimitive.Dialog container={portalContainer} {...props} />;
}

function DialogBackdrop({
  className,
  ...props
}: Omit<
  React.ComponentProps<typeof DialogPrimitive.DialogBackdrop>,
  "className"
> & {
  className?: string;
}) {
  return (
    <DialogPrimitive.DialogBackdrop
      className={cn(
        "fixed inset-0 z-50 bg-black/20 transition-opacity duration-100 data-ending-style:opacity-0 data-starting-style:opacity-0 supports-backdrop-filter:backdrop-blur-xs motion-reduce:transition-none",
        className
      )}
      {...props}
    />
  );
}

function DialogContent({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.DialogContent> & {
  className?: string;
}) {
  return (
    <DialogPrimitive.DialogContent
      className={cn(
        "bg-popover text-popover-foreground ring-foreground/10 fixed top-1/2 left-1/2 z-50 flex w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 flex-col gap-4 rounded-xl bg-clip-padding p-6 text-sm shadow-lg ring-1 transition-[opacity,scale] duration-100 data-ending-style:scale-95 data-ending-style:opacity-0 data-starting-style:scale-95 data-starting-style:opacity-0 motion-reduce:transition-none",
        className
      )}
      {...props}
    />
  );
}

function DialogHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      className={cn("flex flex-col gap-1", className)}
      data-slot="dialog-header"
      {...props}
    />
  );
}

function DialogFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "flex flex-col-reverse gap-2 sm:flex-row sm:justify-end",
        className
      )}
      data-slot="dialog-footer"
      {...props}
    />
  );
}

function DialogTitle({
  className,
  ...props
}: Omit<
  React.ComponentProps<typeof DialogPrimitive.DialogTitle>,
  "className"
> & {
  className?: string;
}) {
  return (
    <DialogPrimitive.DialogTitle
      className={cn("text-foreground text-base font-medium", className)}
      {...props}
    />
  );
}

function DialogDescription({
  className,
  ...props
}: Omit<
  React.ComponentProps<typeof DialogPrimitive.DialogDescription>,
  "className"
> & {
  className?: string;
}) {
  return (
    <DialogPrimitive.DialogDescription
      className={cn("text-muted-foreground text-sm", className)}
      {...props}
    />
  );
}

export {
  DialogClose,
  DialogTrigger,
  DialogViewport,
} from "@ui-sdk/react/dialog";
export {
  Dialog,
  DialogBackdrop,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
};
