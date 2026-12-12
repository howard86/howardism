import type { Metadata } from "next";

import { env } from "@/config/env";

import { PlatePage } from "../_shell/plate-page";
import { baseOpenGraph, baseTwitter, feedAlternates } from "../shared-metadata";
import { ClearReadingData } from "./clear-reading-data";
import { ContinueReading } from "./continue-reading";
import { ShelfStats } from "./shelf-stats";
import { ShelfTabs } from "./shelf-tabs";

const SHELF_URL = `${env.NEXT_PUBLIC_DOMAIN_NAME}/shelf`;

export const dynamic = "error";

export const metadata: Metadata = {
  title: "Shelf",
  description:
    "Your reading history and saved articles and essays, kept locally in your browser.",
  alternates: { canonical: SHELF_URL, types: feedAlternates },
  openGraph: { ...baseOpenGraph, url: SHELF_URL },
  twitter: baseTwitter,
  // Personal, browser-local view — empty for everyone server-side, so keep it
  // out of the search index.
  robots: { index: false, follow: true },
};

export default function ShelfPage() {
  return (
    <PlatePage
      headerChildren={
        <>
          <p className="font-body text-muted-foreground mt-6 max-w-[680px] text-[clamp(16px,2.2vw,18px)] leading-[1.55]">
            Articles and essays you&apos;ve read or saved, newest first. Your
            reading data stays in this browser.
          </p>
          <ShelfStats />
          <ClearReadingData />
        </>
      }
      plate="shelf"
      title="Your shelf,"
      titleAccent="read & remembered."
      width="index"
    >
      <ContinueReading />
      <ShelfTabs />
    </PlatePage>
  );
}
