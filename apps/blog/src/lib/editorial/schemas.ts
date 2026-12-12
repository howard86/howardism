import { z } from "zod";

const text = z.string().trim().min(1);
const id = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/u);
const minutes = z.number().int().positive();

export const localizedTextSchema = z.object({
  en: text,
  "zh-Hant": text,
});

export const editorialAnchorSchema = z.object({
  essayId: id,
  paragraphId: id,
  sectionId: id,
});

export const editorialIllustrationSchema = z.discriminatedUnion("kind", [
  z.object({
    caption: localizedTextSchema,
    expression: text,
    kind: z.literal("formula"),
  }),
  z
    .object({
      caption: localizedTextSchema,
      headers: z.array(localizedTextSchema).min(2),
      kind: z.literal("table"),
      rows: z.array(z.array(localizedTextSchema).min(2)).min(1),
    })
    .refine(
      ({ headers, rows }) => rows.every((row) => row.length === headers.length),
      { message: "Table rows must match the header width", path: ["rows"] }
    ),
]);

const paragraphSchema = z.object({
  id,
  illustration: editorialIllustrationSchema.optional(),
  sourceIds: z.array(id).optional(),
  text: localizedTextSchema,
});

const sectionSchema = z.object({
  id,
  paragraphs: z.array(paragraphSchema).min(1),
  title: localizedTextSchema,
});

export const essaySchema = z.object({
  bibliography: z.array(id).min(1),
  conceptIds: z.array(id).min(1),
  id,
  readingTimeMinutes: z.object({ en: minutes, "zh-Hant": minutes }),
  revision: z.object({
    date: z.iso.date(),
    note: localizedTextSchema,
    version: z.number().int().positive(),
  }),
  sections: z.array(sectionSchema).min(1),
  synthesis: localizedTextSchema,
  thesis: localizedTextSchema,
  title: localizedTextSchema,
});

export const conceptDomainSchema = z.enum([
  "decision-making",
  "measurement",
  "governance",
]);

export const conceptNodeSchema = z.object({
  definition: localizedTextSchema,
  domain: conceptDomainSchema,
  id,
  relations: z
    .array(
      z.object({
        kind: z.enum(["enables", "constrains", "depends-on", "undermines"]),
        targetId: id,
      })
    )
    .min(1),
  title: localizedTextSchema,
});

export const questionStatusSchema = z.enum([
  "open",
  "investigating",
  "revisiting",
]);

export const openQuestionSchema = z.object({
  anchor: editorialAnchorSchema,
  conceptIds: z.array(id).min(1),
  id,
  prompt: localizedTextSchema,
  status: questionStatusSchema,
  subquestions: z.array(localizedTextSchema).min(1),
});

export const sourceCategorySchema = z.enum([
  "research-synthesis",
  "theory",
  "case-study",
]);

export const sourceSchema = z.object({
  authors: z.array(text).min(1),
  bibtex: text,
  category: sourceCategorySchema,
  id,
  relevance: localizedTextSchema,
  title: localizedTextSchema,
  url: z.url({ protocol: /^https$/u }),
  year: z.number().int().positive(),
});

export const readingPathSchema = z.object({
  description: localizedTextSchema,
  id,
  steps: z
    .array(
      z.object({
        anchor: editorialAnchorSchema,
        note: localizedTextSchema,
      })
    )
    .refine(
      (steps) => {
        const essayCount = new Set(steps.map(({ anchor }) => anchor.essayId))
          .size;
        return essayCount >= 2 && essayCount <= 4;
      },
      { message: "A reading path must cover 2–4 distinct essays" }
    ),
  title: localizedTextSchema,
});

export type LocalizedText = z.infer<typeof localizedTextSchema>;
export type EditorialLocale = keyof LocalizedText;
export type EditorialAnchor = z.infer<typeof editorialAnchorSchema>;
export type EditorialIllustration = z.infer<typeof editorialIllustrationSchema>;
export type Essay = z.infer<typeof essaySchema>;
export type ConceptDomain = z.infer<typeof conceptDomainSchema>;
export type ConceptNode = z.infer<typeof conceptNodeSchema>;
export type QuestionStatus = z.infer<typeof questionStatusSchema>;
export type OpenQuestion = z.infer<typeof openQuestionSchema>;
export type SourceCategory = z.infer<typeof sourceCategorySchema>;
export type Source = z.infer<typeof sourceSchema>;
export type ReadingPath = z.infer<typeof readingPathSchema>;
