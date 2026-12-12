import { describe, expect, it } from "bun:test";

import { plainDescription } from "../../app/(blog)/[locale]/articles/plain-description";

describe("plainDescription", () => {
  it("removes inline markdown and heading tokens while preserving snake case", () => {
    expect(
      plainDescription("_`snake_case` *text* 的 ## Open Questions 區段")
    ).toBe("snake_case text 的 Open Questions 區段");
  });

  it("preserves literal hashes in code spans while removing heading tokens", () => {
    expect(
      plainDescription("## Shell: `# comment` then ``printf ` # literal``")
    ).toBe("Shell: # comment then printf  # literal");
  });

  it("preserves literal asterisks in prose and code", () => {
    expect(
      plainDescription("*Run `A*`* with A*, *.json, *.txt or `a * b`. ")
    ).toBe("Run A* with A*, *.json, *.txt or a * b.");
  });

  it("strips emphasis next to Chinese characters", () => {
    expect(plainDescription("以*斜體*和**粗體**標示")).toBe("以斜體和粗體標示");
  });

  it("removes heading markers inside emphasis while preserving hashes in code", () => {
    expect(plainDescription("*See ## Open Questions and `## literal`*")).toBe(
      "See Open Questions and ## literal"
    );
  });

  it("strips emphasis that starts with punctuation or a symbol", () => {
    expect(plainDescription("*(optional)* step")).toBe("(optional) step");
    expect(plainDescription("以**「重點」**標示")).toBe("以「重點」標示");
    expect(plainDescription('Costs **$5** for **"x"**')).toBe(
      'Costs $5 for "x"'
    );
  });

  it("keeps literal asterisks after Latin words", () => {
    expect(plainDescription("Match A*, B* and C*")).toBe("Match A*, B* and C*");
  });

  it("strips nested emphasis markers", () => {
    expect(plainDescription("**bold *italic* text**")).toBe("bold italic text");
  });

  it("strips nested emphasis whose closing markers are adjacent", () => {
    expect(plainDescription("**bold *italic***")).toBe("bold italic");
    expect(plainDescription("*italic **bold***")).toBe("italic bold");
    expect(plainDescription("See **bold *italic*** here")).toBe(
      "See bold italic here"
    );
  });

  it("strips wrapping underscores exposed by removed markup", () => {
    expect(plainDescription("*_note_*")).toBe("note");
    expect(plainDescription("## _Title_")).toBe("Title");
  });
});
