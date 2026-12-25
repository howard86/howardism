import { describe, expect, it, spyOn } from "bun:test";
import type { Metadata } from "next";

import { generateMetadata as zhArticleMetadata } from "@/app/(blog)/[locale]/articles/[slug]/page";
import { metadata as zhIndexMetadata } from "@/app/(blog)/[locale]/articles/page";
import { generateMetadata as articleMetadata } from "@/app/(blog)/articles/[slug]/page";
import { generateMetadata as domainMetadata } from "@/app/(blog)/articles/domain/[domain]/page";
import { DOMAIN_META, DOMAIN_ORDER } from "@/app/(blog)/articles/domain-meta";
import { metadata as articlesIndexMetadata } from "@/app/(blog)/articles/page";
import { importArticleModule } from "@/app/(blog)/articles/render-article";
import * as articles from "@/app/(blog)/articles/service";
import { generateMetadata as tagMetadata } from "@/app/(blog)/articles/tag/[tag]/page";
import { TAG_SECTIONS } from "@/app/(blog)/articles/tag-sections";
import { feedAlternates } from "@/app/(blog)/shared-metadata";
import { DEFAULT_OG_IMAGE, SITE_NAME, TWITTER_USERNAME } from "@/app/constants";
import { env } from "@/config/env";

const base = env.NEXT_PUBLIC_DOMAIN_NAME;
const [slug] = articles
  .getTranslatedSlugs()
  .filter((candidate) => !articles.isHiddenArticleSlug(candidate, true));

function expectSiteWide(metadata: Metadata, locale = "en_GB") {
  expect(metadata.openGraph).toMatchObject({ siteName: SITE_NAME, locale });
  expect(metadata.twitter).toMatchObject({
    card: "summary_large_image",
    site: TWITTER_USERNAME,
    creator: TWITTER_USERNAME,
  });
  expect(metadata.alternates).toMatchObject({ types: feedAlternates });
}

function expectListingShareImage(metadata: Metadata, path: string) {
  const image = {
    url: `${path}/share.png`,
    width: 1200,
    height: 630,
    alt: metadata.title,
  };
  for (const images of [metadata.openGraph?.images, metadata.twitter?.images]) {
    expect(images).toEqual([expect.objectContaining(image)]);
  }
}

describe("page metadata", () => {
  it("keeps site-wide fields on /articles and pairs it with zh-TW", () => {
    const languages = {
      en: `${base}/articles`,
      "zh-TW": `${base}/zh-TW/articles`,
      "x-default": `${base}/articles`,
    };
    for (const [metadata, title, canonical, locale] of [
      [articlesIndexMetadata, "Notes and essays", languages.en, "en_GB"],
      [zhIndexMetadata, "筆記與隨筆", languages["zh-TW"], "zh_TW"],
    ] as const) {
      expectSiteWide(metadata, locale);
      expect(metadata.title).toBe(title);
      expect(metadata.alternates).toMatchObject({ canonical, languages });
      expect(metadata.openGraph).toMatchObject({
        title,
        description: metadata.description,
        url: canonical,
        images: [DEFAULT_OG_IMAGE],
      });
      expect(metadata.twitter?.images).toMatchObject([
        { url: DEFAULT_OG_IMAGE.url },
      ]);
    }
  });

  for (const domain of DOMAIN_ORDER) {
    it(`gives the ${domain} domain its own social metadata`, async () => {
      const metadata = await domainMetadata({
        params: Promise.resolve({ domain }),
      });
      const { label, metaDescription } = DOMAIN_META[domain];
      const title = `${label} notes`;
      const path = `/articles/domain/${domain}`;
      const url = `${base}${path}`;

      expectSiteWide(metadata);
      expect(metadata.title).toBe(title);
      expect(metadata.description).toBe(metaDescription);
      expect(metadata.alternates?.canonical).toBe(url);
      expect(metadata.openGraph).toMatchObject({
        title,
        description: metaDescription,
        url,
      });
      expectListingShareImage(metadata, path);
    });
  }

  for (const section of TAG_SECTIONS) {
    it(`gives the ${section.slug} tag section its own social metadata`, async () => {
      const metadata = await tagMetadata({
        params: Promise.resolve({ tag: section.slug }),
      });
      const path = `/articles/tag/${section.slug}`;
      const url = `${base}${path}`;
      const { metaTitle, metaDescription } = section;

      expectSiteWide(metadata);
      expect(metadata.title).toBe(metaTitle);
      expect(metadata.description).toBe(metaDescription);
      expect(metadata.alternates?.canonical).toBe(url);
      expect(metadata.openGraph).toMatchObject({
        title: metaTitle,
        description: metaDescription,
        url,
      });
      expectListingShareImage(metadata, path);
    });
  }

  it("pairs a translated article with its zh-TW page in both directions", async () => {
    expect(slug).toBeString();
    const en = await articleMetadata({ params: Promise.resolve({ slug }) });
    const zh = await zhArticleMetadata({
      params: Promise.resolve({ locale: "zh-TW", slug }),
    });
    const languages = {
      en: `${base}/articles/${slug}`,
      "zh-TW": `${base}/zh-TW/articles/${slug}`,
      "x-default": `${base}/articles/${slug}`,
    };

    expectSiteWide(en);
    expectSiteWide(zh, "zh_TW");
    expect(en.robots).toBeUndefined();
    expect(zh.robots).toBeUndefined();
    expect(en.alternates).toMatchObject({ canonical: languages.en, languages });
    expect(zh.alternates).toMatchObject({
      canonical: languages["zh-TW"],
      languages,
    });
    expect(en.openGraph).toMatchObject({
      type: "article",
      alternateLocale: "zh_TW",
    });
    expect(zh.openGraph).toMatchObject({
      type: "article",
      alternateLocale: "en_GB",
    });
  });

  it("uses the English article hero for both social previews in both locales", async () => {
    const { heroImage, meta } = await importArticleModule(slug, "en");
    const en = await articleMetadata({ params: Promise.resolve({ slug }) });
    const zh = await zhArticleMetadata({
      params: Promise.resolve({ locale: "zh-TW", slug }),
    });
    const image = {
      url: heroImage.src,
      width: heroImage.width,
      height: heroImage.height,
      alt: meta.imageAlt,
    };
    expect(en.openGraph).toMatchObject({ publishedTime: meta.date });
    for (const metadata of [en, zh]) {
      expect(metadata.openGraph?.images).toEqual([image]);
      expect(metadata.twitter?.images).toMatchObject([{ url: image.url }]);
    }
  });

  it("sets noindex for a hidden article and its translation", async () => {
    const hidden = spyOn(articles, "isHiddenArticleSlug").mockReturnValue(true);
    try {
      const en = await articleMetadata({ params: Promise.resolve({ slug }) });
      const zh = await zhArticleMetadata({
        params: Promise.resolve({ locale: "zh-TW", slug }),
      });
      expect(en.robots).toEqual({ index: false, follow: false });
      expect(zh.robots).toEqual({ index: false, follow: false });
    } finally {
      hidden.mockRestore();
    }
  });
});
