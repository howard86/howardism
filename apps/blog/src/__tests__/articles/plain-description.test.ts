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
});
