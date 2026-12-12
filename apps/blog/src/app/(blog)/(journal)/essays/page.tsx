import { Essays } from "@/components/editorial/hubs";

import { journalMetadata } from "../journal-metadata";

export const metadata = journalMetadata(
  "Essays & Notes",
  "/essays",
  "Read bilingual essays on decisions, measurement and governance, with links to the notes behind them."
);

export default function EssaysPage() {
  return <Essays />;
}
