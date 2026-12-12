import { describe, expect, it } from "bun:test";
import { editorialDataset } from "./dataset";
import type { EditorialAnchor } from "./schemas";
import {
  conceptNodeSchema,
  editorialIllustrationSchema,
  essaySchema,
  localizedTextSchema,
  openQuestionSchema,
  readingPathSchema,
  sourceSchema,
} from "./schemas";

const { concepts, essays, openQuestions, readingPaths, sources } =
  editorialDataset;

const WORD_SEPARATOR = /\s+/u;
const HAN_CHARACTER = /\p{Script=Han}/gu;

function expectUnique(ids: string[]) {
  expect(new Set(ids).size).toBe(ids.length);
}

function expectAnchor(anchor: EditorialAnchor) {
  const essay = essays.find(({ id }) => id === anchor.essayId);
  const section = essay?.sections.find(({ id }) => id === anchor.sectionId);
  expect(section?.paragraphs.map(({ id }) => id)).toContain(anchor.paragraphId);
}

describe("editorial dataset", () => {
  it("matches the five runtime schemas and required counts", () => {
    expect(essaySchema.array().parse(essays)).toHaveLength(2);
    expect(conceptNodeSchema.array().parse(concepts)).toHaveLength(10);
    expect(openQuestionSchema.array().parse(openQuestions)).toHaveLength(5);
    expect(sourceSchema.array().parse(sources)).toHaveLength(5);
    expect(readingPathSchema.array().parse(readingPaths)).toHaveLength(1);

    for (const collection of Object.values(editorialDataset)) {
      expectUnique(collection.map(({ id }) => id));
    }
  });

  it("shares unique section and paragraph IDs between the two translations", () => {
    for (const essay of essays) {
      expectUnique(essay.sections.map(({ id }) => id));
      const paragraphs = essay.sections.flatMap(
        (section) => section.paragraphs
      );
      expectUnique(paragraphs.map(({ id }) => id));
      expect(essay.sections.length).toBeGreaterThanOrEqual(4);

      const english = paragraphs.map(({ text }) => text.en).join(" ");
      const traditionalChinese = paragraphs
        .map(({ text }) => text["zh-Hant"])
        .join("");
      expect(english.split(WORD_SEPARATOR).length).toBeGreaterThanOrEqual(450);
      expect(
        traditionalChinese.match(HAN_CHARACTER)?.length
      ).toBeGreaterThanOrEqual(500);
    }
    expect(localizedTextSchema.safeParse({ en: "Only English" }).success).toBe(
      false
    );
  });

  it("keeps the reader's table and formula attached to their paragraphs", () => {
    const illustrations = essays.flatMap(({ sections }) =>
      sections.flatMap(({ paragraphs }) =>
        paragraphs.flatMap(({ id, illustration }) =>
          illustration ? [{ id, illustration }] : []
        )
      )
    );

    expect(
      illustrations.map(({ id, illustration }) => [id, illustration.kind])
    ).toEqual([
      ["cost-threshold", "formula"],
      ["compare-three-signals", "table"],
    ]);
    const table = illustrations.find(
      ({ illustration }) => illustration.kind === "table"
    )?.illustration;
    const cell = { en: "Extra cell", "zh-Hant": "多出的欄位" };
    expect(
      editorialIllustrationSchema.safeParse({
        ...table,
        rows: [[cell, cell, cell]],
      }).success
    ).toBe(false);
  });

  it("resolves every bibliography and inline citation", () => {
    const sourceIds = sources.map(({ id }) => id);
    const citedIds = new Set<string>();

    for (const essay of essays) {
      expectUnique(essay.bibliography);
      const inlineIds = new Set(
        essay.sections.flatMap(({ paragraphs }) =>
          paragraphs.flatMap((paragraph) => paragraph.sourceIds ?? [])
        )
      );
      expect(inlineIds).toEqual(new Set(essay.bibliography));
      for (const sourceId of inlineIds) {
        expect(sourceIds).toContain(sourceId);
        citedIds.add(sourceId);
      }
    }

    expect(citedIds).toEqual(new Set(sourceIds));
    expect(new Set(sources.map(({ category }) => category)).size).toBe(3);
    expectUnique(sources.map(({ url }) => url));
    for (const source of sources) {
      expect(source.bibtex.split("\n")[0]).toMatch(
        new RegExp(`^@(article|book)\\{${source.id},$`, "u")
      );
      expect(source.bibtex).toContain(`year = {${source.year}}`);
      expect(source.bibtex).toContain("author = {");
      expect(source.bibtex).toContain("title = {");
      expect(source.bibtex.endsWith("\n}")).toBe(true);
    }
  });

  it("resolves concept references and directed edges", () => {
    const conceptIds = concepts.map(({ id }) => id);
    const essayConceptIds = new Set(
      essays.flatMap((essay) => essay.conceptIds)
    );
    expect(essayConceptIds).toEqual(new Set(conceptIds));
    expect(new Set(concepts.map(({ domain }) => domain)).size).toBe(3);

    for (const item of [...essays, ...openQuestions]) {
      expectUnique(item.conceptIds);
      for (const conceptId of item.conceptIds) {
        expect(conceptIds).toContain(conceptId);
      }
    }

    for (const concept of concepts) {
      expectUnique(
        concept.relations.map(({ kind, targetId }) => `${kind}:${targetId}`)
      );
      for (const { targetId } of concept.relations) {
        expect(conceptIds).toContain(targetId);
        expect(targetId).not.toBe(concept.id);
      }
    }
  });

  it("anchors questions and preserves the reading order", () => {
    expect(new Set(openQuestions.map(({ status }) => status)).size).toBe(3);
    for (const question of openQuestions) {
      expectAnchor(question.anchor);
      expect(question.subquestions.length).toBeGreaterThanOrEqual(2);
    }

    const paragraphOrder: string[] = [];
    for (const path of readingPaths) {
      for (const step of path.steps) {
        expectAnchor(step.anchor);
        paragraphOrder.push(step.anchor.paragraphId);
      }
    }
    expect(paragraphOrder).toEqual([
      "the-queue-alert",
      "cost-threshold",
      "one-number-two-queues",
      "make-exceptions-reviewable",
    ]);
  });
});

describe("readingPathSchema", () => {
  const makePath = (essayIds: string[]) => ({
    description: { en: "Read in order", "zh-Hant": "依序閱讀" },
    id: "test-path",
    steps: essayIds.map((essayId, index) => ({
      anchor: {
        essayId,
        paragraphId: `paragraph-${index}`,
        sectionId: "intro",
      },
      note: { en: "Read this paragraph", "zh-Hant": "閱讀這段文字" },
    })),
    title: { en: "Reading path", "zh-Hant": "閱讀路徑" },
  });

  it("accepts two to four distinct essays regardless of repeated essay steps", () => {
    expect(
      readingPathSchema.safeParse(makePath(["first", "first", "second"]))
        .success
    ).toBe(true);
    expect(
      readingPathSchema.safeParse(
        makePath(["first", "second", "third", "fourth", "first"])
      ).success
    ).toBe(true);
  });

  it("rejects empty paths, repeated steps in a single essay, and five distinct essays", () => {
    for (const essayIds of [
      [],
      ["first", "first"],
      ["first", "second", "third", "fourth", "fifth"],
    ]) {
      expect(readingPathSchema.safeParse(makePath(essayIds)).success).toBe(
        false
      );
    }
  });
});
