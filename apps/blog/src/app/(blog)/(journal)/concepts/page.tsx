import { Concepts } from "@/components/editorial/hubs";

import { journalMetadata } from "../journal-metadata";

export const metadata = journalMetadata(
  "Concept Maps",
  "/concepts",
  "Explore how ideas connect across essays, from a signal’s reliability to the incentives created by a target."
);

export default function ConceptsPage() {
  return <Concepts />;
}
