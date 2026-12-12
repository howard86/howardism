import type { ReleaseEntry } from "@howardism/article-contract/manifests/release-history";

const MONTH_PATTERN = /^\d{4}-(?:0[1-9]|1[0-2])$/u;

export function buildMonthlyArchive(
  releases: readonly ReleaseEntry[],
  publicSlugs: ReadonlySet<string>
) {
  const months = new Map<
    string,
    { added: Set<string>; revised: Set<string> }
  >();
  for (const release of releases) {
    const month = release.date.slice(0, 7);
    if (!MONTH_PATTERN.test(month)) {
      continue;
    }
    const changes = months.get(month) ?? {
      added: new Set<string>(),
      revised: new Set<string>(),
    };
    for (const slug of release.new) {
      if (publicSlugs.has(slug)) {
        changes.added.add(slug);
      }
    }
    for (const slug of release.revised) {
      if (publicSlugs.has(slug)) {
        changes.revised.add(slug);
      }
    }
    if (changes.added.size || changes.revised.size) {
      months.set(month, changes);
    }
  }

  return [...months]
    .sort(([left], [right]) => right.localeCompare(left))
    .map(([month, { added, revised }]) => ({
      month,
      added: [...added],
      revised: [...revised].filter((slug) => !added.has(slug)),
    }));
}

const monthFormatter = new Intl.DateTimeFormat("en", {
  month: "long",
  timeZone: "UTC",
  year: "numeric",
});

export function formatArchiveMonth(month: string): string {
  return monthFormatter.format(new Date(`${month}-01T00:00:00Z`));
}
