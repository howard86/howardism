import { Essays } from "@/components/editorial/hubs";
import { getJournalEssays } from "@/lib/editorial/loader";
import { journalMetadata } from "../metadata";

export const metadata = journalMetadata(
  "/essays",
  "Wiki Essays",
  "Browse featured essays and longer explorations of ideas from the wiki."
);

export default async function EssaysPage() {
  const { featured, remaining } = await getJournalEssays();
  return <Essays featured={featured} remaining={remaining} />;
}
