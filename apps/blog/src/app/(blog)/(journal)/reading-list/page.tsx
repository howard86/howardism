import type { Metadata } from "next";
import { ReadingList } from "@/components/editorial/hubs/reading";

export const metadata: Metadata = {
  title: "Reading List",
  alternates: { canonical: "/reading-list" },
};

export default function ReadingListPage() {
  return <ReadingList />;
}
