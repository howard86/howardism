import { verifyAsync } from "@noble/ed25519";
import { z } from "zod";

export interface OfflineFile {
  bytes: number;
  locale: "en" | "zh-TW" | null;
  path: string;
  sha256: string;
  slug: string | null;
  slugs?: string[];
}

export interface OfflineManifest {
  appBuild: string;
  createdAt: string;
  files: OfflineFile[];
  kid: string;
  release: string;
  schemaVersion: 1;
  scope: "site" | `month:${string}` | `issue:${number}`;
}

export interface SignedManifest {
  manifest: string;
  signature: string;
}

export interface ReaderBundle {
  history: unknown;
  manifests: SignedManifest[];
  objects: Record<string, string>;
  version: 1;
}

export interface ReadingEntry {
  firstReadAt: number;
  lastReadAt: number;
  pct: number;
  slug: string;
}

export interface SavedEntry {
  savedAt: number;
  slug: string;
}

export interface ResumePosition {
  headingId: string;
  pct: number;
}

/** Optional reader state carried by a version 2 bundle. */
export interface BundleExtras {
  history?: ReadingEntry[];
  progress?: Record<string, ResumePosition>;
  saved?: SavedEntry[];
}

export interface BundleFields extends BundleExtras {
  /** When present, only these articles should be restored. */
  slugs?: string[];
}

export interface ReaderBundleV2 extends BundleFields {
  app: string;
  createdAt: string;
  manifests: SignedManifest[];
  objects: Record<string, string>;
  version: 2;
}

const SLUG = /^[a-z0-9][a-z0-9-]*$/u;
const MAX_TIME_MS = 8.64e15;
const MONTH_SCOPE = /^month:\d{4}-(?:0[1-9]|1[0-2])$/u;
const ISSUE_SCOPE = /^issue:[1-9]\d*$/u;
const UNSAFE_PATH_CHARACTER = /[\\/?#%\p{Cc}\p{White_Space}]/u;
const RAW_MDX = /\.mdx$/iu;
const ED25519_SPKI_PREFIX = Uint8Array.of(
  0x30,
  0x2a,
  0x30,
  0x05,
  0x06,
  0x03,
  0x2b,
  0x65,
  0x70,
  0x03,
  0x21,
  0x00
);

function isSafePath(path: string): boolean {
  if (!path.startsWith("/")) {
    return false;
  }
  return path
    .slice(1)
    .split("/")
    .every((segment) => {
      try {
        const decoded = decodeURIComponent(segment);
        return (
          decoded.length > 0 &&
          decoded !== "." &&
          decoded !== ".." &&
          !UNSAFE_PATH_CHARACTER.test(decoded) &&
          !RAW_MDX.test(decoded)
        );
      } catch {
        return false;
      }
    });
}

const slugSchema = z.string().regex(SLUG);
const bundleSlugsSchema = z
  .array(slugSchema)
  .refine(
    (slugs) => new Set(slugs).size === slugs.length,
    "Duplicate article slugs"
  );
const timeSchema = z.int().min(0).max(MAX_TIME_MS);
const fractionSchema = z.number().min(0).max(1);

const hasUniqueSlugs = (entries: { slug: string }[]) =>
  new Set(entries.map(({ slug }) => slug)).size === entries.length;

export const ReadingEntrySchema = z
  .strictObject({
    firstReadAt: timeSchema,
    lastReadAt: timeSchema,
    pct: fractionSchema,
    slug: slugSchema,
  })
  .refine(
    ({ firstReadAt, lastReadAt }) => firstReadAt <= lastReadAt,
    "Reading entry starts after it was last read"
  );

export const SavedEntrySchema = z.strictObject({
  savedAt: timeSchema,
  slug: slugSchema,
});

export const ResumePositionSchema = z.strictObject({
  headingId: z.string().min(1),
  pct: fractionSchema,
});

export const ReadingHistorySchema = z
  .array(ReadingEntrySchema)
  .refine(hasUniqueSlugs, "Duplicate reading history slugs");
export const SavedListSchema = z
  .array(SavedEntrySchema)
  .refine(hasUniqueSlugs, "Duplicate saved slugs");
export const ReadingProgressSchema = z.record(slugSchema, ResumePositionSchema);
export const BundleCreatedAtSchema = z.iso.datetime();
export const BundleAppSchema = z.string().min(1);

const offlineFileSchema = z
  .strictObject({
    bytes: z.int().nonnegative(),
    locale: z.enum(["en", "zh-TW"]).nullable(),
    path: z.string().refine(isSafePath, "Unsafe offline file path"),
    sha256: z.string().regex(/^[0-9a-f]{64}$/u),
    slug: slugSchema.nullable(),
    slugs: z.array(slugSchema).min(1).optional(),
  })
  .refine(
    ({ locale, slug, slugs }) =>
      (locale === null) === (slug === null) &&
      (!slugs || (slug === null && new Set(slugs).size === slugs.length)),
    "Invalid offline file ownership"
  );

const monthScopeSchema = z.custom<`month:${string}`>(
  (value) => typeof value === "string" && MONTH_SCOPE.test(value),
  "Invalid offline month scope"
);

const issueScopeSchema = z.custom<`issue:${number}`>(
  (value) =>
    typeof value === "string" &&
    ISSUE_SCOPE.test(value) &&
    Number.isSafeInteger(Number(value.slice("issue:".length))),
  "Invalid offline issue scope"
);

const offlineManifestSchema = z
  .strictObject({
    appBuild: z.string().min(1),
    createdAt: z.iso.datetime(),
    files: z.array(offlineFileSchema),
    kid: z.string().min(1),
    release: z.string().min(1),
    schemaVersion: z.literal(1),
    scope: z.union([z.literal("site"), monthScopeSchema, issueScopeSchema]),
  })
  .refine(
    ({ files }) => new Set(files.map(({ path }) => path)).size === files.length,
    "Duplicate offline file paths"
  );

export const SignedManifestSchema = z.strictObject({
  manifest: z.string().min(1),
  signature: z.base64().length(88).endsWith("=="),
});

const V1_FIELDS = new Set(["history", "manifests", "objects", "version"]);

function invalid(what: string): never {
  throw new Error(`Invalid reader bundle ${what}`);
}

function parseField<Value>(
  schema: {
    safeParse: (
      value: unknown
    ) => { success: true; data: Value } | { success: false };
  },
  value: unknown,
  what: string
): Value {
  const result = schema.safeParse(value);
  return result.success ? result.data : invalid(what);
}

/** v1 history was never schema-checked; the merge keeps only valid rows. */
function legacyHistory(history: unknown): BundleExtras {
  return Array.isArray(history) && history.length > 0
    ? { history: history as BundleExtras["history"] }
    : {};
}

/**
 * Validates the non-streamed fields of a reader bundle once its version is
 * known. Version 1 is exactly history/manifests/objects/version; version 2
 * adds required metadata, optional reading state and an optional article selection.
 */
export function parseBundleFields(
  version: unknown,
  values: Record<string, unknown>
): BundleFields {
  if (version === 1) {
    for (const key of Object.keys(values)) {
      if (!V1_FIELDS.has(key)) {
        throw new Error("Unknown reader bundle field");
      }
    }
    if (!("history" in values)) {
      throw new Error("Invalid reader bundle");
    }
    return legacyHistory(values.history);
  }
  parseField(BundleCreatedAtSchema, values.createdAt, "metadata");
  parseField(BundleAppSchema, values.app, "metadata");
  const extras: BundleFields = {};
  if ("history" in values) {
    extras.history = parseField(
      ReadingHistorySchema,
      values.history,
      "history"
    );
  }
  if ("saved" in values) {
    extras.saved = parseField(SavedListSchema, values.saved, "saved list");
  }
  if ("progress" in values) {
    extras.progress = parseField(
      ReadingProgressSchema,
      values.progress,
      "progress"
    );
  }
  if ("slugs" in values) {
    extras.slugs = parseField(
      bundleSlugsSchema,
      values.slugs,
      "article selection"
    );
  }
  return extras;
}

function decodeBase64(value: string): Uint8Array<ArrayBuffer> {
  const decoded = atob(value);
  if (btoa(decoded) !== value) {
    throw new Error("Invalid base64 encoding");
  }
  return Uint8Array.from(decoded, (character) => character.charCodeAt(0));
}

async function verifyEd25519(
  spki: Uint8Array<ArrayBuffer>,
  signature: Uint8Array<ArrayBuffer>,
  message: Uint8Array<ArrayBuffer>
): Promise<boolean> {
  try {
    const key = await crypto.subtle.importKey("spki", spki, "Ed25519", false, [
      "verify",
    ]);
    return await crypto.subtle.verify("Ed25519", key, signature, message);
  } catch (error) {
    if (
      !(error instanceof DOMException && error.name === "NotSupportedError")
    ) {
      throw error;
    }
    if (
      spki.length !== ED25519_SPKI_PREFIX.length + 32 ||
      !ED25519_SPKI_PREFIX.every((byte, index) => spki[index] === byte)
    ) {
      throw new Error("Invalid Ed25519 SPKI public key", { cause: error });
    }
    const rawKey = spki.subarray(ED25519_SPKI_PREFIX.length);
    return verifyAsync(signature, message, rawKey, {
      zip215: false,
    });
  }
}

export async function verifyManifest(
  signed: SignedManifest,
  keys: Record<string, string>
): Promise<OfflineManifest> {
  const { manifest, signature } = SignedManifestSchema.parse(signed);
  const parsed = offlineManifestSchema.parse(JSON.parse(manifest));
  const publicKey = Object.hasOwn(keys, parsed.kid) && keys[parsed.kid];
  if (!publicKey) {
    throw new Error(`Unknown offline signing key: ${parsed.kid}`);
  }
  const valid = await verifyEd25519(
    decodeBase64(publicKey),
    decodeBase64(signature),
    new TextEncoder().encode(manifest)
  );
  if (!valid) {
    throw new Error("Invalid offline manifest signature");
  }
  return parsed;
}

export async function sha256(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new Uint8Array(bytes));
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0")
  ).join("");
}
