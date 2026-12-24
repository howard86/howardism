"use client";

import { Button } from "@ui-sdk/react/button";
import { useCallback, useRef, useState } from "react";

import { clearReadingData } from "@/lib/reading-store";

export const READING_DATA_CLEARED_EVENT = "howardism:reading-data-cleared";

export function ClearReadingData() {
  const [confirming, setConfirming] = useState(false);
  const mainButtonRef = useRef<HTMLButtonElement>(null);

  const handleClear = useCallback(() => {
    clearReadingData();
    window.dispatchEvent(new Event(READING_DATA_CLEARED_EVENT));
    setConfirming(false);
  }, []);
  const handleCancel = useCallback(() => {
    setConfirming(false);
    mainButtonRef.current?.focus();
  }, []);

  const handleClick = useCallback(() => {
    if (confirming) {
      handleClear();
      return;
    }
    setConfirming(true);
  }, [confirming, handleClear]);

  return (
    <div className="mt-5">
      <div className="flex flex-wrap gap-2">
        <Button
          className="border-border bg-background-2 font-body text-foreground-subtle hover:bg-accent hover:text-foreground rounded-full border px-3 py-1.5 text-[13px] transition-colors pointer-coarse:min-h-11"
          data-agent-confirm={
            confirming
              ? "Erases your reading history, saved list, and resume positions from this browser"
              : undefined
          }
          data-appearance="editorial"
          onClick={handleClick}
          ref={mainButtonRef}
        >
          {confirming ? "Confirm clear" : "Clear reading data"}
        </Button>
        {confirming ? (
          <Button
            className="border-border bg-background-2 font-body text-foreground-subtle hover:bg-accent hover:text-foreground rounded-full border px-3 py-1.5 text-[13px] transition-colors pointer-coarse:min-h-11"
            data-appearance="editorial"
            onClick={handleCancel}
          >
            Cancel
          </Button>
        ) : null}
      </div>
      <p className="font-body text-foreground-subtle mt-2 text-[12px] leading-snug">
        Erases your reading history, saved list, and in-article resume positions
        from this browser.
      </p>
    </div>
  );
}
