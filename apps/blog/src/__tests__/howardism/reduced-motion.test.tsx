import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const NO_PREF_BLOCK_RE =
  /@media\s*\(prefers-reduced-motion:\s*no-preference\)\s*\{(?<body>[^}]+)\}/u;
const NO_PREF_BLOCK_GLOBAL_RE =
  /@media\s*\(prefers-reduced-motion:\s*no-preference\)\s*\{[^}]+\}/gu;

describe("reduced-motion gating", () => {
  it("hw-page-enter animation is gated inside @media no-preference block in CSS source", () => {
    const cssPath = join(import.meta.dir, "../../styles/globals.css");
    const css = readFileSync(cssPath, "utf-8");
    const noPreferenceBlock = css.match(NO_PREF_BLOCK_RE);
    expect(noPreferenceBlock).not.toBeNull();
    expect(noPreferenceBlock?.[1]).toContain("hw-page-enter");
    const outsideBlock = css.replace(NO_PREF_BLOCK_GLOBAL_RE, "");
    expect(outsideBlock).not.toContain(".hw-page-enter {");
  });
});
