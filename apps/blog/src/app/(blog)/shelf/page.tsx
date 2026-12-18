import { InternalLink } from "@/components/internal-link";
import { isPagesExport } from "@/config/deploy-target";
import { offlineKeys } from "@/lib/offline-keys";

import { PlatePage } from "../_shell/plate-page";
import { buildPageMetadata } from "../shared-metadata";
import { ClearReadingData } from "./clear-reading-data";
import { ContinueReading } from "./continue-reading";
import { ShelfOffline } from "./shelf-offline";
import { ShelfStats } from "./shelf-stats";
import { ShelfTabs } from "./shelf-tabs";

export const dynamic = "error";

export const metadata = buildPageMetadata({
  path: "/shelf",
  title: "Reading Shelf",
  description:
    "Resume wiki articles and find your reading history and saved articles in this browser.",
  noindex: true,
  follow: true,
});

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
