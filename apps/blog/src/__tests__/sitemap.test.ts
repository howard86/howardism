import { describe, expect, it } from "bun:test";
import { fileURLToPath } from "node:url";

import { spawnSync } from "bun";
import { DOMAIN_ORDER } from "@/app/(blog)/articles/domain-meta";
import {
  getTranslatedSlugs,
  getVisibleArticles,
} from "@/app/(blog)/articles/service";
import { TAG_SECTIONS } from "@/app/(blog)/articles/tag-sections";
import sitemap from "@/app/sitemap";
import { env } from "@/config/env";

const journalPath =
  /^\/(?:essays|concepts|open-questions|paths|reading-list)(?:\/|$)/u;

function expectedUrl(path: string): string {
  const suffix = process.env.DEPLOY_TARGET === "pages" ? "/" : "";
  return `${env.NEXT_PUBLIC_DOMAIN_NAME}${path}${suffix}`;
}

describe("sitemap", () => {
  it("excludes sample journal hubs and details", async () => {
    for (const { url } of await sitemap()) {
      expect(new URL(url).pathname).not.toMatch(journalPath);
    }
  });

  it("includes an entry for every /articles/tag section page", async () => {
    const entries = await sitemap();
    const urls = entries.map((entry) => entry.url);

    for (const section of TAG_SECTIONS) {
      expect(urls).toContain(expectedUrl(`/articles/tag/${section.slug}`));
    }
  });

  it("still includes the home and articles index entries", async () => {
    const entries = await sitemap();
    const urls = entries.map((entry) => entry.url);

    expect(urls.some((url) => new URL(url).pathname === "/")).toBe(true);
    expect(urls).toContain(expectedUrl("/articles"));
    expect(urls.length).toBeGreaterThanOrEqual(2 + TAG_SECTIONS.length);
  });

  it("lists domain pages and /questions, without changefreq or priority", async () => {
    const entries = await sitemap();
    const urls = entries.map((entry) => entry.url);

    expect(urls).toContain(expectedUrl("/questions"));
    expect(urls).toContain(expectedUrl("/showreel"));
    for (const domain of DOMAIN_ORDER) {
      expect(urls).toContain(expectedUrl(`/articles/domain/${domain}`));
    }
    for (const entry of entries) {
      expect(entry.changeFrequency).toBeUndefined();
      expect(entry.priority).toBeUndefined();
    }
  });

  it("pairs each translated article with its zh-TW URL via alternates", async () => {
    const entries = await sitemap();
    const visible = await getVisibleArticles();
    const slugs = getTranslatedSlugs().filter((slug) => visible.entities[slug]);
    expect(entries.map((entry) => entry.url)).toContain(
      expectedUrl("/zh-TW/articles")
    );
    for (const slug of slugs) {
      const en = expectedUrl(`/articles/${slug}`);
      const zh = expectedUrl(`/zh-TW/articles/${slug}`);
      const languages = { en, "zh-TW": zh, "x-default": en };
      expect(entries.find((e) => e.url === en)?.alternates?.languages).toEqual(
        languages
      );
      expect(entries.find((e) => e.url === zh)?.alternates?.languages).toEqual(
        languages
      );
    }
  });

  it("dates index pages by the newest article, not the build time", async () => {
    const entries = await sitemap();
    const visible = await getVisibleArticles();
    const newest = Math.max(
      ...visible.ids.map((id) => visible.entities[id]?.dateMs ?? 0)
    );
    const index = entries.find((e) => e.url === expectedUrl("/articles"));

    expect(new Date(index?.lastModified as Date).getTime()).toBe(newest);
  });
});

describe("sitemap on the Pages export", () => {
  it("lists every URL, alternates included, with a trailing slash", () => {
    const result = spawnSync(
      [
        process.execPath,
        "--conditions=react-server",
        "--eval",
        'import sitemap from "./src/app/sitemap"; console.log(JSON.stringify(await sitemap()));',
      ],
      {
        cwd: fileURLToPath(new URL("../../", import.meta.url)),
        env: { ...process.env, DEPLOY_TARGET: "pages" },
        stderr: "pipe",
      }
    );
    expect(result.exitCode, result.stderr.toString()).toBe(0);
    const entries = JSON.parse(result.stdout.toString()) as Pick<
      Awaited<ReturnType<typeof sitemap>>[number],
      "url" | "alternates"
    >[];
    const base = env.NEXT_PUBLIC_DOMAIN_NAME;

    expect(entries.length).toBeGreaterThan(0);
    expect(entries[0]?.url).toBe(`${base}/`);
    for (const entry of entries) {
      expect(entry.url.endsWith("/")).toBe(true);
      expect(new URL(entry.url).pathname).not.toMatch(journalPath);
      for (const url of Object.values(entry.alternates?.languages ?? {})) {
        expect(url?.endsWith("/")).toBe(true);
      }
    }
  });
});
