import type { Metadata } from "next";
import type { ReactNode } from "react";
import { JournalShell } from "@/components/editorial/shell";

export const metadata = {
  robots: { index: false, follow: true },
} satisfies Metadata;

export default function JournalLayout({ children }: { children: ReactNode }) {
  return <JournalShell>{children}</JournalShell>;
}
