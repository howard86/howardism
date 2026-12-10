"use client";

import {
  ArrowDown01Icon,
  ArrowUp01Icon,
  Tick02Icon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import * as SelectPrimitive from "@ui-sdk/react/select";
import type * as React from "react";
import { usePopupContainer } from "@/lib/use-popup-container";
import { cn } from "@/lib/utils";

type StyledProps<Component extends React.ElementType> =
  React.ComponentProps<Component> & { className?: string };

function Select<T = string, Multiple extends boolean | undefined = false>(
  props: SelectPrimitive.SelectProps<T, Multiple>
) {
  const portalContainer = usePopupContainer(props.container);
  return (
    <SelectPrimitive.Select<T, Multiple>
      modal
      {...props}
      container={portalContainer}
    />
  );
}

function SelectGroup({
  className,
  ...props
}: StyledProps<typeof SelectPrimitive.SelectGroup>) {
  return (
    <SelectPrimitive.SelectGroup
      className={cn("scroll-my-1 p-1", className)}
      {...props}
    />
  );
}

function SelectTrigger({
  className,
  size = "default",
  children,
  ...props
}: StyledProps<typeof SelectPrimitive.SelectTrigger> & {
  children?: React.ReactNode;
  size?: "sm" | "default";
}) {
  return (
    <SelectPrimitive.SelectTrigger
      className={cn(
        "border-input focus-visible:border-ring focus-visible:ring-ring/50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 data-placeholder:text-muted-foreground dark:bg-input/30 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 dark:hover:bg-input/50 flex w-fit min-w-0 cursor-default items-center justify-between gap-1.5 rounded-lg border bg-transparent py-2 pr-2 pl-2.5 text-sm whitespace-nowrap transition-colors outline-none select-none focus-visible:ring-3 aria-invalid:ring-3 data-disabled:cursor-not-allowed data-disabled:opacity-50 data-[size=default]:h-8 data-[size=sm]:h-7 data-[size=sm]:rounded-[min(var(--radius-md),10px)] *:data-[slot=select-value]:line-clamp-1 *:data-[slot=select-value]:flex *:data-[slot=select-value]:items-center *:data-[slot=select-value]:gap-1.5 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
        className
      )}
      data-size={size}
      {...props}
    >
      {children}
      <HugeiconsIcon
        aria-hidden="true"
        className="text-muted-foreground pointer-events-none size-4"
        icon={ArrowDown01Icon}
      />
    </SelectPrimitive.SelectTrigger>
  );
}

function SelectContent({
  className,
  align = "center",
  alignItemWithTrigger = false,
  sideOffset = alignItemWithTrigger ? 0 : 4,
  ...props
}: StyledProps<typeof SelectPrimitive.SelectContent>) {
  return (
    <SelectPrimitive.SelectContent
      align={align}
      alignItemWithTrigger={alignItemWithTrigger}
      className={cn(
        "bg-popover text-popover-foreground ring-foreground/10 z-50 m-0 flex max-h-(--available-height) min-w-36 origin-(--transform-origin) flex-col overflow-hidden rounded-lg border-0 p-0 text-sm shadow-md ring-1",
        !alignItemWithTrigger &&
          "min-w-[max(9rem,var(--anchor-width))] transition-[opacity,scale,translate] duration-100 data-ending-style:scale-95 data-ending-style:opacity-0 data-starting-style:scale-95 data-starting-style:opacity-0 data-[side=bottom]:data-starting-style:-translate-y-2 data-[side=left]:data-starting-style:translate-x-2 data-[side=right]:data-starting-style:-translate-x-2 data-[side=top]:data-starting-style:translate-y-2 motion-reduce:transition-none",
        className
      )}
      keepMounted
      sideOffset={sideOffset}
      {...props}
    />
  );
}

function SelectGroupLabel({
  className,
  ...props
}: StyledProps<typeof SelectPrimitive.SelectGroupLabel>) {
  return (
    <SelectPrimitive.SelectGroupLabel
      className={cn("text-muted-foreground px-1.5 py-1 text-xs", className)}
      {...props}
    />
  );
}

function SelectItem<T = string>({
  className,
  children,
  ...props
}: StyledProps<typeof SelectPrimitive.SelectItem<T>> & {
  children?: React.ReactNode;
}) {
  return (
    <SelectPrimitive.SelectItem<T>
      className={cn(
        "data-highlighted:bg-accent data-highlighted:text-accent-foreground not-data-[variant=destructive]:data-highlighted:**:text-accent-foreground relative flex min-h-0 w-full cursor-default items-center gap-1.5 rounded-md py-1 pr-8 pl-1.5 text-sm outline-hidden select-none data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
        className
      )}
      {...props}
    >
      <SelectPrimitive.SelectItemIndicator className="pointer-events-none absolute right-2 flex size-4 items-center justify-center">
        <HugeiconsIcon aria-hidden="true" icon={Tick02Icon} />
      </SelectPrimitive.SelectItemIndicator>
      <SelectPrimitive.SelectItemText className="flex items-center gap-2">
        {children}
      </SelectPrimitive.SelectItemText>
    </SelectPrimitive.SelectItem>
  );
}

function SelectList({
  className,
  ...props
}: StyledProps<typeof SelectPrimitive.SelectList>) {
  return (
    <SelectPrimitive.SelectList
      className={cn("min-h-0 overflow-x-hidden overflow-y-auto", className)}
      {...props}
    />
  );
}

function SelectSeparator({
  className,
  ...props
}: StyledProps<typeof SelectPrimitive.SelectSeparator>) {
  return (
    <SelectPrimitive.SelectSeparator
      className={cn("bg-border pointer-events-none -mx-1 my-1 h-px", className)}
      {...props}
    />
  );
}

function SelectScrollUpArrow({
  className,
  ...props
}: StyledProps<typeof SelectPrimitive.SelectScrollUpArrow>) {
  return (
    <SelectPrimitive.SelectScrollUpArrow
      className={cn(
        "bg-popover z-10 flex shrink-0 cursor-default items-center justify-center py-1 [&_svg:not([class*='size-'])]:size-4",
        className
      )}
      {...props}
    >
      <HugeiconsIcon aria-hidden="true" icon={ArrowUp01Icon} />
    </SelectPrimitive.SelectScrollUpArrow>
  );
}

function SelectScrollDownArrow({
  className,
  ...props
}: StyledProps<typeof SelectPrimitive.SelectScrollDownArrow>) {
  return (
    <SelectPrimitive.SelectScrollDownArrow
      className={cn(
        "bg-popover z-10 flex shrink-0 cursor-default items-center justify-center py-1 [&_svg:not([class*='size-'])]:size-4",
        className
      )}
      {...props}
    >
      <HugeiconsIcon aria-hidden="true" icon={ArrowDown01Icon} />
    </SelectPrimitive.SelectScrollDownArrow>
  );
}

export { SelectLabel, SelectValue } from "@ui-sdk/react/select";
export {
  Select,
  SelectContent,
  SelectGroup,
  SelectGroupLabel,
  SelectItem,
  SelectList,
  SelectScrollDownArrow,
  SelectScrollUpArrow,
  SelectSeparator,
  SelectTrigger,
};
