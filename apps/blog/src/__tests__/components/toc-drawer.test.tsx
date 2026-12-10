import { afterEach, describe, expect, it } from "bun:test";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { useState } from "react";

import {
  ArticleNavProvider,
  PublishArticleNav,
} from "@/components/article-nav-context";
import { TocDrawer } from "@/components/toc-drawer";

afterEach(() => {
  cleanup();
  document.body.innerHTML = "";
});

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
      <ArticleNavProvider>
        <PublishArticleNav
          headings={[
            { depth: 2, id: "intro", text: "Intro" },
            { depth: 2, id: "details", text: "Details" },
          ]}
          slug="test"
        />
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
      <ArticleNavProvider>
        <PublishArticleNav
          headings={[
            { depth: 2, id: "intro", text: "Intro" },
            { depth: 2, id: "details", text: "Details" },
          ]}
          slug="test"
        />
        <ControlledContents />
      </ArticleNavProvider>
    );
    fireEvent.click(screen.getByRole("button", { name: "Contents" }));
    fireEvent.click(await screen.findByRole("link", { name: "Intro" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(window.location.hash).toBe("#intro"));
  });
});
