import { ReadingList } from "@/components/editorial/hubs/reading";
import { getJournalSources } from "@/lib/editorial/loader";
import { getJournalPaths } from "@/lib/editorial/paths";
import { journalMetadata } from "../metadata";

export const metadata = journalMetadata(
  "/reading-list",
  "Wiki Reading List",
  "Find sources cited in the wiki and follow guided paths through related notes."
);

export default async function ReadingListPage() {
  const [sources, paths] = await Promise.all([
    getJournalSources(),
    getJournalPaths(),
  ]);
  return <ReadingList paths={paths} sources={sources} />;
}
