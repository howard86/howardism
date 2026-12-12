import { expect, test } from "bun:test";
import { buildArticleSource } from "../import-wiki/emit.ts";
import {
  addEnglishJournalSectionIds,
  indexHeadings,
  journalSections,
} from "../import-wiki/headings.ts";
import { backfillJournalSectionIds } from "../translate/backfill-section-ids.ts";
import { normalizeHeadings } from "../translate/headings.ts";
import { fixMdxEscaping } from "../translate/postprocess.ts";
import { checkJournalSectionIds } from "../translate/validate.ts";

const ENGLISH =
  "## Sources\r\n\r\n[Source](https://example.com)\r\n\r\n## Review\r\n\r\nUse `pnpm`.\r\n";
const TRANSLATED =
  "## 來源\r\n\r\n[資料](https://example.com)\r\n\r\n## 審查\r\n\r\n使用 `pnpm`。\r\n";

test("wiki emitter freezes the original rehype slugs across heading ranks and duplicate names", () => {
  const body = [
    "## **Review** [this](/articles/example)",
    "",
    "### Review this",
    "",
    "## Review this ##",
    "",
    "A setext heading",
    "----------------",
    "",
    "````mdx",
    "```",
    "## Example in a fence",
    "````",
  ].join("\n");
  const source = buildArticleSource({
    imageFile: "test.webp",
    imageAlt: "Illustration",
    body,
    meta: {
      title: "Test",
      description: "Test description",
      date: "2026-01-01",
      readingTime: 1,
      tag: "Essay",
    },
  });
  expect(journalSections(source).map(({ id }) => id)).toEqual([
    "review-this",
    "review-this-2",
    "a-setext-heading",
  ]);
  expect(indexHeadings(source).map(({ id }) => id)).toEqual(
    indexHeadings(body).map(({ id }) => id)
  );
  expect(addEnglishJournalSectionIds(source)).toBe(source);
});

test("backfill changes only markers, and translation post-processing preserves them", () => {
  const next = backfillJournalSectionIds(ENGLISH, TRANSLATED);
  expect(next.english).toBe(
    ENGLISH.replace(
      "## Sources",
      "## Sources {/* journal-section-id:sources */}"
    ).replace("## Review", "## Review {/* journal-section-id:review */}")
  );
  const translated = next.translated ?? "";
  expect(translated).toBe(
    TRANSLATED.replace(
      "## 來源",
      "## 來源 {/* journal-section-id:sources */}"
    ).replace("## 審查", "## 審查 {/* journal-section-id:review */}")
  );
  const processed = fixMdxEscaping(normalizeHeadings(translated));
  expect(processed).toBe(translated.replace("## 來源", "## 資料來源"));
  expect(checkJournalSectionIds(next.english, processed)).toEqual([]);
  expect(backfillJournalSectionIds(next.english, translated)).toEqual(next);
});

test("translation rejects deleted, extra, moved, and stray IDs", () => {
  const next = backfillJournalSectionIds(ENGLISH, TRANSLATED);
  const translated = next.translated ?? "";
  for (const output of [
    translated.replace(" {/* journal-section-id:sources */}", ""),
    `${translated}\r\n## 新章節\r\n`,
    translated
      .replace("id:sources", "id:temp")
      .replace("id:review", "id:sources")
      .replace("id:temp", "id:review"),
    `${translated}\r\n{/* journal-section-id:extra */}\r\n`,
    translated.replace(
      " {/* journal-section-id:sources */}",
      " \\{/* journal-section-id:sources */\\}"
    ),
  ]) {
    expect(checkJournalSectionIds(next.english, output)).not.toEqual([]);
  }
});

test("legacy backfill uses position for translated headings and rejects section drift", () => {
  expect(() => backfillJournalSectionIds(ENGLISH, "## 來源\r\n")).toThrow(
    "count differs"
  );
  expect(() =>
    backfillJournalSectionIds(
      ENGLISH,
      "## 審查\r\n\r\n使用 `pnpm`。\r\n\r\n## 來源\r\n\r\n[資料](https://example.com)\r\n"
    )
  ).toThrow("matches English H2 2");
  expect(
    backfillJournalSectionIds("## One\n\n## Two\n", "## 一\n\n## 二\n")
      .translated
  ).toBe(
    "## 一 {/* journal-section-id:one */}\n\n## 二 {/* journal-section-id:two */}\n"
  );
});
