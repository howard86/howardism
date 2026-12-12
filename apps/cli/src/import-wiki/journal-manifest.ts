import { readFile } from "node:fs/promises";
import type { WikiTag } from "@howardism/article-contract";
import type { Journal } from "@howardism/article-contract/manifests";
import { parseJournal } from "@howardism/article-contract/manifests";
import YAML from "yaml";
import { indexHeadings } from "./headings.ts";

interface JournalArticle {
  markdown: () => string;
  tag: WikiTag;
}

function indexJournalSections(markdown: string): Set<string> {
  return new Set(
    indexHeadings(markdown)
      .filter(({ rank }) => rank === 2)
      .map(({ id }) => id)
  );
}

function requireArticle(
  articles: ReadonlyMap<string, JournalArticle>,
  slug: string,
  location: string
): JournalArticle {
  const article = articles.get(slug);
  if (!article) {
    throw new Error(`${location}: unknown article "${slug}"`);
  }
  return article;
}

function compileJournal(
  data: unknown,
  articles: ReadonlyMap<string, JournalArticle>
): Journal {
  const journal = parseJournal(data);
  const sections = new Map<string, Set<string>>();
  for (const [index, slug] of journal.featuredEssays.entries()) {
    const location = `featuredEssays[${index}]`;
    const { tag } = requireArticle(articles, slug, location);
    if (tag !== "Essay") {
      throw new Error(
        `${location}: "${slug}" must have tag Essay, found ${tag}`
      );
    }
  }
  for (const path of journal.paths) {
    for (const [index, { slug, sectionId }] of path.steps.entries()) {
      const location = `path "${path.id}" steps[${index}]`;
      const article = requireArticle(articles, slug, location);
      const ids =
        sections.get(slug) ?? indexJournalSections(article.markdown());
      sections.set(slug, ids);
      if (!ids.has(sectionId)) {
        throw new Error(
          `${location}: unknown H2 section "${slug}#${sectionId}"`
        );
      }
    }
  }
  return journal;
}

export async function loadJournalManifest(
  path: string,
  articles: ReadonlyMap<string, JournalArticle>
): Promise<Journal> {
  let raw: string;
  try {
    raw = await readFile(path, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return { featuredEssays: [], paths: [] };
    }
    throw error;
  }
  try {
    return compileJournal(YAML.parse(raw), articles);
  } catch (error) {
    throw new Error(
      `${path}: ${error instanceof Error ? error.message : error}`,
      { cause: error }
    );
  }
}
