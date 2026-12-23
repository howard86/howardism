"use client";

import { cn } from "@howardism/ui/lib/utils";
import {
  BookmarkAdd01Icon,
  BookmarkCheck01Icon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Toggle, ToggleIcon } from "@ui-sdk/react/toggle";
import { useCallback, useSyncExternalStore } from "react";

import {
  isSaved,
  subscribeReadingStore,
  toggleSave,
} from "@/lib/reading-store";

interface SaveButtonProps {
  className?: string;
  /** Saved state to use in the server and initial hydration markup. */
  initialSaved?: boolean;
  /** Notified with the new saved state after a toggle. */
  onToggle?: (saved: boolean) => void;
  /** Render the state word ("Save" / "Saved") next to the icon. */
  showLabel?: boolean;
  slug: string;
}

/**
 * Reusable save-for-later toggle for article pages, listings, and the Shelf.
 */
export function SaveButton({
  slug,
  className,
  showLabel = false,
  onToggle,
  initialSaved,
}: SaveButtonProps) {
  const saved = useSyncExternalStore(
    subscribeReadingStore,
    useCallback(() => isSaved(slug), [slug]),
    useCallback(() => initialSaved ?? false, [initialSaved])
  );

  const handlePressedChange = useCallback(
    (next: boolean) => {
      if (isSaved(slug) !== next) {
        toggleSave(slug);
      }
      onToggle?.(next);
    },
    [slug, onToggle]
  );

  return (
    <Toggle
      aria-label={saved ? "Saved for later — remove" : "Save for later"}
      className={cn(
        "text-foreground-subtle hover:text-brand data-pressed:text-brand inline-flex shrink-0 items-center gap-1.5 rounded-full transition-colors",
        showLabel
          ? "border-border data-pressed:border-brand/40 border px-3 py-1.5 font-mono text-[10.5px] tracking-[0.16em] uppercase"
          : "size-7 justify-center pointer-coarse:size-11",
        className
      )}
      data-agent-confirm={
        saved ? "Removes this article from your saved list" : undefined
      }
      data-appearance="editorial"
      onPressedChange={handlePressedChange}
      pressed={saved}
    >
      <ToggleIcon>
        <HugeiconsIcon
          className="size-[18px]"
          icon={saved ? BookmarkCheck01Icon : BookmarkAdd01Icon}
        />
      </ToggleIcon>
      {showLabel ? <span>{saved ? "Saved" : "Save"}</span> : null}
    </Toggle>
  );
}
