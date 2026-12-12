import { Questions } from "@/components/editorial/hubs";

import { journalMetadata } from "../journal-metadata";

export const metadata = journalMetadata(
  "Open Questions",
  "/open-questions",
  "Filter research questions by domain or status and return to the paragraphs that prompted them."
);

export default function QuestionsPage() {
  return <Questions />;
}
