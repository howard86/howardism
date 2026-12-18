import type { Metadata } from "next";

import { env } from "@/config/env";

import { DEFAULT_OG_IMAGE, SITE_NAME, TWITTER_USERNAME } from "../constants";

export const feedAlternates = {
  "application/rss+xml": "/rss/feed.xml",
  "application/feed+json": "/rss/feed.json",
} satisfies Record<string, string>;

interface ShareImage {
  alt?: string;
  height: number;
  url: string;
  width: number;
}

interface PageMetadataOptions {
  alternateLocale?: string | string[];
  description: string;
  emails?: string;
  follow?: boolean;
  image?: ShareImage;
  languages?: Record<string, string>;
  locale?: string;
  noindex?: boolean;
  path: string;
  publishedTime?: string;
  title: string;
  type?: "website" | "article";
}

export function buildPageMetadata({
  path,
  title,
  description,
  type = "website",
  locale = "en_GB",
  alternateLocale,
  publishedTime,
  emails,
  image = DEFAULT_OG_IMAGE,
  languages,
  noindex,
  follow = false,
}: PageMetadataOptions): Metadata {
  const url = new URL(path, env.NEXT_PUBLIC_DOMAIN_NAME).href;

  return {
    title,
    description,
    alternates: {
      canonical: url,
      types: feedAlternates,
      ...(languages && { languages }),
    },
    ...(noindex && { robots: { index: false, follow } }),
    openGraph: {
      ...(type === "article" ? { type, publishedTime } : { type }),
      url,
      title,
      description,
      locale,
      siteName: SITE_NAME,
      ...(alternateLocale && { alternateLocale }),
      ...(emails && { emails }),
      images: [image],
    },
    twitter: {
      card: "summary_large_image",
      site: TWITTER_USERNAME,
      creator: TWITTER_USERNAME,
      title,
      description,
      images: [image],
    },
  };
}
