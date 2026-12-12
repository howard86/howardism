import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { surfaceHash } from "@howardism/article-contract/surface";
import { digestArticle } from "../content/history";
import { buildArticleSource } from "../import-wiki/emit.ts";
import {
  addEnglishJournalSectionIds,
  indexHeadings,
  journalHeadingIds,
  journalSections,
} from "../import-wiki/headings.ts";
import { backfillJournalSectionIds } from "../translate/backfill-section-ids.ts";
import { normalizeHeadings } from "../translate/headings.ts";
import { fixMdxEscaping } from "../translate/postprocess.ts";
import {
  checkJournalSectionIds,
  validateTranslation,
} from "../translate/validate.ts";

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

test("legacy backfill resolves known alignment and rejects stale or conflicting sections", () => {
  expect(() => backfillJournalSectionIds(ENGLISH, "## 來源\r\n")).toThrow(
    "count differs"
  );
  expect(() =>
    backfillJournalSectionIds(
      ENGLISH,
      "## 審查\r\n\r\n使用 `pnpm`。\r\n\r\n## 來源\r\n\r\n[資料](https://example.com)\r\n"
    )
  ).toThrow("matches English H2 2");
  const source = "## One\n\nThe first topic.\n\n## Two\n\nThe second topic.\n";
  const translated = "## 一\n\n第一個主題。\n\n## 二\n\n第二個主題。\n";
  expect(
    backfillJournalSectionIds(source, translated, surfaceHash(source))
      .translated
  ).toBe(
    "## 一 {/* journal-section-id:one */}\n\n第一個主題。\n\n## 二 {/* journal-section-id:two */}\n\n第二個主題。\n"
  );
  const previousSource =
    "## Two\n\nThe second topic.\n\n## One\n\nThe first topic.\n";
  const previousTranslation =
    "## 二\n\n第二個主題。\n\n## 一\n\n第一個主題。\n";
  expect(() =>
    backfillJournalSectionIds(
      source,
      previousTranslation,
      surfaceHash(previousSource)
    )
  ).toThrow("Cannot verify alignment");
});

test("only source H2s receive markers and qualify as reading-path targets", () => {
  const source =
    "## Summary\n\nRead the note.[^one]\n\n[^one]: Footnote text.\n";
  const marked = addEnglishJournalSectionIds(source);
  expect(journalSections(marked).map(({ id }) => id)).toEqual(["summary"]);
  expect(indexHeadings(marked).map(({ id }) => id)).toEqual([
    "summary",
    "footnote-label",
  ]);
  expect([...journalHeadingIds(marked)]).toEqual(["summary"]);
  expect(backfillJournalSectionIds(source, null).english).toBe(marked);
});

test("nested H2 markers preserve existing surface and release history digests", () => {
  const source = [
    "## Sources",
    "",
    "- [Reference](https://example.com)",
    "",
    "100. Item",
    "",
    "     ## Nested section",
    "",
    "     Section content.",
    "",
    "     ~~~mdx",
    "     ## Code {/* journal-section-id:example */}",
    "     ~~~",
  ].join("\n");
  const marked = addEnglishJournalSectionIds(source);
  expect(marked).toContain(
    "     ## Nested section {/* journal-section-id:nested-section */}"
  );
  expect(surfaceHash(marked)).toBe(surfaceHash(source));
  expect(digestArticle(marked)).toEqual(digestArticle(source));
  expect(surfaceHash(marked.replace("id:example", "id:changed"))).not.toBe(
    surfaceHash(marked)
  );
});

test("CLI heading resolution accounts for reserved heading IDs", () => {
  const text =
    "## Details {/* journal-section-id:summary */}\n\n### Summary\n\n## Summary-1\n";
  expect(indexHeadings(text).map(({ id }) => id)).toEqual([
    "summary",
    "summary-2",
    "summary-1",
  ]);
});

test("translation quality is independent of the length of Journal IDs", async () => {
  const root = await mkdtemp(join(tmpdir(), "journal-quality-"));
  const source = join(root, "en", "article.mdx");
  const output = join(root, "zh", "article.mdx");
  const frontmatter =
    '---\ndate: "2026-05-23"\ntitle: Article\ndescription: Description\ntag: Essay\nreadingTime: 1\nimageAlt: Illustration\n---\n' +
    'export { default as heroImage } from "../assets/article.webp";\n\n';
  const marker = ` {/* journal-section-id:${"longheadingid".repeat(70)} */}`;
  try {
    await Bun.write(
      source,
      `${frontmatter}## Topic${marker}\n\nA body with ordinary words.\n`
    );
    await Bun.write(
      output,
      `${frontmatter}## 主題${marker}\n\n這一節介紹一般的內容。\n`
    );
    const validate = () =>
      validateTranslation({ sourceAbsPath: source, outputAbsPath: output });
    expect((await validate()).errors).toEqual([]);

    await Bun.write(
      source,
      `${frontmatter}## Topic${marker}\n\n${"Ordinary prose. ".repeat(50)}\n`
    );
    expect((await validate()).errors).toEqual([
      expect.stringContaining("Output body is too short"),
    ]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
