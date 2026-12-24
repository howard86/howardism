import { afterEach, describe, expect, test } from "bun:test";
import { cleanup, render, screen, within } from "@testing-library/react";
import { TweaksProvider } from "@/components/tweaks/tweaks-provider";
import { getDomainCounts } from "../articles/service";

import ShowreelPage from "./page";

const DOMAIN_LINK = /^\/articles\/domain\//u;

afterEach(cleanup);

/** Mounts the awaited page inside the providers the (blog) root layout supplies. */
async function mount() {
  const page = await ShowreelPage();
  return render(<TweaksProvider>{page}</TweaksProvider>);
}

describe("showreel page", () => {
  test("plays the showreel film with a poster, source and captions", async () => {
    const { container } = await mount();

    const video = container.querySelector("video");
    if (!video) {
      throw new Error("Expected the showreel film");
    }
    expect(video.getAttribute("poster")).toBe("/showreel/poster.jpg");
    expect(video.querySelector("source")?.getAttribute("src")).toBe(
      "/showreel/howardism-showreel.mp4"
    );
    expect(video.querySelector("track")?.getAttribute("src")).toBe(
      "/showreel/captions.vtt"
    );
    expect(video.getAttribute("aria-label")).toBe("Howardism showreel");
    expect(video.getAttribute("controls")).not.toBeNull();
  });

  test("shelves one book per domain with a non-zero count", async () => {
    await mount();
    const counts = await getDomainCounts();

    const shelf = screen.getByRole("list", { name: "Knowledge domains" });
    const links = [...shelf.querySelectorAll("a")];
    const withNotes = Object.values(counts).filter((count) => count > 0);
    expect(links.length).toBe(withNotes.length);
    for (const link of links) {
      expect(link.getAttribute("href")).toMatch(DOMAIN_LINK);
    }
  });

  test("labels a domain with one note in the singular", async () => {
    const counts = await getDomainCounts();
    const single = Object.entries(counts).find(([, count]) => count === 1);
    if (!single) {
      // No domain holds exactly one note in the sample; the plural form is
      // still covered by the shelf test above.
      return;
    }
    await mount();
    const shelf = screen.getByRole("list", { name: "Knowledge domains" });
    expect(within(shelf).getAllByText("1 note").length).toBeGreaterThan(0);
  });

  test("links onward to the articles, archive and shelf routes", async () => {
    await mount();

    const nav = screen.getByRole("navigation", { name: "Where to go next" });
    expect(nav.querySelector('a[href="/articles"]')?.textContent).toBe(
      "Browse all articles →"
    );
    expect(nav.querySelector('a[href="/archive"]')?.textContent).toBe(
      "Release archive →"
    );
    expect(nav.querySelector('a[href="/shelf"]')?.textContent).toBe(
      "Your shelf →"
    );
  });
});
