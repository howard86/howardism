import type { Metadata } from "next";
import { Questions } from "@/components/editorial/hubs";

export const metadata: Metadata = {
  title: "Open Questions",
  alternates: { canonical: "/open-questions" },
};

export default function QuestionsPage() {
  return <Questions />;
}
