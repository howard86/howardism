import type { ArticleVisibility } from "@howardism/article-contract";
import { ARTICLE_VISIBILITIES } from "@howardism/article-contract";
import matter from "gray-matter";

export interface ProposalRow {
  current: string;
  proposed: string;
  slug: string;
}

const EOL = /\r?\n/u;
const FENCE = /^---[ \t]*$/u;
const VISIBILITY_LINE = /^visibility[ \t]*:.*$/u;
const LINE_SPLIT = /(?<=\n)/u;

export const isVisibility = (value: unknown): value is ArticleVisibility =>
  (ARTICLE_VISIBILITIES as readonly unknown[]).includes(value);

/** Parse a proposal TSV (header named, so column order may change). */
export function parseProposalTsv(text: string): ProposalRow[] {
  const lines = text.split(EOL).filter((line) => line.length > 0);
  const header = (lines[0] ?? "").split("\t");
  const currentAt = header.indexOf("current");
  const slugAt = header.indexOf("slug");
  const proposedAt = header.indexOf("proposed");
  if (slugAt < 0 || proposedAt < 0 || currentAt < 0) {
    throw new Error(
      'Proposal TSV needs "slug", "current" and "proposed" columns.'
    );
  }
  return lines.slice(1).map((line) => {
    const cells = line.split("\t");
    if (cells[currentAt] === undefined) {
      throw new Error(`${cells[slugAt] ?? ""}: missing current value column`);
    }
    return {
      current: cells[currentAt].trim(),
      slug: cells[slugAt] ?? "",
      proposed: (cells[proposedAt] ?? "").trim(),
    };
  });
}

/** The page's decided `visibility:`, or `undefined` when it has none. */
export function readVisibility(text: string): ArticleVisibility | undefined {
  const value = (matter(text, {}).data as { visibility?: unknown }).visibility;
  if (value === undefined || value === null) {
    return;
  }
  if (!isVisibility(value)) {
    throw new Error(`invalid visibility ${JSON.stringify(value)}`);
  }
  return value;
}

/**
 * Set `visibility: <value>` inside the page's frontmatter block: replace an
 * existing line, else insert one before the closing `---`. Every other byte,
 * line endings included, is left as written.
 */
export function setVisibility(text: string, value: ArticleVisibility): string {
  const lines = text.split(LINE_SPLIT);
  const bare = (line: string | undefined) => (line ?? "").replace(EOL, "");
  if (!FENCE.test(bare(lines[0]))) {
    throw new Error("page has no frontmatter block");
  }
  const close = lines.findIndex((line, i) => i > 0 && FENCE.test(bare(line)));
  if (close < 0) {
    throw new Error("frontmatter block is not closed");
  }
  const eol = lines[0]?.endsWith("\r\n") ? "\r\n" : "\n";
  const at = lines.findIndex(
    (line, i) => i > 0 && i < close && VISIBILITY_LINE.test(bare(line))
  );
  if (at >= 0) {
    const ending = lines[at]?.match(EOL)?.[0] ?? "";
    lines[at] = `visibility: ${value}${ending}`;
  } else {
    lines.splice(close, 0, `visibility: ${value}${eol}`);
  }
  return lines.join("");
}

export interface PageState {
  /** Vault path of the page, for writing back. */
  path: string;
  text: string;
}

export interface ApplyPlan {
  /** Pages to rewrite, with their new text. */
  changes: { path: string; slug: string; text: string }[];
  /** Everything that blocks the run; non-empty means nothing may be written. */
  errors: string[];
  unchanged: number;
}

function applyRow(
  { current: expected, proposed }: ProposalRow,
  page: PageState,
  force: boolean
): string | undefined {
  if (proposed === "") {
    return;
  }
  if (!isVisibility(proposed)) {
    throw new Error(`invalid proposed value "${proposed}"`);
  }
  if (expected !== "" && !isVisibility(expected)) {
    throw new Error(`invalid current value "${expected}"`);
  }
  const current = readVisibility(page.text);
  if (current === proposed) {
    return;
  }
  if ((current ?? "") !== expected) {
    throw new Error("visibility changed since this proposal was generated");
  }
  if (current === "public" && proposed === "local" && !force) {
    throw new Error(
      "public -> local refused; go through unlisted for one release (or pass --force)"
    );
  }
  return setVisibility(page.text, proposed);
}

/**
 * Validate every row against the vault before any write. `pages` maps slug to
 * the page as it is on disk now. Public -> local is refused without `force`:
 * an indexed URL goes through `unlisted` for one release first.
 */
export function planApply(
  rows: readonly ProposalRow[],
  pages: ReadonlyMap<string, PageState>,
  force: boolean
): ApplyPlan {
  const plan: ApplyPlan = { changes: [], errors: [], unchanged: 0 };
  const seen = new Set<string>();
  for (const row of rows) {
    const { slug } = row;
    if (seen.has(slug)) {
      plan.errors.push(`${slug}: listed more than once`);
      continue;
    }
    seen.add(slug);
    const page = pages.get(slug);
    if (!page) {
      plan.errors.push(`${slug}: unknown slug (no vault page)`);
      continue;
    }
    try {
      const text = applyRow(row, page, force);
      if (text === undefined) {
        plan.unchanged += 1;
      } else {
        plan.changes.push({ slug, path: page.path, text });
      }
    } catch (err) {
      plan.errors.push(`${slug}: ${(err as Error).message}`);
    }
  }
  return plan;
}
