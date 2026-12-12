import { Essays } from "@/components/editorial/hubs";
import { getJournalEssays } from "@/lib/editorial/loader";
import { journalMetadata } from "../metadata";

export const metadata = journalMetadata(
  "/essays",
  "Essays",
  "Featured essays and the complete essay collection from the Howardism wiki."
);

export default async function EssaysPage() {
  const { featured, remaining } = await getJournalEssays();
  return <Essays featured={featured} remaining={remaining} />;
}
