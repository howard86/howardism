import { useCallback } from "react";

interface ShortcutOptions {
  /** Require the key to be chorded with Cmd (mac) or Ctrl. */
  ctrlOrMeta?: boolean;
}

const EDITABLE_TAGS = new Set(["INPUT", "TEXTAREA", "SELECT"]);

function isTypingTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  return Boolean(el && (EDITABLE_TAGS.has(el.tagName) || el.isContentEditable));
}

/**
 * Attach the returned ref to own a global keydown listener for a stable
 * `handler`. Bare keys are ignored in editable fields; Cmd/Ctrl chords work
 * there too.
 */
export function useKeyboardShortcut<T extends HTMLElement>(
  key: string,
  handler: () => void,
  options: ShortcutOptions = {}
) {
  const { ctrlOrMeta = false } = options;

  return useCallback(
    (node: T | null) => {
      if (!node) {
        return;
      }
      const { ownerDocument } = node;
      const lowerKey = key.toLowerCase();
      const onKeyDown = (event: KeyboardEvent) => {
        if (event.key.toLowerCase() !== lowerKey) {
          return;
        }
        if (ctrlOrMeta) {
          if (!(event.metaKey || event.ctrlKey)) {
            return;
          }
        } else if (isTypingTarget(event.target)) {
          return;
        }
        event.preventDefault();
        handler();
      };

      ownerDocument.addEventListener("keydown", onKeyDown);
      return () => ownerDocument.removeEventListener("keydown", onKeyDown);
    },
    [key, ctrlOrMeta, handler]
  );
}
