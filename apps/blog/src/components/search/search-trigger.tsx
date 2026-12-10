"use client";

import { Search01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Button } from "@ui-sdk/react/button";

import { useSearch } from "./search-provider";

/** The magnifying-glass button in the site bar that opens the command palette. */
export function SearchTrigger() {
  const { openSearch, warmSearch } = useSearch();
  return (
    <Button
      aria-label="Search articles"
      className="text-muted-foreground hover:bg-accent hover:text-foreground flex size-9 items-center justify-center rounded-full transition-colors"
      data-appearance="editorial"
      onClick={openSearch}
      onFocus={warmSearch}
      onPointerEnter={warmSearch}
    >
      <HugeiconsIcon className="size-[18px]" icon={Search01Icon} />
    </Button>
  );
}
