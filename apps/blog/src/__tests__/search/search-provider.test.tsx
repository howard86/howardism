import { afterEach, describe, expect, it, mock, spyOn } from "bun:test";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { Drawer } from "@/components/editorial/reader/navigation";

import { SearchProvider } from "@/components/search/search-provider";
import { SearchTrigger } from "@/components/search/search-trigger";

afterEach(() => {
  cleanup();
  Reflect.deleteProperty(document, "modelContext");
});

// Both lazy children are `next/dynamic`, which the test preload renders as a
// `dynamic-component` stub. Neither mounts on load: the palette waits for the
// first open, and the WebMCP tools wait for a `document.modelContext`.
describe("SearchProvider lazy children", () => {
  it("mounts neither the palette nor the WebMCP tools in an unsupported browser", async () => {
    render(<SearchProvider>content</SearchProvider>);

    await waitFor(() => {
      expect(screen.getByText("content")).toBeDefined();
    });
    expect(screen.queryAllByTestId("dynamic-component")).toHaveLength(0);
  });

  it("mounts the WebMCP tools after hydration when modelContext exists", async () => {
    Object.defineProperty(document, "modelContext", {
      configurable: true,
      value: { registerTool: () => undefined },
    });

    const provider = <SearchProvider>content</SearchProvider>;
    const container = document.createElement("div");
    container.innerHTML = renderToString(provider);
    document.body.append(container);
    expect(container.querySelector("[data-testid]")).toBeNull();
    const onRecoverableError = mock();
    render(provider, { container, hydrate: true, onRecoverableError });

    await waitFor(() => {
      expect(screen.getAllByTestId("dynamic-component")).toHaveLength(1);
    });
    expect(onRecoverableError).not.toHaveBeenCalled();
  });

  it("leaves tools unmounted when the API property is present but unusable", () => {
    Object.defineProperty(document, "modelContext", {
      configurable: true,
      value: {},
    });
    render(<SearchProvider>content</SearchProvider>);
    expect(screen.queryAllByTestId("dynamic-component")).toHaveLength(0);
  });

  it.each([
    { lang: undefined, name: "Search site" },
    { lang: "zh-Hant" as const, name: "搜尋本站" },
  ])("opens with slash only on the focused $name trigger", ({ lang, name }) => {
    render(
      <SearchProvider lang={lang}>
        <SearchTrigger />
        <input aria-label="Text field" />
      </SearchProvider>
    );
    const field = screen.getByRole("textbox", { name: "Text field" });
    field.focus();
    expect(fireEvent.keyDown(field, { key: "/" })).toBe(true);
    expect(fireEvent.keyDown(document, { key: "/" })).toBe(true);
    expect(screen.queryByTestId("dynamic-component")).toBeNull();

    const trigger = screen.getByRole("button", { name });
    expect(trigger.getAttribute("aria-keyshortcuts")).toBe(
      "/ Control+K Meta+K"
    );
    trigger.focus();
    expect(document.activeElement).toBe(trigger);
    for (const ignored of [
      { ctrlKey: true },
      { metaKey: true },
      { altKey: true },
      { shiftKey: true },
      { isComposing: true },
      { keyCode: 229 },
      { repeat: true },
    ]) {
      expect(fireEvent.keyDown(trigger, { key: "/", ...ignored })).toBe(true);
      expect(screen.queryByTestId("dynamic-component")).toBeNull();
    }

    expect(fireEvent.keyDown(trigger, { key: "/" })).toBe(false);
    expect(screen.getAllByTestId("dynamic-component")).toHaveLength(1);
  });

  it.each([{ ctrlKey: true }, { metaKey: true }])(
    "opens directly from an editable field with %p and cleans up on detach",
    (modifier) => {
      const { unmount } = render(
        <SearchProvider>
          <input aria-label="Text field" />
        </SearchProvider>
      );
      const field = screen.getByRole("textbox", { name: "Text field" });
      expect(fireEvent.keyDown(field, { key: "k" })).toBe(true);
      expect(screen.queryAllByTestId("dynamic-component")).toHaveLength(0);

      expect(fireEvent.keyDown(field, { key: "K", ...modifier })).toBe(false);
      expect(screen.getAllByTestId("dynamic-component")).toHaveLength(1);

      unmount();
      expect(fireEvent.keyDown(document, { key: "K", ...modifier })).toBe(true);
    }
  );

  it.each([{ ctrlKey: true }, { metaKey: true }])(
    "keeps search closed while the essay drawer is modal with %p",
    (modifier) => {
      const media = spyOn(window, "matchMedia").mockReturnValue(
        Object.assign(new EventTarget(), { matches: false }) as MediaQueryList
      );
      try {
        render(
          <SearchProvider>
            <SearchTrigger />
            <Drawer
              desktopFocus=".desktop-contents"
              label="Contents"
              lang="en"
              sizingLabel="目錄"
            >
              {() => <p>Essay contents</p>}
            </Drawer>
          </SearchProvider>
        );
        fireEvent.click(screen.getByRole("button", { name: "Contents" }));
        const close = screen.getByRole("button", { name: "Close" });
        fireEvent.keyDown(close, { key: "k", ...modifier });
        expect(screen.queryByTestId("dynamic-component")).toBeNull();

        fireEvent.click(close);
        fireEvent.keyDown(document, { key: "k", ...modifier });
        expect(screen.getByTestId("dynamic-component")).toBeTruthy();
      } finally {
        cleanup();
        media.mockRestore();
      }
    }
  );

  it("consumes the warmup listener on the first modifier without opening search", () => {
    const remove = spyOn(document, "removeEventListener");
    try {
      render(<SearchProvider>content</SearchProvider>);
      const removedKeydowns = () =>
        remove.mock.calls.filter(([type]) => type === "keydown");

      fireEvent.keyDown(document, { key: "Shift", shiftKey: true });
      expect(removedKeydowns()).toHaveLength(0);
      fireEvent.keyDown(document, { key: "Control", ctrlKey: true });
      expect(removedKeydowns()).toHaveLength(1);
      fireEvent.keyDown(document, { key: "Meta", metaKey: true });
      expect(removedKeydowns()).toHaveLength(1);
      expect(screen.queryAllByTestId("dynamic-component")).toHaveLength(0);
    } finally {
      remove.mockRestore();
    }
  });
});
