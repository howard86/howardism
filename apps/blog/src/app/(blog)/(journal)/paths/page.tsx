import { Paths } from "@/components/editorial/hubs";
import { getJournalPaths } from "@/lib/editorial/paths";
import { journalMetadata } from "../metadata";

export const metadata = journalMetadata(
  "/paths",
  "Reading Paths",
  "Curated reading sequences through sections of the Howardism wiki, with notes in English and Traditional Chinese."
);

export default async function PathsPage() {
  return <Paths paths={await getJournalPaths()} />;
}
