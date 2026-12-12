import { expect, test } from "bun:test";
import { readFile } from "node:fs/promises";

const css = await readFile(new URL("./tokens.css", import.meta.url), "utf8");
const tokenPattern = /--(?<name>[\w-]+):\s*#(?<hex>[\da-f]{6})\b/giu;
const channelsPattern = /[\da-f]{2}/giu;

function luminance(hex: string): number {
  const [red = 0, green = 0, blue = 0] = (hex.match(channelsPattern) ?? []).map(
    (channel) => {
      const value = Number.parseInt(channel, 16) / 255;
      return value <= 0.040_45
        ? value / 12.92
        : ((value + 0.055) / 1.055) ** 2.4;
    }
  );
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

function contrast(first: string, second: string): number {
  const values = [luminance(first), luminance(second)];
  return (Math.max(...values) + 0.05) / (Math.min(...values) + 0.05);
}

for (const theme of ["paper", "sepia", "dark"]) {
  test(`${theme} meets AAA contrast for text and AA for component boundaries`, () => {
    const block = css
      .split(`.journal[data-theme="${theme}"] {`)[1]
      ?.split("}")[0];
    const colors = new Map(
      Array.from((block ?? "").matchAll(tokenPattern), ([, name, hex]) => [
        name,
        hex,
      ])
    );

    for (const background of ["paper", "surface"]) {
      for (const foreground of [
        "ink",
        "muted-ink",
        "accent",
        "question",
        "rule",
      ]) {
        const foregroundHex = colors.get(foreground);
        const backgroundHex = colors.get(background);
        if (!(foregroundHex && backgroundHex)) {
          throw new Error(
            `Missing ${theme} tokens for ${foreground} on ${background}`
          );
        }
        expect(contrast(foregroundHex, backgroundHex)).toBeGreaterThanOrEqual(
          foreground === "rule" ? 3 : 7
        );
      }
    }
  });
}
