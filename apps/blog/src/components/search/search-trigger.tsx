"use client";

import { Search01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Button } from "@ui-sdk/react/button";
import type { KeyboardEvent } from "react";
import { useCallback, useSyncExternalStore } from "react";

import { searchCopy } from "./search-copy";
import { useSearch } from "./search-provider";

const subscribePlatform = () => () => undefined;
const shortcutLabel = () =>
  navigator.platform.startsWith("Mac") ? "⌘ K" : "Ctrl K";
const serverShortcut = () => "";

/** The magnifying-glass button in the site bar that opens the command palette. */
export function SearchTrigger() {
  const { lang, openSearch, warmSearch } = useSearch();
  const shortcut = useSyncExternalStore(
    subscribePlatform,
    shortcutLabel,
    serverShortcut
  );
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
      className="font-interface text-foreground hover:bg-accent border-border flex size-11 shrink-0 items-center justify-center gap-2 rounded-full transition-colors @min-[58em]:h-10 @min-[58em]:w-auto @min-[58em]:border @min-[58em]:px-3.5"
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
      <span className="hidden text-sm font-medium @min-[58em]:inline">
        {lang === "zh-TW" ? "搜尋" : "Search"}
      </span>
      <kbd className="text-muted-foreground bg-background-2 ml-1 hidden h-5 min-w-8 place-items-center rounded px-1 font-mono text-xs @min-[58em]:pointer-fine:grid">
        {shortcut}
      </kbd>
    </Button>
  );
}
