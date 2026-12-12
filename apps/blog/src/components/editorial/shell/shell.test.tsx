import { afterEach, expect, mock, spyOn, test } from "bun:test";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { TweaksProvider, useTweaks } from "@/components/tweaks/tweaks-provider";
import {
  JOURNAL_STORAGE_KEY,
  TWEAKS_STORAGE_KEY,
} from "@/components/tweaks/types";
import { JournalShell, useJournal } from "./index";

afterEach(() => {
  cleanup();
  localStorage.clear();
  mock.restore();
});

function Article() {
  const { gloss, lang } = useJournal();

  return (
    <>
      <p id="first" key={`${lang}-first`}>
        {lang === "en" ? "First paragraph" : "第一段"}
      </p>
      <p data-journal-paragraph="second" id={`${lang}-second`} key={lang}>
        {lang === "en" ? "Second paragraph" : "第二段"}
      </p>
      {gloss ? <p>Gloss</p> : null}
    </>
  );
}

function showArticle() {
  return render(
    <JournalShell search={<button type="button">Find in journal</button>}>
      <Article />
    </JournalShell>
  );
}

function preferencesSummary() {
  const summary = screen.getByText("Preferences").closest("summary");
  if (!summary) {
    throw new Error("Missing preferences summary");
  }
  return summary;
}

test("renders the navigation, search slot and a skip link to main", () => {
  showArticle();
  expect(
    screen.getByRole("link", { name: "Howardism home" }).getAttribute("href")
  ).toBe("/");
  for (const [name, href] of [
    ["Essays & Notes", "/essays"],
    ["Concept Maps", "/concepts"],
    ["Open Questions", "/open-questions"],
    ["Reading List", "/reading-list"],
    ["Articles", "/articles"],
  ]) {
    expect(screen.getByRole("link", { name }).getAttribute("href")).toBe(href);
  }
  expect(
    screen.queryByRole("button", { name: "Find in journal" })
  ).not.toBeNull();
  const main = screen.getByRole("main");
  expect(main.textContent).toContain("First paragraph");
  expect(
    screen.getByRole("link", { name: "Skip to content" }).getAttribute("href")
  ).toBe(`#${main.id}`);
});

test("passes the current language to the default search trigger", () => {
  render(
    <JournalShell>
      <Article />
    </JournalShell>
  );
  expect(screen.getByRole("button", { name: "Search site" })).not.toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "繁體中文" }));
  expect(screen.getByRole("button", { name: "搜尋本站" })).not.toBeNull();
});

test("updates preferences, exposes gloss state and restores the settings on remount", () => {
  const article = showArticle();
  const summary = preferencesSummary();
  fireEvent.click(summary);
  const theme = screen.getByLabelText("Theme");
  fireEvent.change(theme, { target: { value: "dark" } });
  fireEvent.change(screen.getByLabelText("Type size"), {
    target: { value: "l" },
  });
  fireEvent.change(screen.getByLabelText("Line spacing"), {
    target: { value: "relaxed" },
  });
  fireEvent.change(screen.getByLabelText("Line width"), {
    target: { value: "72" },
  });
  fireEvent.click(screen.getByRole("checkbox", { name: "Show glosses" }));
  expect(screen.queryByText("Gloss")).not.toBeNull();
  fireEvent.keyDown(theme, { key: "Escape" });
  expect(summary.parentElement?.hasAttribute("open")).toBe(false);
  expect(document.activeElement).toBe(summary);
  fireEvent.click(screen.getByRole("button", { name: "繁體中文" }));
  article.unmount();

  const remounted = showArticle();
  const shell = remounted.container.querySelector(".journal");
  expect(shell?.getAttribute("data-theme")).toBe("dark");
  expect(shell?.getAttribute("data-text-size")).toBe("l");
  expect(shell?.getAttribute("data-leading")).toBe("relaxed");
  expect(shell?.getAttribute("data-measure")).toBe("72");
  expect(shell?.getAttribute("lang")).toBe("zh-Hant");
  expect(screen.queryByText("Gloss")).not.toBeNull();
  expect(screen.queryByRole("link", { name: "文章與筆記" })).not.toBeNull();
  expect(screen.getByRole("link", { name: "文章" }).getAttribute("href")).toBe(
    "/zh-TW/articles"
  );
  expect(
    screen
      .getByRole("button", { name: "繁體中文" })
      .getAttribute("aria-pressed")
  ).toBe("true");
});

test("recovers safely from invalid persisted preferences", () => {
  localStorage.setItem(
    JOURNAL_STORAGE_KEY,
    JSON.stringify({ lang: "fr", theme: "unknown", size: false, measure: 72 })
  );
  const { container } = showArticle();
  const shell = container.querySelector(".journal");
  expect(shell?.getAttribute("data-theme")).toBe("light");
  expect(shell?.getAttribute("data-text-size")).toBe("m");
  expect(shell?.getAttribute("data-measure")).toBe("67");
  expect(shell?.getAttribute("lang")).toBe("en");
});

function SharedControls() {
  const { state, setMode } = useTweaks();
  return (
    <>
      <output aria-label="Shared text size">{state.textSize}</output>
      <button onClick={() => setMode("sepia")} type="button">
        Use sepia
      </button>
    </>
  );
}

test("shares the parent store in both directions and persists only to the shared key", () => {
  localStorage.setItem(JOURNAL_STORAGE_KEY, JSON.stringify({ size: "small" }));
  render(
    <TweaksProvider>
      <SharedControls />
      <JournalShell search={null}>
        <Article />
      </JournalShell>
    </TweaksProvider>
  );
  fireEvent.click(preferencesSummary());
  const size = screen.getByRole<HTMLSelectElement>("combobox", {
    name: "Type size",
  });
  expect(size.value).toBe("s");
  fireEvent.change(size, { target: { value: "l" } });
  expect(screen.getByLabelText("Shared text size").textContent).toBe("l");
  fireEvent.click(screen.getByRole("button", { name: "Use sepia" }));
  expect(
    screen.getByRole<HTMLSelectElement>("combobox", { name: "Theme" }).value
  ).toBe("sepia");
  expect(document.documentElement.dataset.theme).toBe("sepia");
  expect(
    JSON.parse(localStorage.getItem(TWEAKS_STORAGE_KEY) ?? "{}")
  ).toMatchObject({
    mode: "sepia",
    textSize: "l",
  });
  expect(localStorage.getItem(JOURNAL_STORAGE_KEY)).toBe(
    JSON.stringify({ size: "small" })
  );
});

test("exposes a keyboard-focusable exit when essay focus mode is enabled", () => {
  render(
    <JournalShell search={null}>
      <div className="er-reader">
        <Article />
      </div>
    </JournalShell>
  );
  const summary = preferencesSummary();
  fireEvent.click(summary);
  fireEvent.click(screen.getByRole("checkbox", { name: "Focus mode" }));
  const exit = screen.getByRole("button", { name: "Exit focus mode" });
  expect(document.activeElement).toBe(exit);
  expect(document.documentElement.dataset.focusMode).toBe("true");
  fireEvent.click(exit);
  expect(document.documentElement.dataset.focusMode).toBeUndefined();
  expect(document.activeElement).toBe(summary);
  expect(screen.queryByRole("button", { name: "Exit focus mode" })).toBeNull();
});

test("closes preferences on outside pointer interaction or keyboard focus", () => {
  showArticle();
  const summary = preferencesSummary();
  const search = screen.getByRole("button", { name: "Find in journal" });
  fireEvent.click(summary);
  fireEvent.pointerDown(screen.getByLabelText("Theme"));
  expect(summary.parentElement?.hasAttribute("open")).toBe(true);
  fireEvent.pointerDown(search);
  expect(summary.parentElement?.hasAttribute("open")).toBe(false);
  fireEvent.click(summary);
  search.focus();
  expect(summary.parentElement?.hasAttribute("open")).toBe(false);
});

test.each([
  ["first", "First paragraph", "第一段"],
  ["second", "Second paragraph", "第二段"],
])(
  "restores the position of the %s paragraph after translation",
  (_id, original, translated) => {
    showArticle();
    spyOn(HTMLElement.prototype, "getClientRects").mockImplementation(function (
      this: HTMLElement
    ) {
      return [this.getBoundingClientRect()] as unknown as DOMRectList;
    });
    spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
      function (this: HTMLElement) {
        if (this.tagName === "HEADER") {
          return new DOMRect(0, 0, 500, 50);
        }
        const positions = new Map([
          [original, 30],
          [translated, 170],
        ]);
        return new DOMRect(
          0,
          positions.get(this.textContent ?? "") ?? -200,
          500,
          80
        );
      }
    );
    const scrollBy = spyOn(window, "scrollBy").mockImplementation(
      () => undefined
    );
    fireEvent.click(screen.getByRole("button", { name: "繁體中文" }));
    expect(screen.queryByText(translated)).not.toBeNull();
    expect(scrollBy).toHaveBeenCalledWith({ behavior: "instant", top: 140 });
  }
);

test("commits the translation and anchor inside the native view transition while keeping focus", async () => {
  const { container } = showArticle();
  const descriptor = Object.getOwnPropertyDescriptor(
    document,
    "startViewTransition"
  );
  const { promise, resolve } = Promise.withResolvers<void>();
  let commit: (() => void | Promise<void>) | undefined;
  const start = mock((update: () => void | Promise<void>) => {
    commit = update;
    return {
      finished: promise,
      ready: promise,
      skipTransition: resolve,
    };
  });
  Object.defineProperty(document, "startViewTransition", {
    configurable: true,
    value: start,
  });
  spyOn(HTMLElement.prototype, "getClientRects").mockImplementation(function (
    this: HTMLElement
  ) {
    return [this.getBoundingClientRect()] as unknown as DOMRectList;
  });
  spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
    function (this: HTMLElement) {
      if (this.tagName === "HEADER") {
        return new DOMRect(0, 0, 500, 50);
      }
      const top = this.id === "en-second" ? 30 : 170;
      return new DOMRect(0, this.id === "first" ? -200 : top, 500, 80);
    }
  );
  const scrollBy = spyOn(window, "scrollBy").mockImplementation(
    () => undefined
  );
  try {
    const toggle = screen.getByRole("button", { name: "繁體中文" });
    const shell = container.querySelector(".journal");
    toggle.focus();
    fireEvent.click(toggle);
    expect(start).toHaveBeenCalledTimes(1);
    expect(shell?.getAttribute("lang")).toBe("en");
    expect(scrollBy).not.toHaveBeenCalled();
    const update = commit;
    if (!update) {
      throw new Error("Missing view transition update callback");
    }
    await act(async () => {
      const result = update();
      expect(shell?.getAttribute("lang")).toBe("zh-Hant");
      expect(scrollBy).toHaveBeenCalledWith({ behavior: "instant", top: 140 });
      expect(document.activeElement).toBe(toggle);
      await result;
    });
    resolve();
    await promise;
    expect(
      document.documentElement.hasAttribute("data-journal-language-transition")
    ).toBe(false);
  } finally {
    if (descriptor) {
      Object.defineProperty(document, "startViewTransition", descriptor);
    } else {
      Reflect.deleteProperty(document, "startViewTransition");
    }
  }
});
