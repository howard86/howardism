import { ReadingList } from "@/components/editorial/hubs/reading";
import { getJournalSources } from "@/lib/editorial/loader";
import { journalMetadata } from "../metadata";

export const metadata = journalMetadata(
  "/reading-list",
  "Reading List",
  "Browse sources cited in the Howardism wiki and open your Shelf for saved articles and reading history."
);

export default async function ReadingListPage() {
  return <ReadingList sources={await getJournalSources()} />;
}
