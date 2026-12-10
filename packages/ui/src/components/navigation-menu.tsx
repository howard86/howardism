"use client";

import { ArrowDown01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import * as NavigationMenuPrimitive from "@ui-sdk/react/navigation-menu";
import { cva } from "class-variance-authority";
import type * as React from "react";
import { cn } from "@/lib/utils";

type StyledProps<Component extends React.ElementType> =
  React.ComponentProps<Component> & { className?: string };

function NavigationMenu({
  className,
  delay = 200,
  ...props
}: NavigationMenuPrimitive.NavigationMenuProps & {
  className?: string;
}) {
  return (
    <NavigationMenuPrimitive.NavigationMenu
      className={cn(
        "group/navigation-menu relative flex max-w-max flex-1 items-center justify-center",
        className
      )}
      closeDelay={150}
      delay={delay}
      {...props}
    />
  );
}

function NavigationMenuList({
  className,
  ...props
}: StyledProps<typeof NavigationMenuPrimitive.NavigationMenuList>) {
  return (
    <NavigationMenuPrimitive.NavigationMenuList
      className={cn(
        "group flex flex-1 list-none flex-nowrap items-center justify-center gap-0",
        className
      )}
      {...props}
    />
  );
}

function NavigationMenuItem({
  className,
  ...props
}: StyledProps<typeof NavigationMenuPrimitive.NavigationMenuItem>) {
  return (
    <NavigationMenuPrimitive.NavigationMenuItem
      className={cn("relative", className)}
      {...props}
    />
  );
}

const navigationMenuTriggerStyle = cva(
  "group/navigation-menu-trigger hover:bg-muted focus:bg-muted focus-visible:ring-ring/50 data-open:bg-muted/50 data-open:focus:bg-muted data-open:hover:bg-muted inline-flex h-9 w-max cursor-default items-center justify-center gap-0 rounded-lg px-2.5 py-1.5 text-sm font-medium transition-all outline-none focus-visible:ring-3 focus-visible:outline-1 data-disabled:pointer-events-none data-disabled:opacity-50"
);

function NavigationMenuTrigger({
  className,
  children,
  ...props
}: StyledProps<typeof NavigationMenuPrimitive.NavigationMenuTrigger> & {
  children?: React.ReactNode;
}) {
  return (
    <NavigationMenuPrimitive.NavigationMenuTrigger
      className={cn(navigationMenuTriggerStyle(), "group", className)}
      {...props}
    >
      {children}{" "}
      <HugeiconsIcon
        aria-hidden="true"
        className="relative top-px ms-1 size-3 transition duration-300 group-data-open/navigation-menu-trigger:rotate-180"
        icon={ArrowDown01Icon}
      />
    </NavigationMenuPrimitive.NavigationMenuTrigger>
  );
}

function NavigationMenuContent({
  className,
  ...props
}: StyledProps<typeof NavigationMenuPrimitive.NavigationMenuContent>) {
  return (
    <NavigationMenuPrimitive.NavigationMenuContent
      align="start"
      className={cn(
        "w-max p-1 transition-[opacity,scale,translate] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] **:data-[slot=navigation-menu-link]:focus:ring-0 **:data-[slot=navigation-menu-link]:focus:outline-none motion-reduce:transition-none",
        "in-data-[slot=navigation-menu-viewport]:absolute in-data-[slot=navigation-menu-viewport]:start-0 in-data-[slot=navigation-menu-viewport]:top-0 in-data-[slot=navigation-menu-viewport]:max-h-(--panel-height) in-data-[slot=navigation-menu-viewport]:overflow-y-auto",
        "data-[motion=from-end]:data-starting-style:translate-x-52 data-[motion=from-start]:data-starting-style:-translate-x-52 data-[motion=to-end]:data-ending-style:translate-x-52 data-[motion=to-start]:data-ending-style:-translate-x-52 data-[motion^=from-]:data-starting-style:opacity-0 data-[motion^=to-]:data-ending-style:opacity-0 rtl:data-[motion=from-end]:data-starting-style:-translate-x-52 rtl:data-[motion=from-start]:data-starting-style:translate-x-52 rtl:data-[motion=to-end]:data-ending-style:-translate-x-52 rtl:data-[motion=to-start]:data-ending-style:translate-x-52",
        "bg-popover text-popover-foreground ring-foreground/10 overflow-hidden rounded-lg border-0 shadow ring-1 in-data-[slot=navigation-menu-viewport]:rounded-none in-data-[slot=navigation-menu-viewport]:shadow-none in-data-[slot=navigation-menu-viewport]:ring-0 not-in-data-[slot=navigation-menu-viewport]:data-ending-style:scale-95 not-in-data-[slot=navigation-menu-viewport]:data-ending-style:opacity-0 not-in-data-[slot=navigation-menu-viewport]:data-starting-style:scale-95 not-in-data-[slot=navigation-menu-viewport]:data-starting-style:opacity-0",
        className
      )}
      sideOffset={6}
      {...props}
    />
  );
}

function NavigationMenuViewport({
  className,
  ...props
}: StyledProps<typeof NavigationMenuPrimitive.NavigationMenuViewport>) {
  return (
    <NavigationMenuPrimitive.NavigationMenuViewport
      align="start"
      className={cn(
        "origin-top-center bg-popover text-popover-foreground ring-foreground/10 z-50 m-0 h-(--viewport-height) w-(--viewport-width) min-w-0 overflow-hidden rounded-lg border-0 p-0 shadow ring-1 transition-[opacity,scale,width,height] duration-100 [--panel-height:var(--available-height)] data-ending-style:scale-90 data-ending-style:opacity-0 data-starting-style:scale-90 data-starting-style:opacity-0 motion-reduce:transition-none",
        className
      )}
      sideOffset={6}
      {...props}
    />
  );
}

function NavigationMenuLink({
  className,
  ...props
}: StyledProps<typeof NavigationMenuPrimitive.NavigationMenuLink>) {
  return (
    <NavigationMenuPrimitive.NavigationMenuLink
      className={cn(
        "hover:bg-muted focus:bg-muted focus-visible:ring-ring/50 aria-[current=page]:bg-muted/50 aria-[current=page]:focus:bg-muted aria-[current=page]:hover:bg-muted flex h-auto flex-row items-center gap-2 rounded-lg p-2 text-sm font-normal shadow-none outline-offset-0 transition-all outline-none focus-visible:ring-3 focus-visible:outline-1 in-data-[slot=navigation-menu-content]:rounded-md [&_svg:not([class*='size-'])]:size-4",
        className
      )}
      {...props}
    />
  );
}

function NavigationMenuIndicator({
  className,
  ...props
}: StyledProps<typeof NavigationMenuPrimitive.NavigationMenuIndicator>) {
  return (
    <NavigationMenuPrimitive.NavigationMenuIndicator
      className={cn(
        "pointer-events-none absolute top-full left-(--active-item-left) z-1 flex h-1.5 w-(--active-item-width) items-end justify-center overflow-hidden opacity-0 transition-opacity data-open:data-visible:opacity-100 motion-reduce:transition-none",
        className
      )}
      {...props}
    >
      <div className="bg-border relative top-[60%] h-2 w-2 rotate-45 rounded-tl-sm shadow-md" />
    </NavigationMenuPrimitive.NavigationMenuIndicator>
  );
}

export {
  NavigationMenu,
  NavigationMenuContent,
  NavigationMenuIndicator,
  NavigationMenuItem,
  NavigationMenuLink,
  NavigationMenuList,
  NavigationMenuTrigger,
  NavigationMenuViewport,
  navigationMenuTriggerStyle,
};
