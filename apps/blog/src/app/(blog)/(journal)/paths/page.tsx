import { Paths } from "@/components/editorial/hubs";
import { getJournalPaths } from "@/lib/editorial/paths";
import { journalMetadata } from "../metadata";

export const metadata = journalMetadata(
  "/paths",
  "Guided Reading Paths",
  "Follow curated sequences through wiki notes in English and Traditional Chinese."
);

export default async function PathsPage() {
  return <Paths paths={await getJournalPaths()} />;
}
