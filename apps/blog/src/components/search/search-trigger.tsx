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
      className="text-muted-foreground hover:bg-accent hover:text-foreground border-border flex size-11 shrink-0 items-center justify-center gap-2 rounded-full transition-colors @min-[54em]:h-10 @min-[54em]:w-auto @min-[54em]:border @min-[54em]:px-3.5"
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
      <span className="font-body hidden text-base @min-[54em]:inline">
        {lang === "zh-TW" ? "搜尋" : "Search"}
      </span>
      <kbd className="border-border ml-1 hidden h-5 min-w-8 place-items-center rounded border px-1 font-mono text-xs @min-[54em]:pointer-fine:grid">
        {shortcut}
      </kbd>
    </Button>
  );
}
