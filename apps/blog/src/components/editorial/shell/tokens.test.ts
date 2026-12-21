import { expect, test } from "bun:test";
import { readFile } from "node:fs/promises";

const journalCss = await readFile(
  new URL("./tokens.css", import.meta.url),
  "utf8"
);
const shellCss = await readFile(
  new URL("./shell.css", import.meta.url),
  "utf8"
);
const sharedCss = await readFile(
  new URL(
    "../../../../../../packages/ui/src/styles/globals.css",
    import.meta.url
  ),
  "utf8"
);

const DECLARATION = /^\s*(?<name>--[\w-]+):\s*(?<value>[^;]+);/gmu;
const OKLCH =
  /^oklch\((?<lightness>[\d.]+) (?<chroma>[\d.]+) (?<hue>[\d.]+)\)$/u;
const HEX = /^#(?<red>[\da-f]{2})(?<green>[\da-f]{2})(?<blue>[\da-f]{2})$/iu;
const ALIAS = /^var\((?<name>--[\w-]+)\)$/u;
const MIX =
  /^color-mix\(\s*in oklab,\s*var\((?<first>--[\w-]+)\) (?<weight>\d+)%\s*,\s*var\((?<second>--[\w-]+)\)\s*\)$/u;
const LOCAL_SCALE = /--(?:reading-size|leading|measure):/u;
const CHINESE_MEASURE =
  /:lang\(zh\)\s*\{\s*--measure: var\(--measure-chinese\);/u;
const SEARCH_ACCENT_OVERRIDE =
  /\[data-journal-search\][^{]*\{[^}]*--accent\s*:/u;

type Color = readonly [lightness: number, greenRed: number, blueYellow: number];

function declarations(css: string, rule: string) {
  const block = css.split(`${rule} {`)[1]?.split("}")[0];
  if (!block) {
    throw new Error(`Missing CSS rule ${rule}`);
  }
  return Array.from(
    block.matchAll(DECLARATION),
    ([, name, value]) => [name, value.trim()] as const
  );
}

function linearChannel(hex: string) {
  const channel = Number.parseInt(hex, 16) / 255;
  return channel <= 0.040_45
    ? channel / 12.92
    : ((channel + 0.055) / 1.055) ** 2.4;
}

function resolveColor(tokens: Map<string, string>, name: string): Color {
  const value = tokens.get(name) ?? "";
  const alias = ALIAS.exec(value);
  if (alias) {
    return resolveColor(tokens, alias[1]);
  }
  const mix = MIX.exec(value);
  if (mix) {
    const [firstLightness, firstGreenRed, firstBlueYellow] = resolveColor(
      tokens,
      mix[1]
    );
    const [secondLightness, secondGreenRed, secondBlueYellow] = resolveColor(
      tokens,
      mix[3]
    );
    const ratio = Number(mix[2]) / 100;
    return [
      firstLightness * ratio + secondLightness * (1 - ratio),
      firstGreenRed * ratio + secondGreenRed * (1 - ratio),
      firstBlueYellow * ratio + secondBlueYellow * (1 - ratio),
    ];
  }
  const oklch = OKLCH.exec(value);
  if (oklch) {
    const angle = (Number(oklch[3]) * Math.PI) / 180;
    const chroma = Number(oklch[2]);
    return [
      Number(oklch[1]),
      chroma * Math.cos(angle),
      chroma * Math.sin(angle),
    ];
  }
  const hex = HEX.exec(value);
  if (hex) {
    const red = linearChannel(hex[1]);
    const green = linearChannel(hex[2]);
    const blue = linearChannel(hex[3]);
    const long = Math.cbrt(
      0.412_221_470_8 * red + 0.536_332_536_3 * green + 0.051_445_992_9 * blue
    );
    const medium = Math.cbrt(
      0.211_903_498_2 * red + 0.680_699_545_1 * green + 0.107_396_956_6 * blue
    );
    const short = Math.cbrt(
      0.088_302_461_9 * red + 0.281_718_837_6 * green + 0.629_978_700_5 * blue
    );
    return [
      0.210_454_255_3 * long + 0.793_617_785 * medium - 0.004_072_046_8 * short,
      1.977_998_495_1 * long - 2.428_592_205 * medium + 0.450_593_709_9 * short,
      0.025_904_037_1 * long + 0.782_771_766_2 * medium - 0.808_675_766 * short,
    ];
  }
  throw new Error(`Unsupported color for ${name} (${value})`);
}

function clampChannel(channel: number) {
  return Math.max(0, Math.min(1, channel));
}

function luminance([lightness, greenRed, blueYellow]: Color) {
  const long =
    (lightness + 0.396_337_777_4 * greenRed + 0.215_803_757_3 * blueYellow) **
    3;
  const medium =
    (lightness - 0.105_561_345_8 * greenRed - 0.063_854_172_8 * blueYellow) **
    3;
  const short =
    (lightness - 0.089_484_177_5 * greenRed - 1.291_485_548 * blueYellow) ** 3;
  const red = clampChannel(
    4.076_741_662_1 * long - 3.307_711_591_3 * medium + 0.230_969_929_2 * short
  );
  const green = clampChannel(
    -1.268_438_004_6 * long + 2.609_757_401_1 * medium - 0.341_319_396_5 * short
  );
  const blue = clampChannel(
    -0.004_196_086_3 * long - 0.703_418_614_7 * medium + 1.707_614_701 * short
  );
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

const light = declarations(sharedCss, "[data-reading-preview]");
const journal = declarations(journalCss, ".journal");
for (const [theme, overrides] of [
  ["light", []],
  [
    "sepia",
    declarations(sharedCss, '[data-reading-preview][data-theme="sepia"]'),
  ],
  [
    "dark",
    declarations(sharedCss, '[data-reading-preview][data-theme="dark"]'),
  ],
] as const) {
  test(`${theme} meets AAA contrast for text and AA for component boundaries`, () => {
    const tokens = new Map([...light, ...overrides, ...journal]);
    for (const background of ["--paper", "--surface"]) {
      for (const foreground of [
        "--ink",
        "--muted-ink",
        "--accent",
        "--question",
        "--rule",
      ]) {
        const front = luminance(resolveColor(tokens, foreground));
        const back = luminance(resolveColor(tokens, background));
        const contrast =
          (Math.max(front, back) + 0.05) / (Math.min(front, back) + 0.05);
        expect(
          contrast,
          `${foreground} on ${background}`
        ).toBeGreaterThanOrEqual(foreground === "--rule" ? 3 : 7);
      }
    }
  });
}

test("journal colors use semantic theme tokens", () => {
  expect(journalCss).toContain("--paper: var(--background);");
  expect(journalCss).toContain("--surface: var(--background-2);");
  expect(journalCss).toContain("--ink: var(--foreground);");
  expect(journalCss).toContain("var(--brand)");
  expect(journalCss).not.toContain("data-theme");
  expect(sharedCss).toContain(':root[data-theme="sepia"]');
});

test("the journal search hover color preserves the shared focus outline", () => {
  expect(shellCss).toContain("[data-journal-search]");
  expect(shellCss).not.toMatch(SEARCH_ACCENT_OVERRIDE);
  expect(journalCss).toContain("outline: 2px solid var(--accent);");
});

test("journal and article prose share responsive reading tokens", () => {
  expect(journalCss).not.toMatch(LOCAL_SCALE);

  const desktop = new Map(
    declarations(sharedCss, ":where(:root, [data-reading-preview])")
  );
  const mobile = new Map(
    declarations(sharedCss, "@media (max-width: 39.999rem)")
  );
  const number = (tokens: Map<string, string>, name: string) =>
    Number.parseFloat(tokens.get(name) ?? "");

  // Small screens get a smaller, tighter reading scale than the desktop default.
  expect(number(mobile, "--reading-base-size")).toBeGreaterThan(0);
  expect(number(mobile, "--reading-base-size")).toBeLessThan(
    number(desktop, "--reading-base-size")
  );
  expect(number(mobile, "--leading")).toBeGreaterThan(1);
  expect(number(mobile, "--leading")).toBeLessThan(
    number(desktop, "--leading")
  );
  expect(sharedCss).toMatch(CHINESE_MEASURE);
  expect(sharedCss).toContain("max-inline-size: min(100%, var(--measure));");
});
