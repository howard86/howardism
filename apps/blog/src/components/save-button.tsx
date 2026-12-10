"use client";

import { cn } from "@howardism/ui/lib/utils";
import {
  BookmarkAdd01Icon,
  BookmarkCheck01Icon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Toggle, ToggleIcon } from "@ui-sdk/react/toggle";
import { useCallback, useEffect, useState } from "react";

import { isSaved, toggleSave } from "@/lib/reading-store";

interface SaveButtonProps {
  className?: string;
  /**
   * Pre-known saved state — skips the self-check when the caller already
   * has it (e.g. a Shelf saved-tab row is saved by definition).
   */
  initialSaved?: boolean;
  /** Notified with the new saved state after a toggle. */
  onToggle?: (saved: boolean) => void;
  /** Render the state word ("Save" / "Saved") next to the icon. */
  showLabel?: boolean;
  slug: string;
}

/**
 * Reusable save-for-later toggle. Reflects the persisted saved state (read on
 * mount to avoid a hydration mismatch — the server always renders the unsaved
 * state — unless the caller already knows it via `initialSaved`) and flips it
 * on click. Used on the article page, listing rows, and the Shelf.
 */
export function SaveButton({
  slug,
  className,
  showLabel = false,
  onToggle,
  initialSaved,
}: SaveButtonProps) {
  const [saved, setSaved] = useState(initialSaved ?? false);

  useEffect(() => {
    setSaved(initialSaved ?? isSaved(slug));
  }, [slug, initialSaved]);

  const handlePressedChange = useCallback(
    (next: boolean) => {
      if (isSaved(slug) !== next) {
        toggleSave(slug);
      }
      setSaved(next);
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
          : "size-7 justify-center",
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
