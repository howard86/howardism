import type { Metadata } from "next";
import type { ReactNode } from "react";
import { JournalShell } from "@/components/editorial/shell";
import { FragmentHistory } from "@/components/fragment-history";

export const metadata = {
  robots: { index: false, follow: true },
} satisfies Metadata;

export default function JournalLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <FragmentHistory />
      <JournalShell>{children}</JournalShell>
    </>
  );
}
