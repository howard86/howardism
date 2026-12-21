import { afterEach, beforeEach, describe, expect, it, mock } from "bun:test";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { createAgent } from "@ui-sdk/react/agent";
import type { ReactNode } from "react";
import { StrictMode } from "react";
import { renderToString } from "react-dom/server";

import { resolveTapAction } from "@/app/(blog)/articles/[slug]/tap-scroll-zones";
import type { ArticleNav } from "@/components/article-nav-context";
import { ArticleNavProvider } from "@/components/article-nav-context";
import {
  INIT_TWEAKS_SCRIPT,
  InitTweaksScript,
} from "@/components/tweaks/init-tweaks-script";
import { ReaderSettings } from "@/components/tweaks/reader-settings";
import {
  readStorage,
  TweaksProvider,
  useTweaks,
} from "@/components/tweaks/tweaks-provider";
import {
  DEFAULT_TWEAKS,
  JOURNAL_STORAGE_KEY,
  TWEAKS_STORAGE_KEY,
} from "@/components/tweaks/types";
import { resetReadingStoreCache } from "@/lib/reading-store";
import { createNextNavigationMock } from "@/test-support/next-navigation-mock";

let pathname = "/";

afterEach(() => {
  cleanup();
  // The "clear reading data" test below writes through reading-store's
  // module-level cache; reset it so it doesn't leak into other test files.
  resetReadingStoreCache();
});

const READER_SETTINGS_LABEL = "Display and language";
const FOCUS_LABEL = /hide the site bar/iu;
const TAP_TO_SCROLL_LABEL = /tap screen edges/iu;

// ── InitTweaksScript ────────────────────────────────────────────────────────

describe("init-tweaks-script", () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.classList.remove("dark");
    document.documentElement.removeAttribute("data-text-size");
  });

  it("renders a script tag", () => {
    const { container } = render(<InitTweaksScript />);
    expect(container.querySelector("script")).not.toBeNull();
  });

  it("applies dark mode when localStorage has mode dark", () => {
    localStorage.setItem(TWEAKS_STORAGE_KEY, JSON.stringify({ mode: "dark" }));
    // biome-ignore lint/security/noGlobalEval: intentional test of inline script
    eval(INIT_TWEAKS_SCRIPT);
    expect(document.documentElement.classList.contains("dark")).toBe(true);
  });

  it("applies stored text size", () => {
    localStorage.setItem(
      TWEAKS_STORAGE_KEY,
      JSON.stringify({ mode: "light", textSize: "l" })
    );
    // biome-ignore lint/security/noGlobalEval: intentional test of inline script
    eval(INIT_TWEAKS_SCRIPT);
    expect(document.documentElement.dataset.textSize).toBe("l");
  });

  it("removes dark class when mode is light", () => {
    document.documentElement.classList.add("dark");
    localStorage.setItem(TWEAKS_STORAGE_KEY, JSON.stringify({ mode: "light" }));
    // biome-ignore lint/security/noGlobalEval: intentional test of inline script
    eval(INIT_TWEAKS_SCRIPT);
    expect(document.documentElement.classList.contains("dark")).toBe(false);
  });

  it("does nothing when localStorage key is absent", () => {
    // biome-ignore lint/security/noGlobalEval: intentional test of inline script
    eval(INIT_TWEAKS_SCRIPT);
    expect(document.documentElement.classList.contains("dark")).toBe(false);
  });

  it("does not throw on malformed JSON", () => {
    localStorage.setItem(TWEAKS_STORAGE_KEY, "{bad json");
    expect(() => {
      // biome-ignore lint/security/noGlobalEval: intentional test of inline script
      eval(INIT_TWEAKS_SCRIPT);
    }).not.toThrow();
  });

  it("applies merged preferences before hydration", () => {
    localStorage.setItem(
      JOURNAL_STORAGE_KEY,
      JSON.stringify({
        theme: "sepia",
        size: "large",
        leading: "relaxed",
        measure: "72",
      })
    );
    localStorage.setItem(
      TWEAKS_STORAGE_KEY,
      JSON.stringify({ focusMode: true, textSize: "s" })
    );
    // biome-ignore lint/security/noGlobalEval: intentional test of inline script
    eval(INIT_TWEAKS_SCRIPT);
    const { dataset } = document.documentElement;
    expect(dataset.theme).toBe("sepia");
    expect(dataset.textSize).toBe("s");
    expect(dataset.leading).toBe("relaxed");
    expect(dataset.measure).toBe("72");
    expect(dataset.focusMode).toBe("true");
  });

  it("uses journal choices when article theme and size are missing", () => {
    localStorage.setItem(
      JOURNAL_STORAGE_KEY,
      JSON.stringify({ theme: "sepia", size: "large" })
    );
    localStorage.setItem(
      TWEAKS_STORAGE_KEY,
      JSON.stringify({ focusMode: false, tapToScroll: true })
    );
    // biome-ignore lint/security/noGlobalEval: intentional test of inline script
    eval(INIT_TWEAKS_SCRIPT);
    const { dataset } = document.documentElement;
    expect(dataset.theme).toBe("sepia");
    expect(dataset.textSize).toBe("l");
    expect(readStorage()).toMatchObject({
      mode: "sepia",
      tapToScroll: true,
      textSize: "l",
    });

    localStorage.setItem(
      TWEAKS_STORAGE_KEY,
      JSON.stringify({ ...DEFAULT_TWEAKS, tapToScroll: true })
    );
    expect(readStorage()).toEqual({ ...DEFAULT_TWEAKS, tapToScroll: true });
  });

  it("preserves legacy article choices reset to light and medium", () => {
    localStorage.setItem(
      JOURNAL_STORAGE_KEY,
      JSON.stringify({ theme: "sepia", size: "large" })
    );
    const legacy = {
      focusMode: false,
      mode: "light",
      tapToScroll: true,
      textSize: "m",
    };
    localStorage.setItem(TWEAKS_STORAGE_KEY, JSON.stringify(legacy));

    // biome-ignore lint/security/noGlobalEval: intentional test of inline script
    eval(INIT_TWEAKS_SCRIPT);
    const { dataset } = document.documentElement;
    expect(dataset.theme).toBe("light");
    expect(dataset.textSize).toBe("m");
    expect(readStorage()).toMatchObject(legacy);
  });
});

// ── TweaksProvider ──────────────────────────────────────────────────────────

function TweaksDisplay() {
  const { state } = useTweaks();
  return (
    <span data-testid="tweaks-display">
      {state.mode}/{state.textSize}/{String(state.tapToScroll)}
    </span>
  );
}

function UpdateTweaks() {
  const { setFocusMode, setMode, setTapToScroll, setTextSize } = useTweaks();
  function update() {
    setFocusMode(true);
    setMode("light");
    setTapToScroll(false);
    setTextSize("s");
  }
  return (
    <button onClick={update} type="button">
      Update tweaks
    </button>
  );
}

function ReflowControls() {
  const {
    setFocusMode,
    setGloss,
    setLeading,
    setMeasure,
    setMode,
    setTextSize,
  } = useTweaks();
  function update() {
    setMode("sepia");
    setGloss(true);
    setTextSize("l");
    setLeading("relaxed");
    setMeasure("72");
    setFocusMode(true);
    setFocusMode(true);
  }
  return (
    <button onClick={update} type="button">
      Update reading preferences
    </button>
  );
}

describe("tweaks-provider", () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.classList.remove("dark");
    document.documentElement.removeAttribute("data-text-size");
  });

  it("renders children", () => {
    render(
      <TweaksProvider>
        <span data-testid="child">hi</span>
      </TweaksProvider>
    );
    expect(screen.getByTestId("child")).not.toBeNull();
  });

  it("defaults to light / medium / tap-off when storage is empty", async () => {
    render(
      <TweaksProvider>
        <TweaksDisplay />
      </TweaksProvider>
    );
    await waitFor(() =>
      expect(screen.getByTestId("tweaks-display").textContent).toBe(
        "light/m/false"
      )
    );
  });

  it("reads stored tweaks on mount and applies to DOM", async () => {
    localStorage.setItem(
      TWEAKS_STORAGE_KEY,
      JSON.stringify({
        mode: "dark",
        textSize: "l",
        tapToScroll: true,
        // legacy keys from removed features — must be ignored, not crash
        theme: "ink-blue",
        homeLayout: "classic",
      })
    );
    render(
      <TweaksProvider>
        <TweaksDisplay />
      </TweaksProvider>
    );
    await waitFor(() =>
      expect(screen.getByTestId("tweaks-display").textContent).toBe(
        "dark/l/true"
      )
    );
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    expect(document.documentElement.dataset.textSize).toBe("l");
  });

  it("hydrates from server defaults, restores preferences, and persists mutations once", () => {
    const stored = {
      ...DEFAULT_TWEAKS,
      mode: "dark",
      textSize: "l",
      tapToScroll: true,
    };
    localStorage.setItem(TWEAKS_STORAGE_KEY, JSON.stringify(stored));
    const app = (
      <StrictMode>
        <TweaksProvider>
          <TweaksDisplay />
          <UpdateTweaks />
        </TweaksProvider>
      </StrictMode>
    );
    const container = document.createElement("div");
    document.body.append(container);
    const setItem = localStorage.setItem.bind(localStorage);
    const write = mock(setItem);
    Object.defineProperty(localStorage, "setItem", { value: write });
    const recover = mock();
    try {
      container.innerHTML = renderToString(app);
      expect(container.textContent).toContain("light/m/false");
      expect(document.documentElement.classList.contains("dark")).toBe(false);
      render(app, { container, hydrate: true, onRecoverableError: recover });

      expect(recover).not.toHaveBeenCalled();
      expect(write).not.toHaveBeenCalled();
      expect(screen.getByTestId("tweaks-display").textContent).toBe(
        "dark/l/true"
      );
      expect(document.documentElement.classList.contains("dark")).toBe(true);
      expect(document.documentElement.dataset.textSize).toBe("l");

      const update = screen.getByRole("button", { name: "Update tweaks" });
      fireEvent.click(update);
      fireEvent.click(update);
      expect(write).toHaveBeenCalledTimes(4);
      expect(readStorage()).toEqual({
        ...DEFAULT_TWEAKS,
        focusMode: true,
        textSize: "s",
      });
      expect(screen.getByTestId("tweaks-display").textContent).toBe(
        "light/s/false"
      );
      expect(document.documentElement.classList.contains("dark")).toBe(false);
      expect(document.documentElement.dataset.textSize).toBe("s");
    } finally {
      Object.defineProperty(localStorage, "setItem", { value: setItem });
    }
  });

  it("falls back to defaults on malformed JSON in storage", async () => {
    localStorage.setItem(TWEAKS_STORAGE_KEY, "not-json");
    render(
      <TweaksProvider>
        <TweaksDisplay />
      </TweaksProvider>
    );
    await waitFor(() =>
      expect(screen.getByTestId("tweaks-display").textContent).toBe(
        "light/m/false"
      )
    );
  });

  it("returns the shared DEFAULT_TWEAKS reference when stored values equal the defaults", () => {
    expect(Object.is(readStorage(), DEFAULT_TWEAKS)).toBe(true);

    localStorage.setItem(TWEAKS_STORAGE_KEY, JSON.stringify(DEFAULT_TWEAKS));
    expect(Object.is(readStorage(), DEFAULT_TWEAKS)).toBe(true);
  });

  it("returns a new object when a stored value differs from the defaults", () => {
    localStorage.setItem(TWEAKS_STORAGE_KEY, JSON.stringify({ mode: "dark" }));
    expect(Object.is(readStorage(), DEFAULT_TWEAKS)).toBe(false);
  });

  it("starts with focus mode off and round-trips a stored preference", () => {
    expect(DEFAULT_TWEAKS.focusMode).toBe(false);

    localStorage.setItem(
      TWEAKS_STORAGE_KEY,
      JSON.stringify({ ...DEFAULT_TWEAKS, focusMode: true })
    );
    expect(readStorage().focusMode).toBe(true);
  });

  it("merges valid journal fields with existing tweaks when either stored record is incomplete", () => {
    localStorage.setItem(
      JOURNAL_STORAGE_KEY,
      JSON.stringify({
        theme: "sepia",
        size: "small",
        lang: "zh-Hant",
        gloss: true,
        leading: "compact",
        measure: "62",
      })
    );
    localStorage.setItem(
      TWEAKS_STORAGE_KEY,
      JSON.stringify({
        mode: "dark",
        textSize: "bogus",
        tapToScroll: true,
        gloss: false,
      })
    );
    expect(readStorage()).toEqual({
      ...DEFAULT_TWEAKS,
      mode: "dark",
      textSize: "s",
      journalLang: "zh-TW",
      leading: "compact",
      measure: "62",
      tapToScroll: true,
    });
    localStorage.setItem(TWEAKS_STORAGE_KEY, "malformed");
    expect(readStorage()).toMatchObject({
      mode: "sepia",
      journalLang: "zh-TW",
      gloss: true,
    });
  });

  it("dispatches before reflowing user changes and skips unrelated or repeated changes", () => {
    const { dataset } = document.documentElement;
    const snapshots: (string | undefined)[][] = [];
    function capture() {
      snapshots.push([
        dataset.textSize,
        dataset.leading,
        dataset.measure,
        dataset.focusMode,
      ]);
    }
    document.addEventListener("howardism:before-reflow", capture);
    try {
      render(
        <TweaksProvider>
          <ReflowControls />
        </TweaksProvider>
      );
      expect(snapshots).toEqual([]);
      fireEvent.click(
        screen.getByRole("button", { name: "Update reading preferences" })
      );
      expect(snapshots).toEqual([
        ["m", "standard", "67", undefined],
        ["l", "standard", "67", undefined],
        ["l", "relaxed", "67", undefined],
        ["l", "relaxed", "72", undefined],
      ]);
      expect(dataset.focusMode).toBe("true");
    } finally {
      document.removeEventListener("howardism:before-reflow", capture);
    }
  });
});

// ── ReaderSettings (Aa popover + `t` shortcut) ──────────────────────────────

function ReaderSettingsHarness({
  children,
  nav = null,
}: {
  children?: ReactNode;
  nav?: ArticleNav | null;
}) {
  return (
    <TweaksProvider>
      <ArticleNavProvider nav={nav}>
        <ReaderSettings />
        {children}
      </ArticleNavProvider>
    </TweaksProvider>
  );
}

describe("reader-settings", () => {
  beforeEach(() => {
    localStorage.clear();
    pathname = "/";
    mock.module("next/navigation", () =>
      createNextNavigationMock({ usePathname: () => pathname })
    );
  });

  it("renders the Aa trigger", () => {
    render(<ReaderSettingsHarness />);
    expect(
      screen.getByRole("button", { name: READER_SETTINGS_LABEL })
    ).not.toBeNull();
  });

  it("lets an SDK agent open display settings and change the theme", async () => {
    const agent = createAgent();
    render(<ReaderSettingsHarness />);

    const [, opened] = await Promise.all([
      screen.findByRole("dialog", { name: READER_SETTINGS_LABEL }),
      agent.act({
        steps: [
          { action: "setOpen", args: [true], ref: READER_SETTINGS_LABEL },
        ],
      }),
    ]);
    expect(opened.ok, opened.error?.message).toBe(true);

    const [, changed] = await Promise.all([
      waitFor(() => expect(readStorage().mode).toBe("dark")),
      agent.act({
        steps: [{ action: "setValue", args: ["Dark"], ref: "Select theme" }],
      }),
    ]);
    expect(changed.ok, changed.error?.message).toBe(true);
  });

  it("shows theme and text size on non-article pages and applies theme", async () => {
    pathname = "/";
    render(<ReaderSettingsHarness />);
    fireEvent.click(
      screen.getByRole("button", { name: READER_SETTINGS_LABEL })
    );
    expect(
      await screen.findByRole("radiogroup", { name: "Select theme" })
    ).not.toBeNull();
    expect(
      screen.getByRole("radiogroup", { name: "Select text size" })
    ).not.toBeNull();
    expect(
      screen.getByRole("region", { name: "Language · 語言" })
    ).not.toBeNull();
    expect(screen.queryByRole("region", { name: "Focus mode" })).toBeNull();
    expect(screen.queryByRole("region", { name: "Reading data" })).toBeNull();
    fireEvent.keyDown(screen.getByRole("radio", { name: "Light" }), {
      key: "ArrowRight",
    });
    await waitFor(() =>
      expect(document.documentElement.classList.contains("dark")).toBe(true)
    );
  });

  it("links to English from a Chinese route", async () => {
    pathname = "/zh-TW/articles";
    render(<ReaderSettingsHarness />);
    fireEvent.click(
      screen.getByRole("button", { name: READER_SETTINGS_LABEL })
    );
    const currentLanguage = await screen.findByText("繁體中文", {
      selector: '[aria-current="true"]',
    });
    expect(currentLanguage.className).toContain("bg-card");
    expect(currentLanguage.className).toContain("text-foreground");
    expect(currentLanguage.className).toContain("shadow-paper");
    expect(
      (await screen.findByRole("link", { name: "English" })).getAttribute(
        "href"
      )
    ).toBe("/articles");
  });

  it("uses the translation href and closes after selecting it", async () => {
    pathname = "/articles/example";
    render(
      <ReaderSettingsHarness
        nav={{
          headings: [],
          slug: "example",
          translationHref: "/zh-TW/articles/example",
        }}
      />
    );
    const trigger = screen.getByRole("button", { name: READER_SETTINGS_LABEL });
    fireEvent.click(trigger);
    const link = await screen.findByRole("link", { name: "繁體中文" });
    expect(link.getAttribute("href")).toBe("/zh-TW/articles/example");
    fireEvent.click(link);
    await waitFor(() =>
      expect(trigger.getAttribute("aria-expanded")).toBe("false")
    );
  });

  it("labels the Chinese index fallback on an English non-article route", async () => {
    pathname = "/questions";
    render(<ReaderSettingsHarness />);
    fireEvent.click(
      screen.getByRole("button", { name: READER_SETTINGS_LABEL })
    );
    const currentLanguage = await screen.findByText("English", {
      selector: '[aria-current="true"]',
    });
    expect(currentLanguage.className).toContain("bg-card");
    expect(currentLanguage.className).toContain("text-foreground");
    expect(currentLanguage.className).toContain("shadow-paper");
    expect(
      (
        await screen.findByRole("link", { name: "繁體中文文章 →" })
      ).getAttribute("href")
    ).toBe("/zh-TW/articles");
  });

  it("shows reading controls when the route supplies article navigation", async () => {
    render(<ReaderSettingsHarness nav={{ headings: [], slug: "sample" }} />);
    fireEvent.click(
      screen.getByRole("button", { name: READER_SETTINGS_LABEL })
    );
    expect(
      await screen.findByRole("region", { name: "Focus mode" })
    ).not.toBeNull();
    expect(
      screen.getByRole("region", { name: "Tap to scroll" })
    ).not.toBeNull();
  });

  it("keeps the Chinese index link inside the scrollable article settings", async () => {
    pathname = "/articles/example";
    render(<ReaderSettingsHarness nav={{ headings: [], slug: "example" }} />);
    fireEvent.click(
      screen.getByRole("button", { name: READER_SETTINGS_LABEL })
    );
    const dialog = await screen.findByRole("dialog");
    expect(dialog.classList.contains("overflow-y-auto")).toBe(true);
    expect(dialog.classList.contains("max-h-(--available-height)")).toBe(true);
    const link = within(dialog).getByRole("link", { name: "繁體中文文章 →" });
    expect(link.getAttribute("href")).toBe("/zh-TW/articles");
  });

  it("opens the popover on trigger click", async () => {
    render(<ReaderSettingsHarness />);
    const btn = screen.getByRole("button", { name: READER_SETTINGS_LABEL });
    fireEvent.click(btn);
    await waitFor(() => expect(btn.getAttribute("aria-expanded")).toBe("true"));
  });

  it("toggles the popover on T keydown", async () => {
    const { unmount } = render(<ReaderSettingsHarness />, {
      reactStrictMode: true,
    });
    const btn = screen.getByRole("button", { name: READER_SETTINGS_LABEL });
    fireEvent.keyDown(document, { key: "t" });
    await waitFor(() => expect(btn.getAttribute("aria-expanded")).toBe("true"));
    fireEvent.keyDown(document, { key: "T" });
    await waitFor(() =>
      expect(btn.getAttribute("aria-expanded")).toBe("false")
    );
    unmount();
    expect(fireEvent.keyDown(document, { key: "t" })).toBe(true);
  });

  it("does not capture T from editable fields", () => {
    render(
      <ReaderSettingsHarness>
        <input aria-label="Title" type="text" />
        <textarea aria-label="Description" />
        <select aria-label="Choice">
          <option>First</option>
        </select>
        <div contentEditable data-testid="editor" />
      </ReaderSettingsHarness>
    );
    const btn = screen.getByRole("button", { name: READER_SETTINGS_LABEL });
    for (const field of [
      screen.getByLabelText("Title"),
      screen.getByLabelText("Description"),
      screen.getByLabelText("Choice"),
      screen.getByTestId("editor"),
    ]) {
      expect(fireEvent.keyDown(field, { key: "t" })).toBe(true);
      expect(btn.getAttribute("aria-expanded")).toBe("false");
    }
  });

  it("keeps every reading option operable and marks the chosen values selected", async () => {
    render(<ReaderSettingsHarness nav={{ headings: [], slug: "sample" }} />);
    fireEvent.click(
      screen.getByRole("button", { name: READER_SETTINGS_LABEL })
    );
    const dialog = await screen.findByRole("dialog", {
      name: READER_SETTINGS_LABEL,
    });
    const panel = within(dialog);
    expect(
      panel.getByRole("radiogroup", { name: "Select theme" })
    ).toBeTruthy();
    expect(
      panel.getByRole("radiogroup", { name: "Select text size" })
    ).toBeTruthy();
    expect(
      panel.getByRole("radio", { name: "Light" }).getAttribute("aria-checked")
    ).toBe("true");
    expect(
      panel.getByRole("radio", { name: "M" }).getAttribute("aria-checked")
    ).toBe("true");

    fireEvent.click(panel.getByRole("radio", { name: "Dark" }));
    await waitFor(() => expect(readStorage().mode).toBe("dark"));
    expect(
      panel.getByRole("radio", { name: "Dark" }).getAttribute("aria-checked")
    ).toBe("true");
    expect(
      panel.getByRole("radio", { name: "Light" }).getAttribute("aria-checked")
    ).toBe("false");

    fireEvent.click(panel.getByRole("radio", { name: "L" }));
    await waitFor(() => expect(readStorage().textSize).toBe("l"));

    const leading = panel.getByLabelText("Line spacing") as HTMLSelectElement;
    const measure = panel.getByLabelText("Line width") as HTMLSelectElement;
    expect(leading.value).toBe("standard");
    expect(measure.value).toBe("67");
    fireEvent.change(leading, { target: { value: "relaxed" } });
    expect(readStorage().leading).toBe("relaxed");
    fireEvent.change(measure, { target: { value: "72" } });
    expect(readStorage().measure).toBe("72");

    fireEvent.click(panel.getByRole("switch", { name: TAP_TO_SCROLL_LABEL }));
    expect(readStorage().tapToScroll).toBe(true);
  });

  it("enters focus mode from the panel and closes it", async () => {
    render(<ReaderSettingsHarness nav={{ headings: [], slug: "sample" }} />);
    const btn = screen.getByRole("button", { name: READER_SETTINGS_LABEL });
    fireEvent.click(btn);
    fireEvent.click(await screen.findByRole("switch", { name: FOCUS_LABEL }));

    await waitFor(() =>
      expect(btn.getAttribute("aria-expanded")).toBe("false")
    );
    expect(readStorage().focusMode).toBe(true);
  });
});

// ── tap-to-scroll hit-test ──────────────────────────────────────────────────

describe("resolveTapAction", () => {
  const VH = 1000;

  it("scrolls up for a tap in the top edge band", () => {
    expect(
      resolveTapAction({
        clientY: 100,
        viewportHeight: VH,
        isInteractive: false,
        moved: false,
      })
    ).toBe("up");
  });

  it("scrolls down for a tap in the bottom edge band", () => {
    expect(
      resolveTapAction({
        clientY: 900,
        viewportHeight: VH,
        isInteractive: false,
        moved: false,
      })
    ).toBe("down");
  });

  it("does nothing for a tap in the central reading zone", () => {
    expect(
      resolveTapAction({
        clientY: 500,
        viewportHeight: VH,
        isInteractive: false,
        moved: false,
      })
    ).toBe("none");
  });

  it("does nothing when the tap lands on an interactive element", () => {
    expect(
      resolveTapAction({
        clientY: 100,
        viewportHeight: VH,
        isInteractive: true,
        moved: false,
      })
    ).toBe("none");
  });

  it("measures edge bands below the sticky header", () => {
    const base = { viewportHeight: 320, isInteractive: false, moved: false };
    expect(resolveTapAction({ ...base, clientY: 106, stickyBottom: 92 })).toBe(
      "up"
    );
    expect(resolveTapAction({ ...base, clientY: 80, stickyBottom: 92 })).toBe(
      "none"
    );
    expect(resolveTapAction({ ...base, clientY: 200, stickyBottom: 92 })).toBe(
      "none"
    );
    expect(resolveTapAction({ ...base, clientY: 280, stickyBottom: 92 })).toBe(
      "down"
    );
  });

  it("does nothing for a drag (moved beyond threshold)", () => {
    expect(
      resolveTapAction({
        clientY: 900,
        viewportHeight: VH,
        isInteractive: false,
        moved: true,
      })
    ).toBe("none");
  });
});
