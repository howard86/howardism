import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Journal } from "@howardism/article-contract/manifests";
import { parseJournal } from "@howardism/article-contract/manifests";
import { runWithConcurrency } from "../concurrency";
import { journalHeadingIds } from "../import-wiki/headings";
import { checkJournalSectionIds } from "../translate/validate";
import type { ContentPaths } from "./paths";

export const JOURNAL_MANIFEST = "journal.json";
export const EMPTY_JOURNAL: Journal = { featuredEssays: [], paths: [] };

export async function readJournal(paths: ContentPaths): Promise<Journal> {
  const path = paths.manifest(JOURNAL_MANIFEST);
  let raw: string;
  try {
    raw = await readFile(path, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return EMPTY_JOURNAL;
    }
    throw error;
  }
  try {
    return parseJournal(JSON.parse(raw));
  } catch (error) {
    throw new Error(
      `${path}: ${error instanceof Error ? error.message : error}`,
      { cause: error }
    );
  }
}

export function filterJournal(
  journal: Journal,
  includes: (slug: string) => boolean
): Journal {
  return {
    featuredEssays: journal.featuredEssays.filter(includes),
    paths: journal.paths.filter(({ steps }) =>
      steps.every(({ slug }) => includes(slug))
    ),
  };
}

export async function checkJournalReferences(
  journal: Journal,
  paths: ContentPaths,
  articles: ReadonlyMap<string, { tag?: unknown; visibility?: unknown }>,
  projected: boolean
): Promise<string[]> {
  const targets = new Set(
    journal.paths.flatMap(({ steps }) =>
      steps.map(({ slug }) => slug).filter((slug) => articles.has(slug))
    )
  );
  const headings = new Map(
    await runWithConcurrency([...targets], 16, async (slug) => {
      const translated = Bun.file(join(paths.translated, `${slug}.mdx`));
      const [en, zh] = await Promise.all([
        Bun.file(join(paths.articles, `${slug}.mdx`)).text(),
        translated
          .exists()
          .then((exists) => (exists ? translated.text() : null)),
      ]);
      return [
        slug,
        {
          en: journalHeadingIds(en),
          zh: zh === null ? null : journalHeadingIds(zh),
          alignmentErrors: zh === null ? [] : checkJournalSectionIds(en, zh),
        },
      ] as const;
    })
  );
  const failures: string[] = [];
  for (const [slug, { alignmentErrors }] of headings) {
    for (const error of alignmentErrors) {
      failures.push(`journal.json article "${slug}": ${error}`);
    }
  }
  const checkSlug = (
    reference: string,
    slug: string,
    featured = false
  ): void => {
    const article = articles.get(slug);
    if (!article) {
      failures.push(`${reference} has no article`);
      return;
    }
    if (featured && article.tag !== "Essay") {
      failures.push(`${reference} must reference an Essay`);
    }
    if (
      projected &&
      article.visibility !== undefined &&
      article.visibility !== "public"
    ) {
      failures.push(`${reference} references a non-public article`);
    }
  };
  for (const slug of journal.featuredEssays) {
    checkSlug(`journal.json featured essay "${slug}"`, slug, true);
  }
  for (const { id, steps } of journal.paths) {
    for (const { sectionId, slug } of steps) {
      const reference = `journal.json path "${id}" step "${slug}#${sectionId}"`;
      checkSlug(reference, slug);
      const sections = headings.get(slug);
      if (sections && !sections.en.has(sectionId)) {
        failures.push(`${reference} has no matching en H2 heading`);
      }
      if (sections?.zh && !sections.zh.has(sectionId)) {
        failures.push(`${reference} has no matching zh-TW H2 heading`);
      }
    }
  }
  return failures;
}
