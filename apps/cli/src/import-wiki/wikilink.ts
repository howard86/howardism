import { titleFromSlug } from "@howardism/article-contract/markup";

/** Single source of truth for the [[wikilink]] grammar.
 *  Group 1 = target (incl. any wiki/ or raw/ prefix and #anchor).
 *  Group 2 = optional label, after `|` or Obsidian's table-escaped `\|`.
 *  Targets stay line-scoped; labels may soft-wrap, but cannot cross a blank
 *  line or another link opener. Truncated digest links must not swallow the
 *  next valid link. */
const WIKILINK_RE =
  /\[\[(?<target>[^[\]|\\\n]+)(?:\\?\|(?<label>(?:[^[\]\n]|\n(?![ \t]*\n))+))?\]\]/gu;

/** Fenced blocks (``` / ~~~) and inline code spans, in one alternation.
 *  Inline spans are line-scoped: an unclosed backtick must not swallow the
 *  rest of the file. `\k<ticks>` makes a run of N backticks close only on N. */
const CODE_REGION_RE =
  /^[ \t]*(?:```|~~~)[^\n]*\n[\s\S]*?^[ \t]*(?:```|~~~)[^\n]*$|(?<ticks>`+)(?:(?!\k<ticks>)[^\n])+?\k<ticks>/gmu;
const FENCE_LINE_RE = /^[ \t]*(?:```|~~~)/u;
/** Inline code spans alone. The fenced branch of {@link CODE_REGION_RE}
 *  needs a newline to match, so a single line can only ever hit this
 *  alternative — and the line-by-line callers track fences themselves. */
const INLINE_CODE_SPAN_RE = /(?<ticks>`+)(?:(?!\k<ticks>)[^\n])+?\k<ticks>/gu;

// The earliest opener wins: a whole code region protects quoted grammar,
// while a whole wikilink keeps code spans in its label inside the prose scan.
const CODE_OR_WIKILINK_RE = new RegExp(
  `${CODE_REGION_RE.source}|${WIKILINK_RE.source}`,
  "gmu"
);
const INLINE_CODE_OR_WIKILINK_RE = new RegExp(
  `${INLINE_CODE_SPAN_RE.source}|${WIKILINK_RE.source}`,
  "gu"
);

const HUMANIZE_RE = /[._-]+/gu;
const WHITESPACE_RE = /\s+/gu;
const LINE_BREAK_RE = /\n/gu;

/**
 * Split `input` at code-region boundaries and yield only the prose between
 * them. The vault documents its own link grammar in prose — `` `[[raw/...]]` ``
 * — and resolving those turns a quoted pattern into a broken link (or, worse,
 * a real one plus a phantom backlink in the graph).
 */
function* proseSegments(
  input: string,
  regionRe: RegExp = CODE_OR_WIKILINK_RE
): Generator<string> {
  let last = 0;
  for (const match of input.matchAll(regionRe)) {
    if (match[0].startsWith("[[")) {
      continue;
    }
    yield input.slice(last, match.index);
    last = match.index + match[0].length;
  }
  yield input.slice(last);
}

/** Rewrite the prose between code regions, leaving code byte-identical. */
function replaceOutsideCode(
  input: string,
  replace: (segment: string) => string,
  regionRe: RegExp = CODE_OR_WIKILINK_RE
): string {
  let out = "";
  let last = 0;
  for (const match of input.matchAll(regionRe)) {
    if (match[0].startsWith("[[")) {
      continue;
    }
    out += replace(input.slice(last, match.index)) + match[0];
    last = match.index + match[0].length;
  }
  return out + replace(input.slice(last));
}

export type WikiTarget =
  | { kind: "internal"; slug: string; anchor: string | null }
  | { kind: "raw"; rawSlug: string };

export interface WikiToken {
  label: string | null;
  target: WikiTarget;
}

/** Normalisation lives HERE and nowhere else. */
function classifyTarget(rawTarget: string): WikiTarget {
  if (rawTarget.startsWith("raw/")) {
    return { kind: "raw", rawSlug: rawTarget.slice("raw/".length) };
  }
  const hash = rawTarget.indexOf("#");
  const path = hash < 0 ? rawTarget : rawTarget.slice(0, hash);
  const anchor = hash < 0 ? null : rawTarget.slice(hash + 1);
  const slug = path
    .slice(path.lastIndexOf("/") + 1)
    .trim()
    .toLowerCase();
  return { kind: "internal", slug, anchor };
}

/** Humanise a raw slug: replace punctuation with spaces, collapse whitespace. */
export function humanize(raw: string): string {
  const decoded = raw
    .replace(HUMANIZE_RE, " ")
    .replace(WHITESPACE_RE, " ")
    .trim();
  return decoded.length > 0 ? decoded : raw;
}

/** Scan once; classify every match. Source order. No dedup. */
export function tokenizeWikilinks(input: string): WikiToken[] {
  const tokens: WikiToken[] = [];
  for (const segment of proseSegments(input)) {
    for (const match of segment.matchAll(WIKILINK_RE)) {
      const [, target] = match;
      const label = match[2] ? match[2].trim() : null;
      tokens.push({ label, target: classifyTarget(target) });
    }
  }
  return tokens;
}

/** Internal slugs (kind==="internal"), source order, lowercased + anchor-stripped. */
export function extractInternalSlugs(
  input: string,
  opts?: { dedup?: boolean }
): string[] {
  return internalSlugsIn(
    proseSegments(input),
    opts?.dedup ? new Set<string>() : null
  );
}

/** The slug scan itself, over already-segmented prose. */
function internalSlugsIn(
  segments: Iterable<string>,
  seen: Set<string> | null
): string[] {
  const slugs: string[] = [];
  for (const segment of segments) {
    for (const match of segment.matchAll(WIKILINK_RE)) {
      const [, target] = match;
      const classified = classifyTarget(target);
      if (classified.kind === "raw") {
        continue;
      }
      const { slug } = classified;
      if (slug === "" && classified.anchor === null) {
        continue;
      }
      if (seen) {
        if (seen.has(slug)) {
          continue;
        }
        seen.add(slug);
      }
      slugs.push(slug);
    }
  }
  return slugs;
}

/**
 * Below this, the citing line is a bare index entry (`- [[foo]]`, a MOC table
 * row) with no prose worth quoting — the backlink shows the target's own
 * description instead.
 */
const MIN_CONTEXT_CHARS = 60;
const MAX_CONTEXT_CHARS = 100;

const HEADING_MARKER_RE = /^#{1,6}\s+/u;
const LIST_MARKER_RE = /^[>\s]*(?:[-*+]|\d+\.)\s+/u;
const MD_LINK_RE = /\[(?<text>[^\]]+)\]\([^)]*\)/gu;
const TABLE_CELL_RE = /\s*\\?\|\s*/gu;
const EMPHASIS_RE = /[*`]+/gu;
const TRIM_SEPARATORS_RE = /^[·\s]+|[·\s]+$/gu;

export interface LinkOccurrence {
  /** The citing line as plain text, or null when it carries no real prose. */
  context: string | null;
  /** How many times this body links the target. */
  count: number;
  slug: string;
}

/**
 * Internal links with their repeat count and the best line they appear in —
 * one entry per distinct target. "Best" is the longest qualifying line, which
 * favours prose over the bare list entries a target usually also appears in.
 */
export function extractLinkOccurrences(input: string): LinkOccurrence[] {
  const byTarget = new Map<string, LinkOccurrence>();
  let inFence = false;
  // Keep a soft-wrapped link on one logical line for both its graph edge and
  // backlink context. Quoted grammar and fenced examples remain untouched.
  const joined = replaceOutsideCode(input, (segment) =>
    segment.replace(WIKILINK_RE, (link) => link.replace(LINE_BREAK_RE, " "))
  );
  for (const line of joined.split("\n")) {
    if (FENCE_LINE_RE.test(line)) {
      inFence = !inFence;
      continue;
    }
    // Nothing to resolve and nothing to quote: the overwhelming majority of
    // lines, and the only reason the two scans below stay cheap.
    if (inFence || !line.includes("[[")) {
      continue;
    }
    const slugs = internalSlugsIn(
      proseSegments(line, INLINE_CODE_OR_WIKILINK_RE),
      null
    );
    if (slugs.length === 0) {
      continue;
    }
    const context = lineContext(line);
    for (const slug of slugs) {
      const existing = byTarget.get(slug);
      if (!existing) {
        byTarget.set(slug, { slug, count: 1, context });
        continue;
      }
      existing.count += 1;
      if (
        context &&
        (existing.context === null || context.length > existing.context.length)
      ) {
        existing.context = context;
      }
    }
  }
  return [...byTarget.values()];
}

function lineContext(line: string): string | null {
  const text = replaceOutsideCode(
    line,
    toDisplayText,
    INLINE_CODE_OR_WIKILINK_RE
  )
    .replace(HEADING_MARKER_RE, "")
    .replace(LIST_MARKER_RE, "")
    .replace(MD_LINK_RE, "$1")
    .replace(TABLE_CELL_RE, " · ")
    .replace(EMPHASIS_RE, "")
    .replace(WHITESPACE_RE, " ")
    .replace(TRIM_SEPARATORS_RE, "");
  if (text.length < MIN_CONTEXT_CHARS) {
    return null;
  }
  if (text.length <= MAX_CONTEXT_CHARS) {
    return text;
  }
  const cut = text.slice(0, MAX_CONTEXT_CHARS);
  const lastSpace = cut.lastIndexOf(" ");
  const clipped =
    lastSpace > MAX_CONTEXT_CHARS / 2 ? cut.slice(0, lastSpace) : cut;
  return `${clipped.trimEnd()}…`;
}

/** Raw slugs (kind==="raw"), source order, ORIGINAL case + sub-paths. */
export function extractRawSlugs(
  input: string,
  opts?: { dedup?: boolean }
): string[] {
  const slugs: string[] = [];
  const seen = opts?.dedup ? new Set<string>() : null;
  for (const segment of proseSegments(input)) {
    for (const match of segment.matchAll(WIKILINK_RE)) {
      const [, target] = match;
      if (!target.startsWith("raw/")) {
        continue;
      }
      const rawSlug = target.slice("raw/".length);
      if (!rawSlug) {
        continue;
      }
      if (seen) {
        if (seen.has(rawSlug)) {
          continue;
        }
        seen.add(rawSlug);
      }
      slugs.push(rawSlug);
    }
  }
  return slugs;
}

function toDisplayText(segment: string): string {
  return segment.replace(WIKILINK_RE, (_match, target, label) => {
    if (label) {
      return String(label).trim();
    }
    const classified = classifyTarget(String(target));
    if (classified.kind === "raw") {
      return humanize(classified.rawSlug.split("/").at(-1) ?? "");
    }
    return classified.slug
      ? titleFromSlug(classified.slug)
      : humanize(classified.anchor ?? "");
  });
}

/** Replace each wikilink with its plain-text display form. Single-pass. */
export function stripToText(input: string): string {
  return replaceOutsideCode(input, toDisplayText);
}

export type WikiResolver = (token: WikiToken) => string;

/** Replace each wikilink via the injected resolver. Single .replace pass. */
export function rewriteToMarkdown(
  input: string,
  resolve: WikiResolver
): { body: string } {
  const body = replaceOutsideCode(input, (segment) =>
    segment.replace(WIKILINK_RE, (_match, target, label) => {
      const classified = classifyTarget(String(target));
      const labelStr = label ? String(label).trim() : null;
      return resolve({ label: labelStr, target: classified });
    })
  );
  return { body };
}
