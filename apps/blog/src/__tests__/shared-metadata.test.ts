import { describe, expect, mock, test } from "bun:test";
import { readFile } from "node:fs/promises";

import {
  buildPageMetadata,
  feedAlternates,
} from "../app/(blog)/shared-metadata";
import {
  DEFAULT_OG_IMAGE,
  SITE_NAME,
  TWITTER_USERNAME,
} from "../app/constants";
import { env } from "../config/env";

const page = {
  path: "/notes",
  title: "Notes",
  description: "A collection of notes.",
};

describe("shared metadata", () => {
  test("uses wiki-first site titles", async () => {
    // next/font only resolves inside the Next compiler; stub the loaders.
    const font = () => ({ className: "", variable: "" });
    mock.module("next/font/google", () => ({
      Fraunces: font,
      DM_Sans: font,
      JetBrains_Mono: font,
      Newsreader: font,
    }));
    const { metadata } = await import("../app/(blog)/layout");
    expect(metadata.title).toEqual({
      template: "%s — Howardism",
      default: "Howardism — a wiki of notes and essays",
    });
  });

  test("builds canonical, feed and language alternates and site-wide social metadata", () => {
    const canonical = new URL(page.path, env.NEXT_PUBLIC_DOMAIN_NAME).href;
    const languages = {
      en: canonical,
      "zh-TW": new URL("/zh-TW/notes", canonical).href,
      "x-default": canonical,
    };
    const metadata = buildPageMetadata({ ...page, languages });

    expect(metadata).toMatchObject({
      title: page.title,
      description: page.description,
      alternates: { canonical, types: feedAlternates, languages },
      openGraph: {
        type: "website",
        siteName: SITE_NAME,
        locale: "en_GB",
        title: page.title,
        description: page.description,
        url: canonical,
        images: [DEFAULT_OG_IMAGE],
      },
      twitter: {
        card: "summary_large_image",
        site: TWITTER_USERNAME,
        creator: TWITTER_USERNAME,
        images: [{ url: DEFAULT_OG_IMAGE.url, alt: DEFAULT_OG_IMAGE.alt }],
      },
    });
  });

  test("uses the supplied image for both social previews", () => {
    const image = { url: "/notes-hero.webp", width: 1600, height: 900 };
    const metadata = buildPageMetadata({ ...page, image });

    expect(metadata.openGraph?.images).toEqual([image]);
    expect(metadata.twitter?.images).toMatchObject([{ url: image.url }]);
  });

  test("emits robots directives only for noindex pages", () => {
    expect(buildPageMetadata(page)).not.toHaveProperty("robots");
    expect(
      buildPageMetadata({ ...page, noindex: false, follow: false })
    ).not.toHaveProperty("robots");
    expect(buildPageMetadata({ ...page, noindex: true }).robots).toEqual({
      index: false,
      follow: false,
    });
    expect(
      buildPageMetadata({ ...page, noindex: true, follow: true }).robots
    ).toEqual({ index: false, follow: true });
  });

  test("points to a 1200 × 630 PNG with alt text", async () => {
    expect(DEFAULT_OG_IMAGE).toMatchObject({
      url: "/og-default.png",
      width: 1200,
      height: 630,
    });
    expect(DEFAULT_OG_IMAGE.alt.trim()).not.toBe("");

    const image = await readFile(
      new URL("../../public/og-default.png", import.meta.url)
    );
    expect(image.toString("hex", 0, 8)).toBe("89504e470d0a1a0a");
    expect(image.toString("ascii", 12, 16)).toBe("IHDR");
    expect(image.readUInt32BE(16)).toBe(1200);
    expect(image.readUInt32BE(20)).toBe(630);
  });
});
