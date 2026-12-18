import { WIKI_DOMAINS } from "@howardism/article-contract";

import type { ArticleDomain } from "./service";

export interface DomainMeta {
  /** Short marketing-y line under the domain headline / on the route page. */
  blurb: string;
  /** CSS color token reference for dots, numerals, and rules. */
  color: string;
  /** Display label. */
  label: string;
  /** Meta-description for `/articles/domain/[domain]` SEO. */
  metaDescription: string;
}

/**
 * Display metadata for the fifteen curated knowledge domains. Order drives the
 * home plate stack. Colors reference the `--domain-*` tokens in `@howardism/ui`.
 * The domains themselves are sourced from the vault's MOC pages by the importer.
 */
export const DOMAIN_META: Record<ArticleDomain, DomainMeta> = {
  "agent-systems": {
    label: "Agent Systems",
    blurb:
      "Agent harnesses, loop engineering, and scaffolding for LLM systems.",
    color: "var(--domain-agent-systems)",
    metaDescription:
      "Wiki notes on LLM agent harnesses, control loops, and scaffolding patterns.",
  },
  "agent-security": {
    label: "Agent Security",
    blurb: "Prompt injection, agent identity, and securing autonomous agents.",
    color: "var(--domain-agent-security)",
    metaDescription:
      "Wiki notes on prompt injection, agent identity, zero trust, and defenses for autonomous agents.",
  },
  "ai-coding-practice": {
    label: "AI Coding Practice",
    blurb:
      "Workflow, review discipline, and verification practice for AI-native teams.",
    color: "var(--domain-ai-coding-practice)",
    metaDescription:
      "Wiki notes on coding workflows, code review, and verification for engineering teams using AI.",
  },
  "evals-and-benchmarks": {
    label: "Evals & Benchmarks",
    blurb:
      "Benchmark design, contamination, LLM judges, and measuring capability.",
    color: "var(--domain-evals-and-benchmarks)",
    metaDescription:
      "Wiki notes on benchmark design, contamination, LLM judges, and measuring model capability.",
  },
  "model-capability-and-training": {
    label: "Model Capability & Training",
    blurb:
      "Training, scaling laws, test-time compute, and frontier capability.",
    color: "var(--domain-model-capability-and-training)",
    metaDescription:
      "Wiki notes on training methods, scaling laws, test-time compute, and frontier model capability.",
  },
  "alignment-and-safety": {
    label: "Alignment & Safety",
    blurb: "Alignment training, misalignment evals, and reward hacking.",
    color: "var(--domain-alignment-and-safety)",
    metaDescription:
      "Wiki notes on alignment training, misalignment evaluations, reward hacking, and model welfare.",
  },
  interpretability: {
    label: "Interpretability",
    blurb: "Reading model internals: activations and the global workspace.",
    color: "var(--domain-interpretability)",
    metaDescription:
      "Wiki notes on interpreting model internals, monitoring activations, and global workspace theory in LLMs.",
  },
  "interaction-multimodal": {
    label: "Interaction & Multimodal",
    blurb: "Real-time, multimodal, full-duplex, and human-AI collaboration.",
    color: "var(--domain-interaction-multimodal)",
    metaDescription:
      "Wiki notes on real-time multimodal models, full-duplex interfaces, and human-AI collaboration.",
  },
  "formal-math": {
    label: "Formal Math",
    blurb: "Proof search, Lean, and verifier-driven mathematics.",
    color: "var(--domain-formal-math)",
    metaDescription:
      "Wiki notes on LLM proof search, Lean verification, and verifier-driven mathematics.",
  },
  "startup-founder": {
    label: "Startup & Founder",
    blurb: "Building AI-native companies: speed, moats, and lifecycle.",
    color: "var(--domain-startup-founder)",
    metaDescription:
      "Wiki notes on building AI-native companies, from operating speed to competitive moats and the startup lifecycle.",
  },
  "product-org": {
    label: "Product & Org",
    blurb: "Product cadence, org design, and the AI-native team.",
    color: "var(--domain-product-org)",
    metaDescription:
      "Wiki notes on product cadence, organizational design, and how AI-native teams work.",
  },
  "ai-economics-and-labor": {
    label: "AI Economics & Labor",
    blurb: "Work, wages, org design, and the economics of AI-driven labor.",
    color: "var(--domain-ai-economics-and-labor)",
    metaDescription:
      "Wiki notes on how AI shapes work, wages, organizations, and labor markets.",
  },
  "superintelligence-trajectory": {
    label: "Superintelligence Trajectory",
    blurb: "Recursive self-improvement, scaling limits, and the path to ASI.",
    color: "var(--domain-superintelligence-trajectory)",
    metaDescription:
      "Wiki notes on recursive self-improvement, scaling limits, and possible paths from AGI to superintelligence.",
  },
  entities: {
    label: "Entities",
    blurb: "Profiles of the people, labs, products, and projects.",
    color: "var(--domain-entities)",
    metaDescription:
      "Wiki profiles of the people, labs, products, and projects behind developments in AI.",
  },
  syntheses: {
    label: "Syntheses",
    blurb: "Cross-cutting essays that weave the domains together.",
    color: "var(--domain-syntheses)",
    metaDescription:
      "Long-form essays that connect ideas across multiple Howardism wiki domains.",
  },
};

/**
 * Domain display order — the browsable subset, re-exported for plate
 * consumers. Excludes `syntheses`: the vault restructure (2026-08-18) filed
 * every derived essay under a real domain, leaving `syntheses` with only the
 * two generated index pages, too thin a page to browse to (see the
 * `/articles/domain/syntheses` redirect in `next.config.ts`). `syntheses`
 * remains a valid `WikiDomain` — those two pages still carry it — so code
 * that must recognise every domain (not just the browsable ones) should use
 * `WIKI_DOMAINS` instead.
 */
export const DOMAIN_ORDER: readonly ArticleDomain[] = WIKI_DOMAINS.filter(
  (domain) => domain !== "syntheses"
);

const DOMAIN_ORDER_SET: ReadonlySet<string> = new Set(DOMAIN_ORDER);

/**
 * Resolve a (possibly user-supplied) URL segment to a canonical domain.
 * Returns `null` for unknown slugs so callers can `notFound()`.
 */
export function resolveDomain(rawSlug: string): ArticleDomain | null {
  const slug = rawSlug.toLowerCase();
  return DOMAIN_ORDER_SET.has(slug) ? (slug as ArticleDomain) : null;
}
