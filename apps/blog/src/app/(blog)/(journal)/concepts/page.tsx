import { Concepts } from "@/components/editorial/hubs/concepts";
import { getJournalConcepts } from "@/lib/editorial/loader";
import { journalMetadata } from "../metadata";

export const metadata = journalMetadata(
  "/concepts",
  "Concept Maps",
  "Explore the Howardism wiki’s concepts by domain and follow links between notes."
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
