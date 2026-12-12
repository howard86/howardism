import type { Metadata } from "next";
import { Paths } from "@/components/editorial/hubs";

export const metadata: Metadata = {
  title: "Reading Paths",
  alternates: { canonical: "/paths" },
};

export default function PathsPage() {
  return <Paths />;
}
