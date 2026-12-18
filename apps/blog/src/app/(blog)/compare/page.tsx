import { Suspense } from "react";

import { buildPageMetadata } from "../shared-metadata";
import { CompareLoader } from "./compare-loader";

export const metadata = buildPageMetadata({
  path: "/compare",
  title: "Compare Wiki Articles",
  description: "Read up to three wiki articles side by side.",
  noindex: true,
  follow: true,
});

/**
 * Static shell: `?ids=` is resolved on the client (`CompareLoader`), so the
 * page prerenders under `output: "export"`. Only the compare body sits inside
 * Suspense — wrapping a layout-level `useSearchParams` consumer would empty
 * the static chrome from the prerendered HTML.
 */
export default function ComparePage() {
  return (
    <Suspense fallback={null}>
      <CompareLoader />
    </Suspense>
  );
}
