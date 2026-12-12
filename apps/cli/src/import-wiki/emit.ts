import { writeFile } from "node:fs/promises";
import { join } from "node:path";

import type { ArticleContract } from "@howardism/article-contract";
import YAML from "yaml";
import { addEnglishJournalSectionIds } from "./headings.ts";

export type ArticleMeta = ArticleContract;

export interface EmitArticleArgs {
  articlesDir: string;
  body: string;
  dryRun?: boolean;
  imageAlt: string;
  imageFile: string;
  meta: ArticleMeta;
  slug: string;
}

export function buildArticleSource(
  args: Omit<EmitArticleArgs, "articlesDir" | "dryRun" | "slug">
): string {
  const { imageFile, imageAlt, meta, body } = args;

  const frontmatter = YAML.stringify({
    date: meta.date,
    title: meta.title,
    description: meta.description,
    tag: meta.tag,
    ...(meta.domain ? { domain: meta.domain } : {}),
    ...(meta.entityType ? { entityType: meta.entityType } : {}),
    ...(meta.tags && meta.tags.length > 0 ? { tags: meta.tags } : {}),
    readingTime: meta.readingTime,
    imageAlt,
    // Always emitted, so a re-import never leaves an article without a
    // visibility. `undefined` is dropped by YAML.stringify.
    visibility: meta.visibility,
    ...(meta.retiredLocales?.length && { retiredLocales: meta.retiredLocales }),
    ...(meta.sources && meta.sources.length > 0
      ? { sources: meta.sources }
      : {}),
  }).trimEnd();

  return addEnglishJournalSectionIds(
    [
      "---",
      frontmatter,
      "---",
      `export { default as heroImage } from "../assets/${imageFile}";`,
      "",
      body.trimEnd(),
      "",
    ].join("\n")
  );
}

export async function emitArticle(args: EmitArticleArgs): Promise<string> {
  const { articlesDir, slug, dryRun } = args;
  const filePath = join(articlesDir, `${slug}.mdx`);
  const fileContent = buildArticleSource(args);

  if (dryRun) {
    console.log(`[emit] DRY_RUN — would write ${filePath}`);
    return filePath;
  }

  // Deliberately `writeFile`, not `Bun.write`: `Bun.write` creates missing
  // parent directories, which would silently re-introduce the per-article
  // directory creation this function was refactored to drop. The ENOENT from
  // a missing `articlesDir` is the guard that keeps `main()` solely
  // responsible for creating it, once, up front.
  await writeFile(filePath, fileContent, "utf8");
  return filePath;
}
