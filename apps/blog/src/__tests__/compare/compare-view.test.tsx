import { afterEach, describe, expect, it } from "bun:test";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createAgent } from "@ui-sdk/react/agent";
import type { ComparePanel } from "@/app/(blog)/compare/compare-view";
import { CompareView } from "@/app/(blog)/compare/compare-view";

afterEach(cleanup);

const agent = createAgent();
const ARTICLE_SELECTOR = "Choose an article to read";

const panels: ComparePanel[] = [
  {
    slug: "alpha",
    title: "Alpha",
    href: "/articles/alpha",
    body: <p>Alpha body</p>,
  },
  {
    slug: "beta",
    title: "Beta",
    href: "/articles/beta",
    body: <p>Beta body</p>,
  },
];

describe("CompareView", () => {
  it("renders every panel body and a choice per article", () => {
    render(<CompareView panels={panels} />);

    expect(screen.getByText("Alpha body")).not.toBeNull();
    expect(screen.getByText("Beta body")).not.toBeNull();
    expect(screen.getByRole("radio", { name: "Alpha" })).not.toBeNull();
    expect(screen.getByRole("link", { name: "Alpha" })).not.toBeNull();
  });

  it("links the header to a new comparison on the shelf", () => {
    render(<CompareView panels={panels} />);

    const shelf = screen.getByRole("link", { name: "New comparison →" });
    expect(shelf.getAttribute("href")).toBe("/shelf");
  });

  it("selects the first article and switches panels with the arrow keys", () => {
    render(<CompareView panels={panels} />);

    const alpha = screen.getByRole("radio", { name: "Alpha" });
    const beta = screen.getByRole("radio", { name: "Beta" });
    const alphaPanel = screen.getByRole("region", { name: "Alpha" });
    const betaPanel = screen.getByRole("region", { name: "Beta" });
    expect(alpha.getAttribute("aria-checked")).toBe("true");
    expect(beta.getAttribute("aria-checked")).toBe("false");

    alpha.focus();
    fireEvent.keyDown(alpha, { key: "ArrowRight" });

    expect(document.activeElement).toBe(beta);
    expect(alpha.getAttribute("aria-checked")).toBe("false");
    expect(beta.getAttribute("aria-checked")).toBe("true");
    expect(alphaPanel.classList.contains("hidden")).toBe(true);
    expect(betaPanel.classList.contains("hidden")).toBe(false);
  });

  it("lets an SDK agent select another article", async () => {
    render(<CompareView panels={panels} />);

    const control = agent
      .snapshot()
      .find((entry) => entry.label === ARTICLE_SELECTOR && !entry.offPage);
    const beta = control?.items?.find((item) => item.label === "Beta");
    expect(beta?.value).toBe("beta");

    const [, result] = await Promise.all([
      screen.findByRole("radio", { name: "Beta", checked: true }),
      agent.act({
        steps: [
          { ref: ARTICLE_SELECTOR, action: "setValue", args: [beta?.value] },
        ],
      }),
    ]);
    expect(result.ok, result.error?.message).toBe(true);
  });
});
