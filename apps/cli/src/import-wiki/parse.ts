import { readdir, stat } from "node:fs/promises";
import { basename, extname, join } from "node:path";
import { titleFromSlug } from "@howardism/article-contract/markup";

import matter from "gray-matter";

import { runWithConcurrency } from "../concurrency.ts";

import {
  extractInternalSlugs,
  extractRawSlugs,
  humanize as humanizeSlug,
  stripToText,
} from "./wikilink.ts";

export type WikiFolder = "concepts" | "derived";

export interface WikiSource {
  absolutePath: string;
  folder: WikiFolder;
  slug: string;
}

export interface WikiFrontmatter {
  /**
   * Author-set flag to hide a wiki entry from the public blog. Articles with
   * `archived: true` are dropped from the link graph and (eventually) the
   * MDX emission pipeline.
   */
  archived?: boolean;
  created?: string;
  date?: string;
  domain?: string;
  generated?: string;
  kind?: string;
  question?: string;
  retiredLocales?: unknown;
  sources?: string[];
  summary?: string;
  tags?: string[];
  title?: string;
  type?: string;
  updated?: string;
  /**
   * Where the article may appear in production: `public` (listed and
   * indexed), `unlisted` (built but hidden and noindex) or `local` (left out
   * of the production build). Validated against `ARTICLE_VISIBILITIES` by the
   * importer; absent means the author has not decided, and it is emitted as
   * `local`.
   */
  visibility?: string;
}

export interface ParsedWikiFile {
  body: string;
  frontmatter: WikiFrontmatter;
  /**
   * Raw boolean `generated: true` flag, captured before `normaliseFrontmatter`
   * strips it (see there) — marks a vault-generated page (a MOC's `Derived`
   * section aside, currently `open-questions` and `open-questions-backlog`).
   */
  isGenerated: boolean;
  mtime: Date;
  source: WikiSource;
}

/**
 * Resolved metadata for a `raw/<slug>.md` source document. Drives both the
 * per-article `## Sources` audit block and the upgrade of inline
 * `[[raw/...]]` references to clickable links.
 */
export interface RawDoc {
  /** Author/byline from the raw doc's `author:` frontmatter, when set. */
  author?: string;
  /** Publish date (`YYYY-MM-DD`) from the raw doc's `published:` frontmatter. */
  published?: string;
  /** Original raw filename slug (without `.md`). Used as a stable key. */
  slug: string;
  /** Author-set title from the raw doc's frontmatter; fall back to humanised slug. */
  title: string;
  /** Public URL from the raw doc's `source:` frontmatter, when set. */
  url?: string;
}

const HTTP_URL_RE = /^https?:\/\//iu;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/u;

export async function discoverWikiSources(
  wikiRoot: string
): Promise<WikiSource[]> {
  const folders: WikiFolder[] = ["concepts", "derived"];
  const results: WikiSource[] = [];

  const listings = await Promise.all(
    folders.map(async (folder) => {
      const dir = join(wikiRoot, folder);
      return { folder, dir, entries: await readdir(dir) };
    })
  );

  for (const { folder, dir, entries } of listings) {
    for (const entry of entries) {
      if (extname(entry) !== ".md") {
        continue;
      }
      const slug = basename(entry, ".md");
      if (slug.startsWith(".")) {
        continue;
      }
      results.push({
        slug,
        folder,
        absolutePath: join(dir, entry),
      });
    }
  }

  results.sort((a, b) => a.slug.localeCompare(b.slug));
  return results;
}

/**
 * Short, human-readable reason for a gray-matter/js-yaml failure. js-yaml's
 * `message` embeds a code frame whose first line can end in a garbage column,
 * so use the bare `reason` plus the 1-based line in the *file*: the YAML text
 * starts on the remainder of the opening `---` line, hence `mark.line`
 * (0-based, within it) is already the file line of the offence.
 */
function describeYamlError(err: unknown): string {
  const { reason, mark } = (err ?? {}) as {
    mark?: { line?: number };
    reason?: unknown;
  };
  if (typeof reason === "string" && reason.length > 0) {
    return typeof mark?.line === "number"
      ? `${reason} (line ${mark.line + 1})`
      : reason;
  }
  return err instanceof Error
    ? (err.message.split("\n")[0] ?? "")
    : String(err);
}

/**
 * `matter()` that names the offending file on failure. gray-matter surfaces a
 * YAML error with no file path, so an unhandled throw dumps a raw
 * `YAMLException` that leaves the whole vault to grep. Unparseable frontmatter
 * stays fatal — a silently dropped field is exactly the audit-trail drift this
 * importer fails loudly on — but it must say which file.
 */
function parseFrontmatter(
  raw: string,
  absolutePath: string,
  where: string
): { content: string; data: Record<string, unknown> } {
  try {
    // `{}` opts gray out of gray-matter's global cache, which otherwise keeps
    // every parsed file's full text alive for the process' lifetime.
    return matter(raw, {}) as {
      content: string;
      data: Record<string, unknown>;
    };
  } catch (err) {
    throw new Error(
      `${absolutePath}: unparseable frontmatter — ${describeYamlError(err)}. ` +
        `Fix the YAML in the vault's ${where} (a common cause is an ` +
        'unescaped `"` inside a double-quoted value) and re-run the import.',
      { cause: err }
    );
  }
}

export async function parseWikiFile(
  source: WikiSource
): Promise<ParsedWikiFile> {
  const raw = await Bun.file(source.absolutePath).text();
  const { data, content } = parseFrontmatter(
    raw,
    source.absolutePath,
    "wiki note"
  );
  const { mtime } = await stat(source.absolutePath);

  return {
    source,
    frontmatter: normaliseFrontmatter(data),
    // Must read `data.generated` (pre-normalisation) — `normaliseFrontmatter`
    // treats `generated` as a date field and deletes any non-string value,
    // so a boolean `generated: true` never survives into `frontmatter`.
    isGenerated: data.generated === true,
    body: content,
    mtime,
  };
}

function normaliseFrontmatter(data: Record<string, unknown>): WikiFrontmatter {
  const result: Record<string, unknown> = { ...data };
  for (const key of ["created", "updated", "generated", "date"] as const) {
    const value = result[key];
    if (value instanceof Date) {
      result[key] = value.toISOString().slice(0, 10);
    } else if (value !== undefined && typeof value !== "string") {
      // `generated: true` is used elsewhere as an "auto-generated" flag, not a
      // date. Drop any non-string value here so resolveDate falls back to
      // `updated`/mtime instead of throwing on an unparseable date.
      delete result[key];
    }
  }
  return result as WikiFrontmatter;
}

/**
 * Pull the bare raw slugs out of a wiki article's `sources:` frontmatter
 * list. Entries are wikilinks; only the `[[raw/<slug>]]` form is kept — the
 * `[[wiki/<folder>/<slug>]]` form refers to other in-vault concepts and is
 * already surfaced via the backlinks graph.
 *
 * Returns slugs in author-written order, deduplicated. Used by the importer
 * to drive raw-doc resolution.
 */
export function extractRawSlugsFromSources(
  sources: string[] | undefined
): string[] {
  if (!sources) {
    return [];
  }
  const seen = new Set<string>();
  const slugs: string[] = [];
  for (const entry of sources) {
    for (const rawSlug of extractRawSlugs(entry)) {
      if (seen.has(rawSlug)) {
        continue;
      }
      seen.add(rawSlug);
      slugs.push(rawSlug);
    }
  }
  return slugs;
}

/**
 * Pull every raw slug referenced inline in an article body. Mirrors the
 * resolution rules in `rewriteWikilinks` but only returns `raw/...` targets
 * — internal slugs go through `extractInternalSlugs`. Duplicates are
 * preserved so callers can keep their own per-target state if needed.
 */
export function extractRawSlugsFromBody(body: string): string[] {
  return extractRawSlugs(body);
}

/**
 * Every raw slug an article may need resolved. `explicit` is its `sources:`
 * list plus inline `[[raw/...]]` links; `bare` is `[[slug]]` links matching no
 * article (`knownSlugs`) — an author writing `[[some-clipping]]` for a raw
 * doc. Bare ones are only candidates: `loadRawDoc` returns null when no such
 * file exists. Shared by the upfront validation pass and per-article
 * resolution so both look at the same files.
 */
export function collectRawCandidateSlugs(args: {
  body: string;
  frontmatterSources: string[] | undefined;
  knownSlugs: ReadonlyMap<string, unknown>;
}): { bare: string[]; explicit: string[] } {
  const explicit = [
    ...new Set([
      ...extractRawSlugsFromSources(args.frontmatterSources),
      ...extractRawSlugsFromBody(args.body),
    ]),
  ];
  const bare = extractInternalSlugs(args.body, { dedup: true }).filter(
    (slug) => slug !== "" && !args.knownSlugs.has(slug)
  );
  return { explicit, bare };
}

const errorMessage = (err: unknown): string =>
  err instanceof Error ? err.message : String(err);

/**
 * Upfront frontmatter validation: parse every wiki note, then every `raw/` doc
 * the in-scope notes reference, and report ALL failures in one error before
 * the caller writes anything. Otherwise a bad file surfaces only when the run
 * reaches it — one file per run, sometimes after articles were already
 * emitted.
 *
 * Every note is parsed regardless of `onlySlug` (the slug→title map, catalog
 * check and MOC membership need the full corpus); the raw docs checked are
 * those cited by the notes that will be emitted — just `onlySlug`'s under
 * `--only`, else all non-archived ones. `loadRawDoc` is memoised, so the later
 * per-article resolution re-uses these parses instead of repeating them.
 */
export async function parseAndValidateVault(args: {
  concurrency: number;
  onlySlug: string | null;
  rawRoot: string;
  sources: WikiSource[];
}): Promise<ParsedWikiFile[]> {
  const { concurrency, onlySlug, rawRoot, sources } = args;
  const failures: string[] = [];

  const attempts = await runWithConcurrency(sources, concurrency, (source) =>
    parseWikiFile(source).then(
      (parsed) => ({ parsed }),
      (error: unknown) => ({ error })
    )
  );
  const allParsed: ParsedWikiFile[] = [];
  for (const attempt of attempts) {
    if ("parsed" in attempt) {
      allParsed.push(attempt.parsed);
    } else {
      failures.push(errorMessage(attempt.error));
    }
  }

  const slugTitleMap = buildSlugTitleMap(allParsed);
  const citedBy = new Map<string, string>();
  for (const parsed of allParsed) {
    const inScope = onlySlug
      ? parsed.source.slug === onlySlug
      : parsed.frontmatter.archived !== true;
    if (!inScope) {
      continue;
    }
    const { explicit, bare } = collectRawCandidateSlugs({
      body: parsed.body,
      frontmatterSources: parsed.frontmatter.sources,
      knownSlugs: slugTitleMap,
    });
    for (const rawSlug of [...explicit, ...bare]) {
      if (!citedBy.has(rawSlug)) {
        citedBy.set(rawSlug, parsed.source.slug);
      }
    }
  }
  const cited = [...citedBy];
  const rawResults = await Promise.allSettled(
    cited.map(([rawSlug]) => loadRawDoc(rawRoot, rawSlug))
  );
  for (const [i, result] of rawResults.entries()) {
    if (result.status === "rejected") {
      failures.push(`${errorMessage(result.reason)} (cited by ${cited[i][1]})`);
    }
  }

  if (failures.length > 0) {
    throw new Error(
      `${failures.length} vault file(s) failed frontmatter validation; nothing was written.\n` +
        failures.map((failure) => `  - ${failure}`).join("\n")
    );
  }
  return allParsed;
}

/**
 * Read and parse a single `raw/<slug>.md` document. Returns `null` when the
 * file is missing — callers warn and fall back to the humanised slug rather
 * than fail the whole import.
 *
 * URL is taken from the raw doc's `source:` frontmatter; we trust the
 * vault here (raw docs are author-curated clippings) and only normalise
 * empty / non-http(s) values to `undefined` so the rendered output never
 * produces a broken or relative link.
 *
 * Memoised on the resolved path: `resolveRawSources` builds its index once per
 * article, so without this the same few hundred raw files are re-read and
 * re-parsed once per citing article. Raw docs do not change during a run.
 */
export function loadRawDoc(
  rawRoot: string,
  slug: string
): Promise<RawDoc | null> {
  const absolutePath = join(rawRoot, `${slug}.md`);
  const cached = rawDocCache.get(absolutePath);
  if (cached) {
    return cached;
  }
  const pending = readRawDoc(absolutePath, slug);
  rawDocCache.set(absolutePath, pending);
  return pending;
}

const rawDocCache = new Map<string, Promise<RawDoc | null>>();

async function readRawDoc(
  absolutePath: string,
  slug: string
): Promise<RawDoc | null> {
  let raw: string;
  try {
    raw = await Bun.file(absolutePath).text();
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") {
      return null;
    }
    throw err;
  }

  // Unparseable frontmatter stays fatal (a silently URL-less citation is
  // exactly the audit trail drift this importer fails loudly on).
  const { data } = parseFrontmatter(raw, absolutePath, "raw/ document");
  const rawData = data as {
    author?: unknown;
    published?: unknown;
    source?: unknown;
    title?: unknown;
  };
  const title =
    typeof rawData.title === "string" && rawData.title.trim().length > 0
      ? rawData.title.trim()
      : humanizeRawSlug(slug);
  const candidateUrl =
    typeof rawData.source === "string" ? rawData.source.trim() : "";
  const url =
    candidateUrl.length > 0 && HTTP_URL_RE.test(candidateUrl)
      ? candidateUrl
      : undefined;
  const author =
    typeof rawData.author === "string" && rawData.author.trim().length > 0
      ? rawData.author.trim()
      : undefined;
  const published = normalisePublished(rawData.published);

  return {
    slug,
    title,
    url,
    ...(author ? { author } : {}),
    ...(published ? { published } : {}),
  };
}

/** Normalise a raw doc's `published` value (Date or string) to `YYYY-MM-DD`. */
function normalisePublished(value: unknown): string | undefined {
  if (value instanceof Date) {
    return value.toISOString().slice(0, 10);
  }
  if (typeof value === "string" && value.trim().length > 0) {
    return value.trim();
  }
}

function humanizeRawSlug(slug: string): string {
  return humanizeSlug(slug);
}

export function stripWikilinksToText(input: string): string {
  return stripToText(input);
}

export function buildSlugTitleMap(
  parsed: ParsedWikiFile[]
): Map<string, string> {
  const map = new Map<string, string>();
  for (const file of parsed) {
    const title =
      file.frontmatter.title?.trim() ?? titleFromSlug(file.source.slug);
    map.set(file.source.slug, title);
  }
  return map;
}

/**
 * Normalise a wiki note's raw `tags` into the list emitted to article
 * frontmatter: trimmed, lowercased, de-duplicated, empties dropped, source
 * order preserved. The note's `tags` are the real subject labels — distinct
 * from the note's single `domain`, which is resolved from MOC membership
 * (see `domains.ts`) rather than from tags.
 */
export function normaliseTags(tags: readonly string[] | undefined): string[] {
  if (!tags) {
    return [];
  }
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of tags) {
    const tag = raw.trim().toLowerCase();
    if (tag.length > 0 && !seen.has(tag)) {
      seen.add(tag);
      result.push(tag);
    }
  }
  return result;
}

/**
 * Resolve the article's publish date:
 *   concepts → created → updated → mtime
 *   derived  → date → generated → created → updated → mtime
 * Always `YYYY-MM-DD`.
 */
export function resolveDate(file: ParsedWikiFile): string {
  const { frontmatter, source, mtime } = file;
  const candidate =
    source.folder === "concepts"
      ? (frontmatter.created ?? frontmatter.updated)
      : (frontmatter.date ??
        frontmatter.generated ??
        frontmatter.created ??
        frontmatter.updated);
  if (candidate) {
    return normaliseDate(candidate);
  }
  return mtime.toISOString().slice(0, 10);
}

function normaliseDate(value: string | Date): string {
  if (value instanceof Date) {
    return value.toISOString().slice(0, 10);
  }
  const trimmed = String(value).trim();
  if (ISO_DATE_RE.test(trimmed)) {
    return trimmed;
  }
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    throw new Error(`Unparseable date value: ${trimmed}`);
  }
  return parsed.toISOString().slice(0, 10);
}
