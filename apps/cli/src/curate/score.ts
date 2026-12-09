import type { ArticleVisibility } from "@howardism/article-contract";

/** Default inbound-citation floor for an article that is not an entity. */
export const DEFAULT_MIN_CITATIONS = 20;
/** Default inbound-citation floor for an `Entity`-kind article. */
export const DEFAULT_ENTITY_MIN_CITATIONS = 30;

export interface Thresholds {
  entityMinCitations: number;
  minCitations: number;
}

export interface ArticleFacts {
  /** Inbound citing articles: `graph.backlinks[slug].length`. */
  citations: number;
  /** The vault's `visibility:` decision, or `undefined` when none is made. */
  current: ArticleVisibility | undefined;
  domain: string;
  slug: string;
  /** Article kind (`Concept`/`Entity`/`Essay`/`Index`). */
  tag: string;
  title: string;
  /** Slug has a zh-TW translation; reported and a sort tie-break only. */
  translated: boolean;
}

/** `""` is a page with no decision, kept only by `--retire`. */
export type ProposedVisibility = ArticleVisibility | "";

export interface Proposal extends ArticleFacts {
  proposed: ProposedVisibility;
  reason: string;
}

/**
 * Propose a visibility for one article. The vault decides: a page that already
 * carries `visibility` keeps it. Otherwise Index pages are always public and
 * the rest need enough inbound citations; a miss proposes `unlisted`, never
 * `local`, because the corpus is already indexed and retirement goes through
 * `unlisted` for one release first.
 *
 * `retire` is the second retirement step: only a decided `unlisted` page moves
 * (to `local`); every other page keeps its current value, undecided included.
 */
export function propose(
  facts: ArticleFacts,
  thresholds: Thresholds,
  retire: boolean
): Proposal {
  const { current } = facts;
  if (retire) {
    if (current === "unlisted") {
      return { ...facts, proposed: "local", reason: "retire" };
    }
    return {
      ...facts,
      proposed: current ?? "",
      reason: current ? "decided" : "undecided",
    };
  }
  if (current) {
    return { ...facts, proposed: current, reason: "decided" };
  }
  if (facts.tag === "Index") {
    return { ...facts, proposed: "public", reason: "index" };
  }
  const min =
    facts.tag === "Entity"
      ? thresholds.entityMinCitations
      : thresholds.minCitations;
  return facts.citations >= min
    ? {
        ...facts,
        proposed: "public",
        reason: `citations>=${min}`,
      }
    : {
        ...facts,
        proposed: "unlisted",
        reason: `citations<${min}`,
      };
}

const PROPOSED_ORDER: Record<ProposedVisibility, number> = {
  public: 0,
  unlisted: 1,
  local: 2,
  "": 3,
};

/** Proposed value, then citations descending; translated, then slug break ties. */
export function compareProposals(a: Proposal, b: Proposal): number {
  return (
    PROPOSED_ORDER[a.proposed] - PROPOSED_ORDER[b.proposed] ||
    b.citations - a.citations ||
    Number(b.translated) - Number(a.translated) ||
    a.slug.localeCompare(b.slug)
  );
}

export const TSV_HEADER = [
  "slug",
  "title",
  "tag",
  "domain",
  "citations",
  "translated",
  "current",
  "proposed",
  "reason",
] as const;

const TSV_UNSAFE = /[\t\r\n]+/gu;

export function toTsv(proposals: readonly Proposal[]): string {
  const rows = proposals.map((p) =>
    [
      p.slug,
      p.title.replace(TSV_UNSAFE, " "),
      p.tag,
      p.domain,
      String(p.citations),
      p.translated ? "yes" : "no",
      p.current ?? "",
      p.proposed,
      p.reason,
    ].join("\t")
  );
  return `${[TSV_HEADER.join("\t"), ...rows].join("\n")}\n`;
}

/** Public count per domain over `proposals`, domains with none included as 0. */
export function publicByDomain(
  proposals: readonly Proposal[],
  knownDomains: readonly string[]
): Map<string, number> {
  const counts = new Map<string, number>(knownDomains.map((d) => [d, 0]));
  for (const p of proposals) {
    const domain = p.domain || "(none)";
    const prev = counts.get(domain) ?? 0;
    counts.set(domain, prev + (p.proposed === "public" ? 1 : 0));
  }
  return counts;
}
