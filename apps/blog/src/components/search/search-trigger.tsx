"use client";

import { Search01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Button } from "@ui-sdk/react/button";
import type { KeyboardEvent } from "react";
import { useCallback } from "react";

import { searchCopy } from "./search-copy";
import { useSearch } from "./search-provider";

/** The magnifying-glass button in the site bar that opens the command palette. */
export function SearchTrigger() {
  const { lang, openSearch, warmSearch } = useSearch();
  const handleKeyDown = useCallback(
    (event: KeyboardEvent<HTMLElement>) => {
      if (
        event.key !== "/" ||
        event.defaultPrevented ||
        event.nativeEvent.isComposing ||
        event.nativeEvent.keyCode === 229 ||
        event.repeat ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        event.shiftKey
      ) {
        return;
      }
      event.preventDefault();
      openSearch();
    },
    [openSearch]
  );
  return (
    <Button
      aria-haspopup="dialog"
      aria-keyshortcuts="/ Control+K Meta+K"
      aria-label={searchCopy[lang].search}
      className="text-muted-foreground hover:bg-accent hover:text-foreground flex size-[44px] shrink-0 items-center justify-center rounded-full transition-colors lg:pointer-fine:size-[36px]"
      data-appearance="editorial"
      onClick={openSearch}
      onFocus={warmSearch}
      onKeyDown={handleKeyDown}
      onPointerEnter={warmSearch}
    >
      <HugeiconsIcon
        className="size-[20px] lg:pointer-fine:size-[18px]"
        icon={Search01Icon}
      />
    </Button>
  );
}
