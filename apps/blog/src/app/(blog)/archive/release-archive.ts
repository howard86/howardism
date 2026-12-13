import type { ReleaseEntry } from "@howardism/article-contract/manifests/release-history";

export function buildReleaseArchive(
  releases: readonly ReleaseEntry[],
  publicSlugs: ReadonlySet<string>
) {
  return [...releases].reverse().map((release) => {
    const added = [...new Set(release.new)].filter((slug) =>
      publicSlugs.has(slug)
    );
    const addedSlugs = new Set(added);
    const revised = [...new Set(release.revised)].filter(
      (slug) => publicSlugs.has(slug) && !addedSlugs.has(slug)
    );
    return { added, date: release.date, no: release.no, revised };
  });
}

export type ArchiveRelease = ReturnType<typeof buildReleaseArchive>[number];
