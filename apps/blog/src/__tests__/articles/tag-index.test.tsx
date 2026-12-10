import { describe, expect, it } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import { TagIndex } from "@/app/(blog)/articles/tag-index";

describe("TagIndex", () => {
  it("links to the subject pages and opens the one-off subjects without hydration", () => {
    const markup = document.createElement("div");
    markup.innerHTML = renderToStaticMarkup(
      <TagIndex
        tags={[
          { count: 2, href: "/articles/tagged/agents", tag: "agents" },
          { count: 1, href: "/articles/toolbox", tag: "tools" },
        ]}
      />
    );

    const subjects = markup.querySelector("#subjects");
    const details = subjects?.querySelector("details");
    const summary = details?.querySelector<HTMLElement>("summary:first-child");
    expect(summary?.textContent).toBe("+1 one-off subjects");
    expect(details?.open).toBe(false);
    const subjectPage = subjects?.querySelector(
      'a[href="/articles/tagged/agents"]'
    );
    expect(subjectPage?.textContent).toBe("Agents");
    expect(subjectPage?.closest("details")).toBeNull();
    expect(
      details?.querySelector('a[href="/articles/toolbox"]')?.textContent
    ).toBe("Tools");

    summary?.click();

    expect(details?.open).toBe(true);
  });
});
