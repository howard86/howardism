import { Paths } from "@/components/editorial/hubs";

import { journalMetadata } from "../journal-metadata";

export const metadata = journalMetadata(
  "Reading Paths",
  "/paths",
  "Follow a sequence of essays and see how each argument builds on the previous one."
);

export default function PathsPage() {
  return <Paths />;
}
