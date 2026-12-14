import { z } from "zod";

const digest = z.string().regex(/^[a-f0-9]{64}$/u);
const positive = z.number().int().positive();
const count = z.number().int().nonnegative();
const slugs = z.array(z.string().regex(/^[a-z0-9][a-z0-9-]*$/u));
const download = z.object({
  name: z.string(),
  url: z.url({ protocol: /^https$/u, hostname: /^github\.com$/u }),
  bytes: positive,
  sha256: digest,
});

export const EditionManifestSchema = z.object({
  schemaVersion: z.literal(1),
  current: z.object({
    no: positive,
    releaseSha256: digest,
    counts: z.object({ en: count, "zh-TW": count, images: count }),
    publication: z
      .object({
        bundleVersion: z.literal(2).optional(),
        tag: z.string().regex(/^content-[1-9]\d*-[1-9]\d*-[1-9]\d*$/u),
        signingKey: digest,
      })
      .optional(),
  }),
  releases: z
    .array(
      z.object({
        no: positive,
        date: z.iso.date(),
        new: slugs,
        revised: slugs,
        downloads: z.array(download),
      })
    )
    .min(1),
});

export type EditionManifest = z.infer<typeof EditionManifestSchema>;
