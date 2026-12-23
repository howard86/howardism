import { afterEach, describe, expect, it, mock, spyOn } from "bun:test";
import { setTimeout as delay } from "node:timers/promises";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { renderToString } from "react-dom/server";

import { ResumeReading } from "@/app/(blog)/articles/[slug]/resume-reading";
import type { ArticleHeading } from "@/app/(blog)/articles/service";
import { resetReadingStoreCache } from "@/lib/reading-store";

afterEach(() => {
  // cleanup() unmounts, which is also what releases the shared article-scroll
  // subscription this file exercises — bun test keeps one module registry for
  // the whole run, so leaving it attached would leak into other files.
  cleanup();
  localStorage.clear();
  // Persisting through ResumeReading writes the reading store's module-level
  // cache too; clearing localStorage alone leaks those slugs into other files.
  resetReadingStoreCache();
  document.body.innerHTML = "";
  Object.defineProperty(window, "scrollY", { configurable: true, value: 0 });
});

const RESUME_WITH_PCT = /Resume · 58%/u;

const headings: ArticleHeading[] = [
  { depth: 2, id: "intro", text: "Intro" },
  { depth: 2, id: "middle", text: "Middle" },
  { depth: 2, id: "end", text: "End" },
];

function anchorInDom(id: string): void {
  const el = document.createElement("div");
  el.id = id;
  document.body.appendChild(el);
}

describe("ResumeReading offer chip", () => {
  it("renders no offer and leaves storage alone on the server", () => {
    // Swap the global rather than spying on its methods: happy-dom's Storage is
    // a Proxy that Bun 1.5 cannot restore a spy on, which breaks later tests.
    const original = Object.getOwnPropertyDescriptor(
      globalThis,
      "localStorage"
    ) as PropertyDescriptor;
    const storage = localStorage;
    const access = mock(() => storage);
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      get: access,
    });
    try {
      expect(
        renderToString(<ResumeReading headings={headings} slug="server" />)
      ).toBe("");
      expect(access).not.toHaveBeenCalled();
    } finally {
      Object.defineProperty(globalThis, "localStorage", original);
    }
  });

  it("offers resume with the saved percentage when reopening partway through", () => {
    anchorInDom("middle");
    localStorage.setItem(
      "howardism:reading:my-slug",
      JSON.stringify({ headingId: "middle", pct: 0.58 })
    );

    render(<ResumeReading headings={headings} slug="my-slug" />);

    expect(
      screen.getByRole("button", { name: RESUME_WITH_PCT })
    ).not.toBeNull();
  });

  it("scrolls to the saved heading and closes the offer", () => {
    const anchor = document.createElement("h2");
    anchor.id = "middle";
    anchor.scrollIntoView = mock();
    document.body.appendChild(anchor);
    localStorage.setItem(
      "howardism:reading:my-slug",
      JSON.stringify({ headingId: "middle", pct: 0.58 })
    );

    render(<ResumeReading headings={headings} slug="my-slug" />);
    fireEvent.click(screen.getByRole("button", { name: RESUME_WITH_PCT }));

    expect(anchor.scrollIntoView).toHaveBeenCalledWith({
      behavior: "smooth",
      block: "start",
    });
    expect(screen.queryByRole("button", { name: RESUME_WITH_PCT })).toBeNull();
  });

  it("jumps instantly when reduced motion is requested", () => {
    const anchor = document.createElement("h2");
    anchor.id = "middle";
    anchor.scrollIntoView = mock();
    document.body.appendChild(anchor);
    localStorage.setItem(
      "howardism:reading:my-slug",
      JSON.stringify({ headingId: "middle", pct: 0.58 })
    );
    const matchMedia = spyOn(window, "matchMedia").mockReturnValue({
      matches: true,
    } as MediaQueryList);

    try {
      render(<ResumeReading headings={headings} slug="my-slug" />);
      fireEvent.click(screen.getByRole("button", { name: RESUME_WITH_PCT }));

      expect(anchor.scrollIntoView).toHaveBeenCalledWith({
        behavior: "instant",
        block: "start",
      });
    } finally {
      matchMedia.mockRestore();
    }
  });

  it("dismisses the offer without scrolling", () => {
    const anchor = document.createElement("h2");
    anchor.id = "middle";
    anchor.scrollIntoView = mock();
    document.body.appendChild(anchor);
    localStorage.setItem(
      "howardism:reading:my-slug",
      JSON.stringify({ headingId: "middle", pct: 0.58 })
    );

    render(<ResumeReading headings={headings} slug="my-slug" />);
    fireEvent.click(screen.getByRole("button", { name: "Dismiss resume" }));

    expect(anchor.scrollIntoView).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: RESUME_WITH_PCT })).toBeNull();
  });

  it("stays quiet when there is no saved progress", () => {
    const { container } = render(
      <ResumeReading headings={headings} slug="unread" />
    );
    expect(container.firstChild).toBeNull();
  });

  it("stays quiet when saved progress is below the resume threshold", () => {
    anchorInDom("intro");
    localStorage.setItem(
      "howardism:reading:barely",
      JSON.stringify({ headingId: "intro", pct: 0.1 })
    );

    const { container } = render(
      <ResumeReading headings={headings} slug="barely" />
    );
    expect(container.firstChild).toBeNull();
  });

  it("keeps the chip until the reader travels more than one viewport", () => {
    anchorInDom("middle");
    window.innerHeight = 600;
    localStorage.setItem(
      "howardism:reading:travel",
      JSON.stringify({ headingId: "middle", pct: 0.58 })
    );

    render(<ResumeReading headings={headings} slug="travel" />);
    expect(screen.getByText(RESUME_WITH_PCT)).not.toBeNull();

    Object.defineProperty(window, "scrollY", {
      configurable: true,
      value: 600,
    });
    act(() => fireEvent.scroll(window));
    expect(screen.getByText(RESUME_WITH_PCT)).not.toBeNull();

    Object.defineProperty(window, "scrollY", {
      configurable: true,
      value: 601,
    });
    act(() => fireEvent.scroll(window));
    expect(screen.queryByText(RESUME_WITH_PCT)).toBeNull();
  });

  it("resets the offer and its travel origin when the slug changes", () => {
    anchorInDom("middle");
    window.innerHeight = 600;
    const saved = JSON.stringify({ headingId: "middle", pct: 0.58 });
    localStorage.setItem("howardism:reading:first", saved);
    localStorage.setItem("howardism:reading:third", saved);

    const { rerender } = render(
      <ResumeReading headings={headings} slug="first" />
    );
    expect(screen.getByText(RESUME_WITH_PCT)).toBeDefined();
    rerender(<ResumeReading headings={headings} slug="second" />);
    expect(screen.queryByText(RESUME_WITH_PCT)).toBeNull();

    scrollTo(1000);
    rerender(<ResumeReading headings={headings} slug="third" />);
    scrollTo(1200);
    expect(screen.getByText(RESUME_WITH_PCT)).toBeDefined();
    scrollTo(1700);
    expect(screen.queryByText(RESUME_WITH_PCT)).toBeNull();
  });
});

const ARTICLE_HEIGHT = 3000;
const VIEWPORT_HEIGHT = 500;
const DOCUMENT_HEIGHT = 3000;
const HEADING_TOPS: Record<string, number> = {
  intro: 400,
  middle: 1000,
  end: 2000,
};

function articleInDom(): void {
  const article = document.createElement("article");
  Object.defineProperty(article, "offsetHeight", { value: ARTICLE_HEIGHT });
  article.getBoundingClientRect = () => ({ top: -window.scrollY }) as DOMRect;
  for (const [id, top] of Object.entries(HEADING_TOPS)) {
    const el = document.createElement("h2");
    el.id = id;
    el.getBoundingClientRect = () => ({ top: top - window.scrollY }) as DOMRect;
    article.appendChild(el);
  }
  document.body.appendChild(article);
}

function scrollTo(y: number): void {
  Object.defineProperty(window, "scrollY", { configurable: true, value: y });
  act(() => {
    fireEvent.scroll(window);
  });
}

describe("ResumeReading anchor persistence", () => {
  it("saves the last heading scrolled past", () => {
    window.innerHeight = VIEWPORT_HEIGHT;
    Object.defineProperty(document.documentElement, "scrollHeight", {
      configurable: true,
      value: DOCUMENT_HEIGHT,
    });
    articleInDom();

    render(<ResumeReading headings={headings} slug="persist-slug" />);

    // Past "middle" (1000 - 120 active offset) but not yet "end" (2000 - 120).
    scrollTo(1200);

    const raw = localStorage.getItem("howardism:reading:persist-slug");
    expect(raw).not.toBeNull();
    expect(JSON.parse(raw as string).headingId).toBe("middle");
  });

  it("falls back to the first heading before any has been passed", () => {
    window.innerHeight = VIEWPORT_HEIGHT;
    Object.defineProperty(document.documentElement, "scrollHeight", {
      configurable: true,
      value: DOCUMENT_HEIGHT,
    });
    articleInDom();

    render(<ResumeReading headings={headings} slug="early-slug" />);

    scrollTo(100);

    const raw = localStorage.getItem("howardism:reading:early-slug");
    expect(JSON.parse(raw as string).headingId).toBe("intro");
  });

  it("flushes the latest position on tab hide and pagehide during throttling", () => {
    window.innerHeight = VIEWPORT_HEIGHT;
    Object.defineProperty(document.documentElement, "scrollHeight", {
      configurable: true,
      value: DOCUMENT_HEIGHT,
    });
    articleInDom();
    const visibility = Object.getOwnPropertyDescriptor(
      document,
      "visibilityState"
    );
    const key = "howardism:reading:flush";
    const { unmount } = render(
      <ResumeReading headings={headings} slug="flush" />
    );
    try {
      scrollTo(600);
      const initial = JSON.stringify({ headingId: "intro", pct: 0.24 });
      expect(localStorage.getItem(key)).toBe(initial);
      scrollTo(1200);
      fireEvent(document, new Event("visibilitychange"));
      expect(localStorage.getItem(key)).toBe(initial);

      Object.defineProperty(document, "visibilityState", {
        configurable: true,
        value: "hidden",
      });
      fireEvent(document, new Event("visibilitychange"));
      expect(localStorage.getItem(key)).toBe(
        JSON.stringify({ headingId: "middle", pct: 0.48 })
      );

      scrollTo(2100);
      fireEvent(window, new Event("pagehide"));
      const final = JSON.stringify({ headingId: "end", pct: 0.84 });
      expect(localStorage.getItem(key)).toBe(final);

      unmount();
      scrollTo(2300);
      fireEvent(document, new Event("visibilitychange"));
      fireEvent(window, new Event("pagehide"));
      expect(localStorage.getItem(key)).toBe(final);
    } finally {
      if (visibility) {
        Object.defineProperty(document, "visibilityState", visibility);
      } else {
        Reflect.deleteProperty(document, "visibilityState");
      }
    }
  });

  it("cancels the old article's pending write before persisting for a new slug", async () => {
    window.innerHeight = VIEWPORT_HEIGHT;
    Object.defineProperty(document.documentElement, "scrollHeight", {
      configurable: true,
      value: DOCUMENT_HEIGHT,
    });
    articleInDom();
    const { rerender } = render(
      <ResumeReading headings={headings} slug="leaving" />
    );
    scrollTo(600);
    scrollTo(1200);

    rerender(<ResumeReading headings={headings} slug="arriving" />);
    scrollTo(2100);
    fireEvent(window, new Event("pagehide"));
    await delay(2050);

    expect(localStorage.getItem("howardism:reading:leaving")).toBe(
      JSON.stringify({ headingId: "intro", pct: 0.24 })
    );
    expect(localStorage.getItem("howardism:reading:arriving")).toBe(
      JSON.stringify({ headingId: "end", pct: 0.84 })
    );
  });
});
