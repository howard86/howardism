import { afterEach, describe, expect, it, spyOn } from "bun:test";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { useState } from "react";
import type { ArticleNav } from "@/components/article-nav-context";
import { ArticleNavProvider } from "@/components/article-nav-context";
import { TocDrawer } from "@/components/toc-drawer";

afterEach(() => {
  cleanup();
  document.body.innerHTML = "";
  history.replaceState(null, "", location.href.split("#")[0]);
});

const NAV: ArticleNav = {
  headings: [
    { depth: 2, id: "intro", text: "Intro" },
    { depth: 2, id: "details", text: "Details" },
  ],
  slug: "test",
};

function ControlledContents() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)} type="button">
        Contents
      </button>
      <TocDrawer onOpenChange={setOpen} open={open} />
    </>
  );
}

describe("TocDrawer navigation", () => {
  it("keeps the original source and the cited passage reachable together", async () => {
    const originalUrl = window.location.href;
    const scroll = spyOn(HTMLElement.prototype, "scrollIntoView");
    const references = [
      {
        id: "passage-a",
        title: "Evidence",
        href: "https://example.org/research",
      },
    ];
    try {
      render(
        <ArticleNavProvider nav={{ ...NAV, references }}>
          <p id="passage-a">Evidence passage</p>
          <TocDrawer />
        </ArticleNavProvider>
      );
      fireEvent.click(screen.getByRole("button", { name: "On this page" }));
      const dialog = await screen.findByRole("dialog", {
        name: "On this page",
      });
      const drawer = within(dialog);
      fireEvent.click(drawer.getByText("Cited passages (1)"));
      expect(
        drawer.getByRole("link", { name: "Evidence ↗" }).getAttribute("href")
      ).toBe(references[0].href);
      const passage = drawer.getByRole("link", { name: "Go to passage →" });
      expect(passage.getAttribute("href")).toBe("#passage-a");
      expect(fireEvent.click(passage, { ctrlKey: true })).toBe(true);
      expect(fireEvent.click(passage, { metaKey: true })).toBe(true);
      expect(screen.getByRole("dialog")).toBeTruthy();
      expect(fireEvent.click(passage)).toBe(false);
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
      await waitFor(() =>
        expect(scroll).toHaveBeenCalledWith({ block: "start" })
      );
    } finally {
      scroll.mockRestore();
      history.replaceState(null, "", originalUrl);
    }
  });

  it("marks and centers the current section when opened below the rail breakpoint", async () => {
    const media = Object.assign(new EventTarget(), { matches: false });
    const matchMedia = spyOn(window, "matchMedia").mockReturnValue(
      media as unknown as MediaQueryList
    );
    const linkRect = spyOn(
      HTMLAnchorElement.prototype,
      "getBoundingClientRect"
    ).mockImplementation(function (this: HTMLAnchorElement) {
      return new DOMRect(0, this.hash === "#details" ? 300 : 0, 0, 0);
    });

    try {
      render(
        <>
          <article>
            <h2 id="intro">Intro</h2>
            <h2 id="details">Details</h2>
          </article>
          <ArticleNavProvider nav={NAV}>
            <TocDrawer />
          </ArticleNavProvider>
        </>
      );

      // Both headings have scrolled past the observer's top offset.
      for (const heading of screen.getAllByRole("heading", { level: 2 })) {
        heading.getBoundingClientRect = () => new DOMRect(0, -20, 0, 0);
      }
      fireEvent.click(screen.getByRole("button", { name: "On this page" }));
      const details = await screen.findByRole("link", { name: "Details" });
      expect(details.getAttribute("aria-current")).toBe("location");
      expect(
        screen.getByRole("link", { name: "Intro" }).getAttribute("aria-current")
      ).toBeNull();
      expect(details.closest("nav")?.parentElement?.scrollTop).toBe(300);
    } finally {
      cleanup();
      linkRect.mockRestore();
      matchMedia.mockRestore();
    }
  });

  it("jumps instantly to the selected heading when reduced motion is preferred", async () => {
    const heading = document.createElement("h2");
    heading.id = "details";
    const scroll = spyOn(heading, "scrollIntoView");
    document.body.appendChild(heading);
    const matchMedia = spyOn(window, "matchMedia").mockImplementation(
      (query) => {
        const result = Object.assign(new EventTarget(), {
          matches: query.includes("prefers-reduced-motion"),
        });
        return result as unknown as MediaQueryList;
      }
    );

    try {
      render(
        <ArticleNavProvider nav={NAV}>
          <TocDrawer />
        </ArticleNavProvider>
      );
      fireEvent.click(screen.getByRole("button", { name: "On this page" }));
      fireEvent.click(await screen.findByRole("link", { name: "Details" }));
      await waitFor(() =>
        expect(scroll).toHaveBeenCalledWith({
          behavior: "instant",
          block: "start",
        })
      );
      await waitFor(() => expect(window.location.hash).toBe("#details"));
    } finally {
      matchMedia.mockRestore();
    }
  });

  it("lists a single useful heading in the drawer instead of opening blank", async () => {
    const heading = document.createElement("h2");
    heading.id = "only";
    heading.textContent = "Only section";
    document.body.appendChild(heading);
    render(
      <ArticleNavProvider
        nav={{
          headings: [{ depth: 2, id: "only", text: "Only section" }],
          slug: "single",
        }}
      >
        <TocDrawer />
      </ArticleNavProvider>
    );

    fireEvent.click(screen.getByRole("button", { name: "On this page" }));
    const dialog = await screen.findByRole("dialog", { name: "On this page" });
    const link = within(dialog).getByRole("link", { name: "Only section" });
    expect(link.getAttribute("href")).toBe("#only");
    fireEvent.click(link);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(window.location.hash).toBe("#only"));
  });

  it("closes before scrolling to the selected heading and updates the hash", async () => {
    const heading = document.createElement("h2");
    heading.id = "details";
    const events: string[] = [];
    heading.scrollIntoView = () => {
      events.push(
        screen.queryByRole("dialog") ? "scroll while open" : "scroll"
      );
    };
    document.body.appendChild(heading);

    render(
      <ArticleNavProvider nav={NAV}>
        <TocDrawer />
      </ArticleNavProvider>
    );

    fireEvent.click(screen.getByRole("button", { name: "On this page" }));
    fireEvent.click(await screen.findByRole("link", { name: "Details" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(events).toEqual(["scroll"]));
    expect(window.location.hash).toBe("#details");
  });

  it("opens from an external controlled trigger and closes after heading selection", async () => {
    render(
      <ArticleNavProvider nav={NAV}>
        <ControlledContents />
      </ArticleNavProvider>
    );
    fireEvent.click(screen.getByRole("button", { name: "Contents" }));
    fireEvent.click(await screen.findByRole("link", { name: "Intro" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(window.location.hash).toBe("#intro"));
  });
});
