"use client";

import {
  ArrowDown01Icon,
  ArrowUp01Icon,
  Cancel01Icon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Button } from "@ui-sdk/react/button";
import { Input } from "@ui-sdk/react/input";
import { useCallback, useState } from "react";

import { useArticleNav } from "@/components/article-nav-context";

import { useFindHighlights } from "./use-find-highlights";

function matchStatus(count: number, current: number, query: string): string {
  if (count > 0) {
    return `${current + 1} of ${count}`;
  }
  if (query.trim().length > 0) {
    return "0 of 0";
  }
  return "";
}

function focusInput(input: HTMLInputElement | null) {
  if (!input) {
    return;
  }
  const inert = input.closest("[inert]");
  if (!inert) {
    input.focus({ preventScroll: true });
    return;
  }

  const observer = new MutationObserver(() => {
    if (!input.closest("[inert]")) {
      observer.disconnect();
      input.focus({ preventScroll: true });
    }
  });
  observer.observe(input.ownerDocument.body, {
    attributeFilter: ["inert"],
    subtree: true,
  });
  return () => observer.disconnect();
}

/**
 * Find bar opened from the palette's This article scope.
 */
export function ArticleFindBar({
  query,
  onClose,
}: {
  query: string;
  onClose: () => void;
}) {
  const nav = useArticleNav();
  const [open, setOpen] = useState(true);
  const [localQuery, setLocalQuery] = useState(query);
  const { count, current, goNext, goPrev } = useFindHighlights(
    localQuery,
    open,
    nav?.slug ?? null
  );

  const close = useCallback(() => {
    setOpen(false);
    onClose();
  }, [onClose]);

  const handleKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLInputElement>) => {
      if (event.key === "Escape") {
        event.preventDefault();
        close();
      } else if (event.key === "Enter") {
        event.preventDefault();
        if (event.shiftKey) {
          goPrev();
        } else {
          goNext();
        }
      }
    },
    [close, goNext, goPrev]
  );
  if (!nav) {
    return null;
  }
  if (!open) {
    return null;
  }

  const status = matchStatus(count, current, localQuery);

  return (
    <search
      aria-label="Find in article"
      className="border-border bg-popover text-popover-foreground shadow-paper-lg ring-foreground/10 focus-within:ring-ring fixed top-[4.5rem] right-4 z-[60] flex items-center gap-1.5 rounded-full border py-1.5 pr-1.5 pl-3.5 ring-1 focus-within:ring-2 sm:right-6"
    >
      <Input
        aria-label="Find text in article"
        className="font-body placeholder:text-muted-foreground w-40 bg-transparent text-[14px] outline-none sm:w-52"
        data-appearance="editorial"
        onKeyDown={handleKeyDown}
        onValueChange={setLocalQuery}
        placeholder="Find in article"
        ref={focusInput}
        type="text"
        value={localQuery}
      />
      <span
        aria-live="polite"
        className="text-foreground-subtle min-w-10 shrink-0 text-right font-mono text-[11px] tabular-nums"
      >
        {status}
      </span>
      <Button
        aria-label="Previous match"
        className="text-muted-foreground hover:bg-accent hover:text-foreground flex size-7 items-center justify-center rounded-full transition-colors disabled:opacity-40 disabled:hover:bg-transparent"
        data-appearance="editorial"
        disabled={count === 0}
        onClick={goPrev}
      >
        <HugeiconsIcon className="size-4" icon={ArrowUp01Icon} />
      </Button>
      <Button
        aria-label="Next match"
        className="text-muted-foreground hover:bg-accent hover:text-foreground flex size-7 items-center justify-center rounded-full transition-colors disabled:opacity-40 disabled:hover:bg-transparent"
        data-appearance="editorial"
        disabled={count === 0}
        onClick={goNext}
      >
        <HugeiconsIcon className="size-4" icon={ArrowDown01Icon} />
      </Button>
      <Button
        aria-label="Close find"
        className="text-muted-foreground hover:bg-accent hover:text-foreground flex size-7 items-center justify-center rounded-full transition-colors"
        data-appearance="editorial"
        onClick={close}
      >
        <HugeiconsIcon className="size-4" icon={Cancel01Icon} />
      </Button>
    </search>
  );
}
