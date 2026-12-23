import { afterEach, describe, expect, it } from "bun:test";
import { cleanup, render, screen } from "@testing-library/react";

import { FilterBar } from "@/app/(blog)/articles/filter-bar";

afterEach(cleanup);

describe("FilterBar", () => {
  it("keeps acronyms in domain names", () => {
    render(<FilterBar sectionSlugs={[]} />);
    const link = screen.getByRole("link", { name: "AI Coding Practice" });
    expect(link.getAttribute("href")).toBe(
      "/articles/domain/ai-coding-practice"
    );
  });
});
