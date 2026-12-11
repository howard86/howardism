import type { ReactNode } from "react";

import { BlogShell } from "../(layout)/blog-shell";

export default function CompareLayout({ children }: { children: ReactNode }) {
  return <BlogShell>{children}</BlogShell>;
}
