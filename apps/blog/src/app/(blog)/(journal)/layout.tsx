import type { ReactNode } from "react";
import { JournalShell } from "@/components/editorial/shell";

export default function JournalLayout({ children }: { children: ReactNode }) {
  return <JournalShell>{children}</JournalShell>;
}
