import type { ArticleVisibility } from "@howardism/article-contract";

/** Default number of articles proposed public, `moc-*` hubs not counted. */
export const DEFAULT_TARGET = 250;
/** Default per-domain floor: each domain keeps its top N articles public. */
export const DEFAULT_DOMAIN_MIN = 3;
/** Weight of the AI grade in the combined score; citations carry the rest. */
export const AI_WEIGHT = 0.6;

const MOC_PREFIX = "moc-";
const NO_COHORT = "undated";
const DATE_PREFIX = /^(?<year>\d{4})-(?<month>\d{2})/u;

export interface ArticleFacts {
  /** AI grade mapped to 0..1; absent when the article is unjudged. */
  ai?: number;
  /** The AI's one-sentence reason, for the author's review. */
  aiReason?: string;
  /** Inbound citing articles: `graph.backlinks[slug].length`. */
  citations: number;
  /** The vault's `visibility:` decision, or `undefined` when none is made. */
  current: ArticleVisibility | undefined;
  /** `meta.date`; its calendar quarter is the citation cohort. */
  date: string;
  domain: string;
  /** Slug the AI says this article substantially repeats, if any. */
  duplicateOf?: string | null;
  /**
   * A vault-generated page (`generated: true`), such as the open-questions
   * dashboards: vault maintenance, never proposed public.
   */
  generated?: boolean;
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
  /** Percentile (0..1) of `ai` among every graded article; absent when unjudged. */
  aiPct?: number;
  /** Percentile (0..1) of `citations` within the article's date cohort. */
  citationPct: number;
  proposed: ProposedVisibility;
  reason: string;
  /** `0.6 * aiPct + 0.4 * citationPct`, or `citationPct` alone when unjudged. */
  score: number;
  /** What the ranking would choose, whatever the vault already decided. */
  suggested: "public" | "unlisted";
}

export interface RankOptions {
  /** Each domain's top N eligible articles are public before the target fills. */
  domainMin: number;
  /** `--retire`: only a decided `unlisted` page moves (to `local`). */
  retire: boolean;
  /** Public articles to propose, `moc-*` hubs not counted. */
  target: number;
}

export const isMoc = (slug: string): boolean => slug.startsWith(MOC_PREFIX);

/** Calendar quarter of an ISO-ish date, e.g. `2026-Q3`; `undated` when unparsable. */
export function cohortOf(date: string): string {
  const groups = DATE_PREFIX.exec(date)?.groups;
  if (!groups) {
    return NO_COHORT;
  }
  const month = Number(groups.month);
  if (month < 1 || month > 12) {
    return NO_COHORT;
  }
  return `${groups.year}-Q${Math.ceil(month / 3)}`;
}

/**
 * Percentile rank (0..1) of each article's citations among its date cohort, so
 * a new article competes with its peers instead of with years of accumulated
 * links. Ties share the middle of their block; a lone article scores 0.5.
 */
export function citationPercentiles(
  facts: readonly ArticleFacts[]
): Map<string, number> {
  const cohorts = new Map<string, number[]>();
  for (const f of facts) {
    const key = cohortOf(f.date);
    const counts = cohorts.get(key);
    if (counts) {
      counts.push(f.citations);
    } else {
      cohorts.set(key, [f.citations]);
    }
  }
  const out = new Map<string, number>();
  for (const f of facts) {
    const counts = cohorts.get(cohortOf(f.date)) ?? [];
    if (counts.length < 2) {
      out.set(f.slug, 0.5);
      continue;
    }
    let less = 0;
    let equal = 0;
    for (const c of counts) {
      if (c < f.citations) {
        less += 1;
      } else if (c === f.citations) {
        equal += 1;
      }
    }
    out.set(f.slug, (less + (equal - 1) / 2) / (counts.length - 1));
  }
  return out;
}

/**
 * Percentile rank (0..1) of each graded article's AI grade among all graded
 * articles. The engine grades leniently (most articles land at 4 of 5), so the
 * raw grade barely separates articles; ranked like citations, it carries the
 * same weight. Ties share the middle of their block; a lone grade scores 0.5.
 */
export function aiPercentiles(
  facts: readonly ArticleFacts[]
): Map<string, number> {
  const grades = facts.flatMap((f) => (f.ai === undefined ? [] : [f.ai]));
  const out = new Map<string, number>();
  for (const f of facts) {
    if (f.ai === undefined) {
      continue;
    }
    if (grades.length < 2) {
      out.set(f.slug, 0.5);
      continue;
    }
    let less = 0;
    let equal = 0;
    for (const g of grades) {
      if (g < f.ai) {
        less += 1;
      } else if (g === f.ai) {
        equal += 1;
      }
    }
    out.set(f.slug, (less + (equal - 1) / 2) / (grades.length - 1));
  }
  return out;
}

export const combinedScore = (
  aiPct: number | undefined,
  citationPct: number
) =>
  aiPct === undefined
    ? citationPct
    : AI_WEIGHT * aiPct + (1 - AI_WEIGHT) * citationPct;

interface Scored {
  aiPct?: number;
  citationPct: number;
  facts: ArticleFacts;
  score: number;
}

const byScore = (a: Scored, b: Scored): number =>
  b.score - a.score ||
  b.facts.citations - a.facts.citations ||
  Number(b.facts.translated) - Number(a.facts.translated) ||
  a.facts.slug.localeCompare(b.facts.slug);

interface Choice {
  reason: string;
  suggested: "public" | "unlisted";
}

/**
 * What the ranking would choose for every article. `moc-*` hubs are always
 * public (domain pages render them) and vault-generated pages never are, not
 * even to fill a domain minimum. Every other article, Index included, is
 * ranked by score: each domain's top `domainMin` are public, then the rest of
 * the top `target`. An AI-flagged duplicate of a higher-ranked article is only
 * noted in its reason: the flag misfires on articles that share a subject
 * (`reward-hacking` against `evaluation-awareness-and-grader-gaming`), so the
 * author decides.
 */
function choose(
  ranked: readonly Scored[],
  options: Pick<RankOptions, "domainMin" | "target">
): Map<string, Choice> {
  const order = new Map(ranked.map((s, i) => [s.facts.slug, i]));
  const choices = new Map<string, Choice>();
  const duplicates = new Map<string, string>();
  const eligible: Scored[] = [];
  for (const scored of ranked) {
    const { slug, duplicateOf } = scored.facts;
    if (isMoc(slug)) {
      choices.set(slug, { suggested: "public", reason: "moc" });
      continue;
    }
    if (scored.facts.generated) {
      choices.set(slug, { suggested: "unlisted", reason: "generated" });
      continue;
    }
    const at = duplicateOf ? order.get(duplicateOf) : undefined;
    if (duplicateOf && at !== undefined && at < (order.get(slug) ?? 0)) {
      duplicates.set(slug, duplicateOf);
    }
    eligible.push(scored);
  }

  const guaranteed = new Set<string>();
  const perDomain = new Map<string, number>();
  for (const { facts } of eligible) {
    if (!facts.domain) {
      continue;
    }
    const taken = perDomain.get(facts.domain) ?? 0;
    if (taken < options.domainMin) {
      perDomain.set(facts.domain, taken + 1);
      guaranteed.add(facts.slug);
    }
  }
  const pureTop = new Set(
    eligible.slice(0, options.target).map((s) => s.facts.slug)
  );
  const publicSlugs = new Set(guaranteed);
  for (const { facts } of eligible) {
    if (publicSlugs.size >= options.target) {
      break;
    }
    publicSlugs.add(facts.slug);
  }
  eligible.forEach(({ facts }, index) => {
    const position = index + 1;
    if (!publicSlugs.has(facts.slug)) {
      choices.set(facts.slug, {
        suggested: "unlisted",
        reason: `below target (rank ${position})`,
      });
    } else if (pureTop.has(facts.slug)) {
      choices.set(facts.slug, {
        suggested: "public",
        reason: `rank ${position}`,
      });
    } else {
      choices.set(facts.slug, {
        suggested: "public",
        reason: `domain minimum (rank ${position})`,
      });
    }
    const original = duplicates.get(facts.slug);
    const choice = choices.get(facts.slug);
    if (original && choice) {
      choice.reason += `; possible duplicate of ${original}`;
    }
  });
  return choices;
}

/**
 * Propose a visibility for every article. The vault decides: a page that
 * already carries `visibility` keeps it as `proposed`, and `suggested` shows
 * what the ranking would choose (`promote?`/`demote?` when that changes
 * whether the page is public). Undecided pages take the ranking's choice, and
 * only ever `public` or `unlisted`, never `local`, because the corpus is
 * already indexed and retirement goes through `unlisted` for one release first.
 *
 * `retire` is the second retirement step: only a decided `unlisted` page moves
 * (to `local`); every other page keeps its current value, undecided included.
 */
export function rank(
  facts: readonly ArticleFacts[],
  options: RankOptions
): Proposal[] {
  const pct = citationPercentiles(facts);
  const aiPct = aiPercentiles(facts);
  const ranked: Scored[] = facts
    .map((f) => {
      const citationPct = pct.get(f.slug) ?? 0.5;
      const graded = aiPct.get(f.slug);
      return {
        facts: f,
        aiPct: graded,
        citationPct,
        score: combinedScore(graded, citationPct),
      };
    })
    .sort(byScore);
  const choices = choose(ranked, options);

  return ranked.map(({ facts: f, aiPct: graded, citationPct, score }) => {
    const choice = choices.get(f.slug) ?? {
      suggested: "unlisted" as const,
      reason: "",
    };
    const base = {
      ...f,
      aiPct: graded,
      citationPct,
      score,
      suggested: choice.suggested,
    };
    const { current } = f;
    if (options.retire) {
      if (current === "unlisted") {
        return { ...base, proposed: "local", reason: "retire" };
      }
      return {
        ...base,
        proposed: current ?? "",
        reason: current ? "decided" : "undecided",
      };
    }
    if (current) {
      let flag = "";
      if (current === "public" && choice.suggested !== "public") {
        flag = "; demote?";
      } else if (current !== "public" && choice.suggested === "public") {
        flag = "; promote?";
      }
      return { ...base, proposed: current, reason: `decided${flag}` };
    }
    return { ...base, proposed: choice.suggested, reason: choice.reason };
  });
}

const PROPOSED_ORDER: Record<ProposedVisibility, number> = {
  public: 0,
  unlisted: 1,
  local: 2,
  "": 3,
};

/** Proposed value, then score descending; citations, translated, then slug break ties. */
export function compareProposals(a: Proposal, b: Proposal): number {
  return (
    PROPOSED_ORDER[a.proposed] - PROPOSED_ORDER[b.proposed] ||
    b.score - a.score ||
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
  "date",
  "citations",
  "citation_pct",
  "ai",
  "ai_pct",
  "score",
  "translated",
  "current",
  "suggested",
  "proposed",
  "reason",
  "ai_reason",
] as const;

const TSV_UNSAFE = /[\t\r\n]+/gu;
const cell = (text: string) => text.replace(TSV_UNSAFE, " ");
const fixed = (n: number | undefined) => n?.toFixed(2) ?? "";

export function toTsv(proposals: readonly Proposal[]): string {
  const rows = proposals.map((p) =>
    [
      p.slug,
      cell(p.title),
      p.tag,
      p.domain,
      p.date,
      String(p.citations),
      fixed(p.citationPct),
      fixed(p.ai),
      fixed(p.aiPct),
      fixed(p.score),
      p.translated ? "yes" : "no",
      p.current ?? "",
      p.suggested,
      p.proposed,
      cell(p.reason),
      cell(p.aiReason ?? ""),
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
