import releaseHistory from "../data/release-history.json";

export interface RedirectRule {
  destination: string;
  permanent: boolean;
  source: string;
}

const ARCHIVE_MONTH = /^\d{4}-(?:0[1-9]|1[0-2])$/u;

export function monthlyArchiveRedirects(
  releases: readonly { date: string }[]
): RedirectRule[] {
  const months = new Set(releases.map(({ date }) => date.slice(0, 7)));
  return [...months]
    .filter((month) => ARCHIVE_MONTH.test(month))
    .map((month) => ({
      source: `/archive/${month}`,
      destination: "/archive",
      permanent: true,
    }));
}

const retiredEssays = [
  "when-a-signal-earns-trust",
  "what-a-dashboard-cannot-govern",
];
const retiredConcepts = [
  "bounded-rationality",
  "signal-validity",
  "calibration",
  "decision-threshold",
  "counterfactual-evidence",
  "legibility",
  "local-knowledge",
  "proxy-distortion",
  "polycentric-governance",
  "accountable-override",
];

function retiredDetails(hub: string, slugs: string[]): RedirectRule[] {
  return slugs.map((slug) => ({
    source: `${hub}/${slug}`,
    destination: hub,
    permanent: true,
  }));
}

export const redirects: RedirectRule[] = [
  ...monthlyArchiveRedirects(releaseHistory.releases),
  { source: "/open-questions", destination: "/questions", permanent: true },
  ...retiredDetails("/essays", retiredEssays),
  ...retiredDetails("/concepts", retiredConcepts),
  { source: "/essays/:slug", destination: "/articles/:slug", permanent: true },
  {
    source: "/concepts/:slug",
    destination: "/articles/:slug",
    permanent: true,
  },
  // Lowercase locale links currently 404; preserve their paths at the canonical casing.
  {
    source: "/zh-tw/:path*",
    destination: "/zh-TW/:path*",
    permanent: true,
  },
  { source: "/photos", destination: "/", permanent: true },
  { source: "/about", destination: "/", permanent: true },
  { source: "/thank-you", destination: "/", permanent: true },
  // The synthesized `/articles/wiki` landing page was retired once
  // `/articles` itself became the dense tag-grouped index. Keep the URL
  // alive as a permanent (308) redirect so any external links and the
  // pre-rename graph references still land on the canonical index.
  { source: "/articles/wiki", destination: "/articles", permanent: true },
  {
    source: "/articles/wiki-changelog",
    destination: "/articles",
    permanent: true,
  },
  {
    source: "/articles/tag/changelog",
    destination: "/articles",
    permanent: true,
  },
  // The five derived `topic` buckets were replaced by the wiki's nine
  // curated `domain` MOCs. The taxonomies don't map 1:1, so old topic URLs
  // land on the articles index rather than guessing a domain.
  {
    source: "/articles/topic/:slug",
    destination: "/articles",
    permanent: true,
  },
  // Each domain's `moc-<domain>` Map of Content is now rendered inline on the
  // domain page rather than as a standalone article. Its old article URL folds
  // into the canonical domain page so wiki backlinks to the MOC keep resolving.
  {
    source: "/articles/moc-:domain",
    destination: "/articles/domain/:domain",
    permanent: true,
  },
  // `syntheses` stopped being a browsable domain once the vault restructure
  // filed every derived essay under a real domain (2026-08-18) — it now
  // holds only the two generated index pages, too thin to be its own page.
  {
    source: "/articles/domain/syntheses",
    destination: "/articles",
    permanent: true,
  },
  {
    source: "/zh-TW/articles/wiki-changelog",
    destination: "/zh-TW/articles",
    permanent: true,
  },
];
