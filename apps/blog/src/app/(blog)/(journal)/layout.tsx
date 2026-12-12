import type { ReactNode } from "react";

import { JournalShell } from "@/components/editorial/shell";
import { Search } from "@/components/editorial/utilities/search";

export default function JournalLayout({ children }: { children: ReactNode }) {
  return <JournalShell search={<Search />}>{children}</JournalShell>;
}
