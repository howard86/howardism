import type { Metadata } from "next";
import { Essays } from "@/components/editorial/hubs";

export const metadata: Metadata = {
  title: "Essays",
  alternates: { canonical: "/essays" },
};

export default function EssaysPage() {
  return <Essays />;
}
