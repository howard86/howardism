import type { Metadata } from "next";

import { InternalLink } from "@/components/internal-link";
import { env } from "@/config/env";

import { PlatePage } from "../_shell/plate-page";
import { baseOpenGraph, baseTwitter, feedAlternates } from "../shared-metadata";
import { getMonthlyArchive } from "./archive-data";
import { ArchiveDownload } from "./archives-links";
import { formatArchiveMonth } from "./monthly-archive";

const ARCHIVE_URL = `${env.NEXT_PUBLIC_DOMAIN_NAME}/archive`;
const DESCRIPTION = "Browse the articles published or revised each month.";

export const archiveIndexMetadata: Metadata = {
  title: "Monthly archive",
  description: DESCRIPTION,
  alternates: { canonical: ARCHIVE_URL, types: feedAlternates },
  openGraph: { ...baseOpenGraph, url: ARCHIVE_URL },
  twitter: baseTwitter,
};

export async function ArchiveIndex() {
  const { months } = await getMonthlyArchive();

  return (
    <PlatePage
      eyebrowEnd="Plate IV · Archive"
      headerChildren={
        <>
          <p className="font-body text-muted-foreground mt-6 text-base">
            {DESCRIPTION}
          </p>
          <div className="mt-4">
            <ArchiveDownload />
          </div>
        </>
      }
      plate="shelf"
      title="Monthly archive"
      width="index"
    >
      {months.length === 0 ? (
        <p className="text-muted-foreground mt-9">
          No monthly releases are available yet.
        </p>
      ) : (
        <ul className="border-border mt-9 border-b">
          {months.map(({ month, added, revised }) => (
            <li
              className="border-border flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2 border-t py-4"
              key={month}
            >
              <InternalLink
                className="font-display text-foreground hover:text-brand text-xl transition-colors"
                href={`/archive/${month}`}
              >
                <time dateTime={month}>{formatArchiveMonth(month)}</time>
              </InternalLink>
              <span className="text-foreground-subtle font-mono text-xs">
                {added.length} new · {revised.length} revised
              </span>
            </li>
          ))}
        </ul>
      )}
    </PlatePage>
  );
}
