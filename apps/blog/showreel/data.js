// Facts copied from the repo, so the film says nothing the site does not.
// Order and slugs: WIKI_DOMAINS in packages/article-contract/src/index.ts.
// Labels and blurbs: apps/blog/src/app/(blog)/articles/domain-meta.ts.
// Colours: the --domain-* tokens in packages/ui/src/styles/globals.css
// ([lightness, chroma, hue] in OKLCH; light theme first, dark theme second).

export const DOMAINS = [
  ["agent-systems", "Agent Systems", [0.52, 0.11, 150], [0.76, 0.1, 152]],
  ["agent-security", "Agent Security", [0.51, 0.13, 356], [0.74, 0.12, 358]],
  [
    "ai-coding-practice",
    "AI Coding Practice",
    [0.53, 0.11, 123],
    [0.76, 0.1, 125],
  ],
  [
    "evals-and-benchmarks",
    "Evals & Benchmarks",
    [0.52, 0.09, 172],
    [0.75, 0.09, 174],
  ],
  [
    "model-capability-and-training",
    "Model Capability & Training",
    [0.52, 0.1, 70],
    [0.78, 0.1, 75],
  ],
  [
    "alignment-and-safety",
    "Alignment & Safety",
    [0.5, 0.12, 333],
    [0.73, 0.11, 335],
  ],
  ["interpretability", "Interpretability", [0.53, 0.1, 97], [0.76, 0.1, 99]],
  [
    "interaction-multimodal",
    "Interaction & Multimodal",
    [0.56, 0.15, 35],
    [0.74, 0.13, 40],
  ],
  ["formal-math", "Formal Math", [0.53, 0.1, 250], [0.74, 0.1, 250]],
  ["startup-founder", "Startup & Founder", [0.55, 0.13, 55], [0.77, 0.12, 58]],
  ["product-org", "Product & Org", [0.49, 0.11, 310], [0.73, 0.11, 310]],
  [
    "ai-economics-and-labor",
    "AI Economics & Labor",
    [0.52, 0.13, 20],
    [0.74, 0.12, 22],
  ],
  [
    "superintelligence-trajectory",
    "Superintelligence Trajectory",
    [0.53, 0.1, 222],
    [0.74, 0.1, 224],
  ],
  ["entities", "Entities", [0.5, 0.11, 290], [0.72, 0.11, 290]],
  ["syntheses", "Syntheses", [0.52, 0.09, 195], [0.75, 0.09, 195]],
].map(([slug, label, light, dark]) => ({ slug, label, light, dark }));

/** The volume the film opens, and its blurb as domain-meta.ts gives it. */
export const OPENED = {
  slug: "interpretability",
  // The blurb, broken where the page breaks it.
  lines: [
    "Reading model",
    "internals: activations",
    "and the global",
    "workspace.",
  ],
};

// The site's light and dark themes, from the same stylesheet.
export const THEME = {
  light: {
    paper: "oklch(0.965 0.012 82)",
    paper2: "oklch(0.945 0.016 80)",
    card: "oklch(0.985 0.008 85)",
    ink: "oklch(0.24 0.02 45)",
    subtle: "oklch(0.53 0.015 55)",
    muted: "oklch(0.42 0.02 50)",
    border: "oklch(0.85 0.018 70)",
    brand: "oklch(0.55 0.155 35)",
    brandSoft: "oklch(0.9 0.04 35)",
  },
  dark: {
    paper: "oklch(0.18 0.015 260)",
    paper2: "oklch(0.22 0.02 260)",
    card: "oklch(0.24 0.018 260)",
    ink: "oklch(0.94 0.01 80)",
    subtle: "oklch(0.62 0.015 70)",
    muted: "oklch(0.78 0.015 75)",
    border: "oklch(0.35 0.02 260)",
    brand: "oklch(0.74 0.13 40)",
    brandSoft: "oklch(0.32 0.05 40)",
  },
};

export const oklch = ([l, c, h], dl = 0) =>
  `oklch(${Math.max(0, Math.min(1, l + dl)).toFixed(3)} ${c} ${h})`;
