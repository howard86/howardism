import type { Metadata } from "next";
import { ReadingList } from "@/components/editorial/utilities/reading-list";
import { sources } from "@/lib/editorial/sources";

export const metadata: Metadata = {
  title: "Reading List",
  alternates: { canonical: "/reading-list" },
};

export default function ReadingListPage() {
  return (
    <ReadingList
      sources={sources.map(({ authors, id, relevance, title, url, year }) => ({
        authors,
        id,
        relevance,
        title,
        url,
        year,
      }))}
    />
  );
}
