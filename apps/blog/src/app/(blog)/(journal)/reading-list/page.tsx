import { ReadingList } from "@/components/editorial/utilities/reading-list";

export const metadata = {
  title: "Reading List",
  robots: { index: false },
};

export default function ReadingListPage() {
  return <ReadingList />;
}
