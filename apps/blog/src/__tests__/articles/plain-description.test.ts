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
});
