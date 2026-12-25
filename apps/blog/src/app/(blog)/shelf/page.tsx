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
      header="collection"
      headerChildren={
        <>
          <p className="text-muted-foreground mt-3 text-base leading-normal sm:text-lg">
            Your reading history and saved articles live in this browser.
          </p>
          <ShelfStats />
          <div className="text-foreground mt-1 flex flex-wrap gap-x-6 text-base font-medium underline-offset-4">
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
      title="Your shelf"
      width="index"
    >
      <ContinueReading />
      <ShelfTabs />
      {signed && <ShelfOffline trailingSlash={isPagesExport} />}
      <ClearReadingData />
    </PlatePage>
  );
}
