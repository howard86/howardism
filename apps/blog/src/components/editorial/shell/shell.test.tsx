import { afterEach, beforeEach, expect, mock, spyOn, test } from "bun:test";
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

beforeEach(() => {
  localStorage.removeItem(JOURNAL_STORAGE_KEY);
  localStorage.removeItem(TWEAKS_STORAGE_KEY);
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  mock.restore();
});

function Article() {
  const { gloss, lang } = useJournal();

  return (
    <>
      <section id="first" key={`${lang}-first`}>
        {lang === "en" ? "First paragraph" : "第一段"}
      </section>
      <section id="second" key={lang}>
        {lang === "en" ? "Second paragraph" : "第二段"}
      </section>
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
    ["Essays", "/essays"],
    ["Concept Maps", "/concepts"],
    ["Reading Paths", "/paths"],
    ["Open Questions", "/questions"],
    ["Reading List", "/reading-list"],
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

test.each([
  ["en", "Search site"],
  ["zh-TW", "搜尋本站"],
] as const)("lazily opens search from the %s Journal", (lang, name) => {
  render(
    <JournalShell>
      <Article />
    </JournalShell>
  );
  if (lang === "zh-TW") {
    fireEvent.click(screen.getByRole("button", { name: "繁體中文" }));
  }
  expect(screen.queryByTestId("dynamic-component")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name }));
  expect(screen.getByTestId("dynamic-component")).toBeTruthy();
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
  expect(shell?.getAttribute("lang")).toBe("zh-TW");
  expect(screen.queryByText("Gloss")).not.toBeNull();
  expect(screen.queryByRole("link", { name: "長篇文章" })).not.toBeNull();
  expect(
    screen
      .getByRole("button", { name: "繁體中文" })
      .getAttribute("aria-pressed")
  ).toBe("true");
});

test("migrates legacy Traditional Chinese without losing other preferences", () => {
  const legacy = JSON.stringify({
    lang: "zh-Hant",
    theme: "sepia",
    size: "small",
    gloss: true,
  });
  localStorage.setItem(JOURNAL_STORAGE_KEY, legacy);
  const { container } = showArticle();
  const shell = container.querySelector(".journal");
  expect(shell?.getAttribute("lang")).toBe("zh-TW");
  expect(shell?.getAttribute("data-theme")).toBe("sepia");
  expect(shell?.getAttribute("data-text-size")).toBe("s");
  expect(screen.getByText("Gloss")).toBeTruthy();
  fireEvent.click(screen.getByText("閱讀偏好"));
  fireEvent.change(screen.getByLabelText("行寬"), { target: { value: "72" } });
  expect(
    JSON.parse(localStorage.getItem(TWEAKS_STORAGE_KEY) ?? "")
  ).toMatchObject({
    journalLang: "zh-TW",
    mode: "sepia",
    textSize: "s",
    gloss: true,
    measure: "72",
  });
  expect(localStorage.getItem(JOURNAL_STORAGE_KEY)).toBe(legacy);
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

test("shares preferences in both directions with the parent tweaks provider", () => {
  render(
    <TweaksProvider>
      <SharedControls />
      <JournalShell search={null}>
        <Article />
      </JournalShell>
    </TweaksProvider>
  );
  fireEvent.click(screen.getByRole("button", { name: "Use sepia" }));
  fireEvent.click(preferencesSummary());
  expect(
    screen.getByRole<HTMLSelectElement>("combobox", { name: "Theme" }).value
  ).toBe("sepia");
  fireEvent.change(screen.getByLabelText("Type size"), {
    target: { value: "l" },
  });
  expect(screen.getByLabelText("Shared text size").textContent).toBe("l");
  expect(document.documentElement.dataset.textSize).toBe("l");
});

test("focus mode hides the header and restores keyboard focus on exit", () => {
  showArticle();
  const summary = preferencesSummary();
  fireEvent.click(summary);
  fireEvent.click(screen.getByRole("checkbox", { name: "Focus mode" }));
  const exit = screen.getByRole("button", { name: "Exit focus mode" });
  expect(document.activeElement).toBe(exit);
  expect(
    screen.queryByRole("navigation", { name: "Journal navigation" })
  ).toBeNull();
  expect(document.documentElement.dataset.focusMode).toBe("true");
  fireEvent.click(exit);
  expect(document.activeElement).toBe(summary);
  expect(
    screen.getByRole("navigation", { name: "Journal navigation" })
  ).toBeTruthy();
  expect(document.documentElement.dataset.focusMode).toBeUndefined();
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
  "restores the position of the %s section after translation",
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
      const top = this.textContent === "Second paragraph" ? 30 : 170;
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
      expect(shell?.getAttribute("lang")).toBe("zh-TW");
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
