import { Concepts } from "@/components/editorial/hubs/concepts";
import { getJournalConcepts } from "@/lib/editorial/loader";
import { journalMetadata } from "../metadata";

export const metadata = journalMetadata(
  "/concepts",
  "Concept Maps by Domain",
  "Browse wiki concepts by domain and trace the connections between notes."
);

export default async function ConceptsPage() {
  const groups = await getJournalConcepts();
  return (
    <Concepts
      domains={groups.map(({ domain, concepts }) => ({
        domain,
        count: concepts.length,
      }))}
    />
  );
}
