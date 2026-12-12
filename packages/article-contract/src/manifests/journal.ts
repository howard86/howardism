import { z } from "zod";

const slug = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/u);
const text = z.string().regex(/\S/u);
const localized = z.strictObject({ en: text, "zh-TW": text });

const pathStep = z.strictObject({
  slug,
  sectionId: z.string().regex(/^[^\s#]+$/u),
  note: localized,
});

const readingPath = z.strictObject({
  id: slug,
  title: localized,
  steps: z
    .array(pathStep)
    .min(2)
    .max(4)
    .refine(
      (steps) => new Set(steps.map((step) => step.slug)).size === steps.length,
      "Reading path steps must reference distinct articles"
    ),
});

const journalSchema = z.strictObject({
  featuredEssays: z
    .array(slug)
    .refine(
      (essays) => new Set(essays).size === essays.length,
      "Duplicate featured essay"
    ),
  paths: z
    .array(readingPath)
    .refine(
      (paths) => new Set(paths.map((path) => path.id)).size === paths.length,
      "Duplicate reading path ID"
    ),
});

export type Journal = z.infer<typeof journalSchema>;

export const parseJournal = (data: unknown): Journal =>
  journalSchema.parse(data);
