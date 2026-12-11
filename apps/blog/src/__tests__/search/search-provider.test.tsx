import { afterEach, describe, expect, it, mock, spyOn } from "bun:test";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { renderToString } from "react-dom/server";

import { SearchProvider } from "@/components/search/search-provider";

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
