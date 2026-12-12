import { afterEach, beforeEach, describe, expect, it, spyOn } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cleanup, render } from "@testing-library/react";

const NO_PREF_BLOCK_RE =
  /@media\s*\(prefers-reduced-motion:\s*no-preference\)\s*\{(?<body>[^}]+)\}/u;
const NO_PREF_BLOCK_GLOBAL_RE =
  /@media\s*\(prefers-reduced-motion:\s*no-preference\)\s*\{[^}]+\}/gu;

const allowMotion = "(prefers-reduced-motion: no-preference)";
const reduceMotion = "(prefers-reduced-motion: reduce)";

describe("reduced-motion gating", () => {
  let prefersReducedMotion: boolean;
  let restoreMatchMedia: () => void;

  beforeEach(() => {
    prefersReducedMotion = true;
    const nativeMatchMedia = window.matchMedia.bind(window);
    const matchMedia = spyOn(window, "matchMedia").mockImplementation(
      (query) => {
        const result = nativeMatchMedia(query);
        if (query === allowMotion || query === reduceMotion) {
          Object.defineProperty(result, "matches", {
            value:
              query === reduceMotion
                ? prefersReducedMotion
                : !prefersReducedMotion,
          });
        }
        return result;
      }
    );
    restoreMatchMedia = () => matchMedia.mockRestore();
  });

  afterEach(() => {
    cleanup();
    restoreMatchMedia();
  });

  it("matchMedia returns false for no-preference when reduced-motion active", () => {
    const result = window.matchMedia(allowMotion);
    expect(result.matches).toBe(false);
  });

  it("matchMedia returns true for no-preference when motion allowed", () => {
    prefersReducedMotion = false;
    const result = window.matchMedia(allowMotion);
    expect(result.matches).toBe(true);
  });

  it("matchMedia query result is independent per query string", () => {
    prefersReducedMotion = false;
    const noPreference = window.matchMedia(allowMotion);
    expect(noPreference.matches).toBe(true);
    const reduce = window.matchMedia(reduceMotion);
    expect(reduce.matches).toBe(false);
  });

  it("uses the viewport for unrelated media queries", () => {
    expect(window.matchMedia("(min-width: 10000px)").matches).toBe(false);
  });

  it("hw-page-enter animation is gated inside @media no-preference block in CSS source", () => {
    const cssPath = join(import.meta.dir, "../../styles/globals.css");
    const css = readFileSync(cssPath, "utf-8");
    const noPreferenceBlock = css.match(NO_PREF_BLOCK_RE);
    expect(noPreferenceBlock).not.toBeNull();
    expect(noPreferenceBlock?.[1]).toContain("hw-page-enter");
    const outsideBlock = css.replace(NO_PREF_BLOCK_GLOBAL_RE, "");
    expect(outsideBlock).not.toContain(".hw-page-enter {");
  });

  it("hw-page-enter element has no animation-name in happy-dom (no @media eval)", () => {
    const { container } = render(<div className="hw-page-enter">content</div>);
    const el = container.firstElementChild as HTMLElement;
    expect(el.className).toContain("hw-page-enter");
    const style = window.getComputedStyle(el);
    expect(style.animationName === "none" || style.animationName === "").toBe(
      true
    );
  });
});
