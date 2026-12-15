import { existsSync } from "node:fs";
import { join } from "node:path";

// src/data is generated and gitignored. Without it (a fresh worktree) every
// suite that reaches the article service dies on a missing JSON import. This
// preload runs before test-preload.ts, whose imports already need the data.
if (!existsSync(join(import.meta.dir, "src/data/article-graph.json"))) {
  throw new Error(
    "Generated blog content is missing (src/data). Run tests through the content runner: `bun ../cli/src/content/run.ts bun test [files]` from apps/blog, or `bun run test` at the repo root."
  );
}
