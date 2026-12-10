import { z } from "zod";

import {
  ARTICLE_LOCALES,
  ARTICLE_VISIBILITIES,
  ENTITY_TYPES,
  WIKI_DOMAINS,
  WIKI_TAGS,
} from "./index";

export const SourceRefSchema = z.object({
  title: z.string(),
  url: z.url().optional(),
});

export const RetiredLocalesSchema = z.array(z.enum(ARTICLE_LOCALES));

export const ArticleContractSchema = z.object({
  date: z.string(),
  description: z.string(),
  readingTime: z.number(),
  retiredLocales: RetiredLocalesSchema.optional(),
  sources: z.array(SourceRefSchema).optional(),
  tag: z.enum(WIKI_TAGS),
  tags: z.array(z.string()).optional(),
  title: z.string(),
  domain: z.enum(WIKI_DOMAINS).optional(),
  entityType: z.enum(ENTITY_TYPES).optional(),
  visibility: z.enum(ARTICLE_VISIBILITIES).optional(),
});
