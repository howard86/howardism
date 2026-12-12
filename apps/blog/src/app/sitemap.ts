import type { MetadataRoute } from "next";

import { DOMAIN_ORDER } from "@/app/(blog)/articles/domain-meta";
import {
  getTranslatedSlugs,
  getVisibleArticles,
} from "@/app/(blog)/articles/service";
import { TAG_SECTIONS } from "@/app/(blog)/articles/tag-sections";
import { isPagesExport } from "@/config/deploy-target";
import { env } from "@/config/env";
import { concepts } from "@/lib/editorial/concepts";
import { essays } from "@/lib/editorial/essays";

export const dynamic = "force-static";

// The Pages export is trailingSlash: true and GitHub Pages 301s /x to /x/, so
// the sitemap lists the same form as the canonicals Next emits there.
const withSlash = (url: string): string =>
  isPagesExport && !url.endsWith("/") ? `${url}/` : url;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const visible = await getVisibleArticles();
  const baseUrl = env.NEXT_PUBLIC_DOMAIN_NAME;
  const translated = new Set(getTranslatedSlugs());

  // Index pages change when the newest article lands, so that date is their
  // lastmod. `new Date()` would move on every build and teach crawlers to
  // distrust the field.
  let newestMs = 0;
  for (const slug of visible.ids) {
    newestMs = Math.max(newestMs, visible.entities[slug]?.dateMs ?? 0);
  }
  const indexLastModified = newestMs > 0 ? new Date(newestMs) : undefined;

  const indexEntry = (path: string): MetadataRoute.Sitemap[number] => ({
    url: withSlash(`${baseUrl}${path}`),
    lastModified: indexLastModified,
  });

  const articleEntries: MetadataRoute.Sitemap = [];
  const zhEntries: MetadataRoute.Sitemap = [];
  for (const slug of visible.ids) {
    const entity = visible.entities[slug];
    if (!entity) {
      continue;
    }
    const url = withSlash(`${baseUrl}/articles/${slug}`);
    const lastModified = new Date(entity.meta.date);
    if (translated.has(slug)) {
      const zhUrl = withSlash(`${baseUrl}/zh-TW/articles/${slug}`);
      const languages = { en: url, "zh-TW": zhUrl, "x-default": url };
      articleEntries.push({ url, lastModified, alternates: { languages } });
      zhEntries.push({ url: zhUrl, lastModified, alternates: { languages } });
    } else {
      articleEntries.push({ url, lastModified });
    }
  }

  return [
    indexEntry(""),
    indexEntry("/articles"),
    indexEntry("/zh-TW/articles"),
    indexEntry("/questions"),
    ...[
      "/essays",
      "/concepts",
      "/open-questions",
      "/paths",
      "/reading-list",
    ].map((path) => ({ url: withSlash(`${baseUrl}${path}`) })),
    ...concepts.map(({ id }) => ({
      url: withSlash(`${baseUrl}/concepts/${id}`),
    })),
    ...essays.map(({ id, revision }) => ({
      url: withSlash(`${baseUrl}/essays/${id}`),
      lastModified: revision.date,
    })),
    ...TAG_SECTIONS.map((section) =>
      indexEntry(`/articles/tag/${section.slug}`)
    ),
    ...DOMAIN_ORDER.map((domain) => indexEntry(`/articles/domain/${domain}`)),
    ...articleEntries,
    ...zhEntries,
  ];
}
