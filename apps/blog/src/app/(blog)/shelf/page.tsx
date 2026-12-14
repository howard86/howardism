import type { Metadata } from "next";

import { InternalLink } from "@/components/internal-link";
import { isPagesExport } from "@/config/deploy-target";
import { env } from "@/config/env";
import { offlineKeys } from "@/lib/offline-keys";

import { PlatePage } from "../_shell/plate-page";
import { baseOpenGraph, baseTwitter, feedAlternates } from "../shared-metadata";
import { ClearReadingData } from "./clear-reading-data";
import { ContinueReading } from "./continue-reading";
import { ShelfOffline } from "./shelf-offline";
import { ShelfStats } from "./shelf-stats";
import { ShelfTabs } from "./shelf-tabs";

const SHELF_URL = `${env.NEXT_PUBLIC_DOMAIN_NAME}/shelf`;

export const dynamic = "error";

export const metadata: Metadata = {
  title: "Shelf",
  description:
    "Your reading history: the articles you've read, newest first, kept locally in your browser.",
  alternates: { canonical: SHELF_URL, types: feedAlternates },
  openGraph: { ...baseOpenGraph, url: SHELF_URL },
  twitter: baseTwitter,
  // Personal, browser-local view — empty for everyone server-side, so keep it
  // out of the search index.
  robots: { index: false, follow: true },
};

export default function ShelfPage() {
  const signed = Object.keys(offlineKeys).length > 0;
  return (
    <PlatePage
      headerChildren={
        <>
          <p className="font-body text-muted-foreground mt-6 max-w-[680px] text-[clamp(16px,2.2vw,18px)] leading-[1.55]">
            Articles you&apos;ve meaningfully read, newest first. This list
            lives only in your browser — nothing is sent anywhere.
          </p>
          <ShelfStats />
          <ClearReadingData />
          <div className="text-foreground mt-4 flex flex-wrap gap-x-6 text-sm font-medium underline-offset-4">
            {signed && (
              <a
                className="hover:text-foreground py-3 underline"
                href="#offline-reading"
              >
                Import or export offline articles
              </a>
            )}
            <InternalLink className="py-3 underline" href="/archive">
              Release archive →
            </InternalLink>
          </div>
        </>
      }
      plate="shelf"
      title="Your shelf,"
      titleAccent="read & remembered."
      width="index"
    >
      <ContinueReading />
      <ShelfTabs />
      {signed && <ShelfOffline trailingSlash={isPagesExport} />}
    </PlatePage>
  );
}
