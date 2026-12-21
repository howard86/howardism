import { afterEach, describe, expect, it } from "bun:test";
import { cleanup, render, screen } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";

import { DataGrid } from "@/components/howardism/data-grid";
import { HalfDisc } from "@/components/howardism/half-disc";
import { Ph } from "@/components/howardism/ph";

const STYLE_ATTR = /style="(?<style>[^"]*)"/u;

afterEach(() => {
  cleanup();
});

describe("half-disc", () => {
  it("renders right-aligned by default", () => {
    render(<HalfDisc />);
    const disc = screen.getByTestId("half-disc");
    expect(disc).toBeDefined();
    expect(disc.dataset.align).toBe("right");
  });

  it("renders left-aligned when align=left", () => {
    render(<HalfDisc align="left" />);
    const disc = screen.getByTestId("half-disc");
    expect(disc.dataset.align).toBe("left");
  });

  it("applies className", () => {
    render(<HalfDisc className="bleed-left" />);
    expect(screen.getByTestId("half-disc").className).toContain("bleed-left");
  });
});

describe("data-grid", () => {
  it("renders labels and values in correct order", () => {
    render(
      <DataGrid
        rows={[
          ["Published", "2024-01-01"],
          ["Filed", "Engineering"],
        ]}
      />
    );
    expect(screen.getByTestId("data-grid").textContent).toBe(
      "Published2024-01-01FiledEngineering"
    );
  });

  it("applies className to root element", () => {
    render(<DataGrid className="extra" rows={[["k", "v"]]} />);
    expect(screen.getByTestId("data-grid").className).toContain("extra");
  });

  it("uses the two-column split by default", () => {
    render(<DataGrid rows={[["k", "v"]]} />);
    const grid = screen.getByTestId("data-grid");
    expect(grid.className).toContain("grid-cols-[auto_1fr]");
    expect(grid.className).not.toContain("grid-cols-1");
  });

  it("stacks label over value below 480px when stack is set", () => {
    render(<DataGrid rows={[["k", "v"]]} stack />);
    const grid = screen.getByTestId("data-grid");
    expect(grid.className).toContain("grid-cols-1");
    expect(grid.className).toContain("min-[480px]:grid-cols-[auto_1fr]");
  });
});

describe("ph", () => {
  it("renders label text", () => {
    render(<Ph aspect="4/5" label="portrait · 4x5" tone={0} />);
    expect(screen.getByTestId("ph").textContent).toContain("portrait · 4x5");
  });

  it("applies correct aspect ratio data attribute", () => {
    render(<Ph aspect="3/4" label="img" tone={1} />);
    expect(screen.getByTestId("ph").dataset.aspect).toBe("3/4");
  });

  it("maps tone index onto palette (mod 5)", () => {
    // Server markup keeps the raw style string; happy-dom drops oklch() values.
    const styleOf = (tone: number) =>
      STYLE_ATTR.exec(renderToStaticMarkup(<Ph label="x" tone={tone} />))
        ?.groups?.style;

    expect(styleOf(7)).toBeDefined();
    expect(styleOf(7)).toBe(styleOf(2));
    expect(styleOf(2)).not.toBe(styleOf(3));
  });

  it("renders meta string when provided", () => {
    render(<Ph label="dive" meta="f/8 · 1/125 · 18m" tone={0} />);
    expect(screen.getByTestId("ph").textContent).toContain("f/8 · 1/125 · 18m");
  });
});
