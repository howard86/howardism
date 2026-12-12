import { randomUUID } from "node:crypto";
import {
  lstat,
  readdir,
  readFile,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import { join } from "node:path";
import { surfaceHash } from "@howardism/article-contract/surface";
import { runWithConcurrency } from "../concurrency.ts";
import { contentPaths } from "../content/paths";
import { resolveAuthoringPath } from "../content/workspace.ts";
import {
  addEnglishJournalSectionIds,
  journalSections,
  SECTION_ID_MARKER,
  writeJournalSectionIds,
} from "../import-wiki/headings.ts";
import { HEADING_MAP } from "./headings.ts";
import { readProjection, recordedHashOf } from "./tracking/projection.ts";
import {
  extractFencedCodeBlocks,
  extractInlineCodeSpans,
  extractLinkUrls,
} from "./validate.ts";

const ATX_H2_PREFIX = /^ {0,3}##[ \t]*/u;

function sectionEvidence(
  text: string,
  sections: ReturnType<typeof journalSections>
) {
  return sections.map(({ start, title }, index) => {
    const content = text
      .slice(start, sections[index + 1]?.start)
      .replace(SECTION_ID_MARKER, "");
    const heading = title.replace(ATX_H2_PREFIX, "").trim().toLowerCase();
    const tokens = [
      ...extractLinkUrls(content),
      ...extractFencedCodeBlocks(content),
      ...extractInlineCodeSpans(content),
    ];
    return {
      heading: HEADING_MAP[heading] ?? heading,
      tokens: tokens.length ? JSON.stringify(tokens) : "",
    };
  });
}

function confirmLegacyAlignment(
  english: string,
  translated: string,
  source: ReturnType<typeof journalSections>,
  output: ReturnType<typeof journalSections>,
  currentSource: boolean
): void {
  const englishEvidence = sectionEvidence(english, source);
  const translatedEvidence = sectionEvidence(translated, output);
  for (const [index, section] of output.entries()) {
    if (section.id !== undefined) {
      continue;
    }
    const candidate = translatedEvidence[index];
    const matches = new Set<number>();
    for (const field of ["heading", "tokens"] as const) {
      if (!candidate[field]) {
        continue;
      }
      const first = englishEvidence.findIndex(
        (evidence) => evidence[field] === candidate[field]
      );
      const last = englishEvidence.findLastIndex(
        (evidence) => evidence[field] === candidate[field]
      );
      if (first !== -1 && first === last) {
        matches.add(first);
      }
    }
    for (const position of matches) {
      if (position !== index) {
        throw new Error(
          `Translated H2 ${index + 1} matches English H2 ${position + 1}`
        );
      }
    }
    if (!(currentSource || matches.has(index))) {
      throw new Error(
        `Cannot verify alignment of translated H2 ${index + 1} with the current source`
      );
    }
  }
}

function assertIdsOnly(before: string, after: string, locale: string): void {
  if (before !== after && surfaceHash(before) !== surfaceHash(after)) {
    throw new Error(
      `${locale} Journal backfill changed the translatable surface hash`
    );
  }
}

export function backfillJournalSectionIds(
  english: string,
  translated: string | null,
  recordedSourceHash: string | null = null
): { english: string; translated: string | null } {
  const nextEnglish = addEnglishJournalSectionIds(english);
  assertIdsOnly(english, nextEnglish, "English");
  if (translated === null) {
    return { english: nextEnglish, translated };
  }
  const source = journalSections(nextEnglish);
  const output = journalSections(translated);
  const ids = source.map(({ id }) => id ?? "");
  const nextTranslated = writeJournalSectionIds(translated, output, ids);
  confirmLegacyAlignment(
    nextEnglish,
    translated,
    source,
    output,
    recordedSourceHash === surfaceHash(nextEnglish)
  );
  assertIdsOnly(translated, nextTranslated, "zh-TW");
  return { english: nextEnglish, translated: nextTranslated };
}

async function readArticle(path: string) {
  const info = await lstat(path);
  if (!info.isFile() || info.nlink !== 1) {
    throw new Error(`Expected an unlinked regular article file at ${path}`);
  }
  return { mode: info.mode, text: await readFile(path, "utf8") };
}

async function replaceArticle(
  path: string,
  original: Awaited<ReturnType<typeof readArticle>>,
  text: string
) {
  if (original.text === text) {
    return;
  }
  const temp = `${path}.${randomUUID()}.tmp`;
  await writeFile(temp, text, { flag: "wx", mode: original.mode });
  try {
    if ((await readArticle(path)).text !== original.text) {
      throw new Error(`Article changed while planning backfill at ${path}`);
    }
    await rename(temp, path);
  } finally {
    await rm(temp, { force: true });
  }
}

async function backfillDirectories(args: string[]): Promise<void> {
  const apply = args.includes("--apply");
  const [sourceDir, outputDir, ...extra] = args.filter(
    (arg) => arg !== "--apply"
  );
  if (
    !(sourceDir && outputDir) ||
    extra.length > 0 ||
    args.some((arg) => arg.startsWith("--") && arg !== "--apply")
  ) {
    throw new Error(
      "Usage: bun src/translate/backfill-section-ids.ts <English articles dir> <zh-TW articles dir> [--apply]"
    );
  }

  const [englishDir, translatedDir] = await Promise.all([
    resolveAuthoringPath(sourceDir),
    resolveAuthoringPath(outputDir),
  ]);
  if (englishDir === translatedDir) {
    throw new Error(
      "English and translated article directories must be distinct"
    );
  }
  const [englishNames, translatedNames, projection] = await Promise.all([
    readdir(englishDir),
    readdir(translatedDir)
      .catch((error: NodeJS.ErrnoException) => {
        if (error.code === "ENOENT") {
          return [];
        }
        throw error;
      })
      .then((names) => new Set(names)),
    readProjection(
      process.env.TRANSLATE_PROJECTION_PATH ??
        contentPaths().manifest("translations.json")
    ),
  ]);
  const results = await runWithConcurrency(
    englishNames.filter((name) => name.endsWith(".mdx")).sort(),
    4,
    async (name) => {
      const englishPath = join(englishDir, name);
      const translatedPath = join(translatedDir, name);
      try {
        const [english, translated] = await Promise.all([
          readArticle(englishPath),
          translatedNames.has(name) ? readArticle(translatedPath) : null,
        ]);
        const next = backfillJournalSectionIds(
          english.text,
          translated?.text ?? null,
          recordedHashOf(projection, name.slice(0, -".mdx".length))
        );
        if (apply) {
          await replaceArticle(englishPath, english, next.english);
          if (translated && next.translated !== null) {
            await replaceArticle(translatedPath, translated, next.translated);
          }
        }
        return {
          name,
          changed:
            next.english !== english.text ||
            next.translated !== (translated?.text ?? null),
        };
      } catch (error) {
        return { name, error: (error as Error).message };
      }
    }
  );
  const failed = results.filter((result) => "error" in result);
  for (const { name, error } of failed) {
    console.error(`${name}: ${error}`);
  }
  console.log(
    `${apply ? "Updated" : "Would update"} ${results.filter(({ changed }) => changed).length} article pairs, ${failed.length} rejected`
  );
  if (failed.length > 0) {
    process.exitCode = 1;
  }
}

if (import.meta.main) {
  await backfillDirectories(process.argv.slice(2));
}
