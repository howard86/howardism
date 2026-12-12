import type { Metadata } from "next";
import { Concepts } from "@/components/editorial/hubs";

export const metadata: Metadata = {
  title: "Concept Maps",
  alternates: { canonical: "/concepts" },
};

export default function ConceptsPage() {
  return <Concepts />;
}
