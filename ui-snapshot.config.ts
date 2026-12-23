// Settings for the ui-snapshot tool (~/.claude/skills/ui-snapshot).
// Used so far for `live` against the public production site; the local `server`
// block has not been through `prove`.
import { join } from "node:path";

const blog = join(import.meta.dir, "apps/blog");

// One published URL per [param] page.
const params = {
  "/[locale]/articles": "/zh-TW/articles/",
  "/[locale]/articles/[slug]": "/zh-TW/articles/attack-policy-selection/",
  "/articles/[slug]": "/articles/attack-policy-selection/",
  "/articles/domain/[domain]": "/articles/domain/agent-systems/",
  "/articles/tag/[tag]": "/articles/tag/concept/",
  "/articles/tagged/[tag]": "/articles/tagged/ai-control/",
  "/concepts/domain/[domain]": "/concepts/domain/agent-systems/",
};

export default {
  // Serves an existing DEPLOY_TARGET=pages export from apps/blog/out.
  server: {
    command: ["bun", "scripts/serve-export.ts"],
    cwd: blog,
    env: { PORT: "{port}" },
  },
  routes: { dir: join(blog, "src/app"), params },
  uiPaths: ["apps/blog", "packages", "bun.lock"],

  // Reader preferences are JSON under `howardism:tweaks` and default to light,
  // so the tool cannot switch the theme: always pass `--theme light`.
  live: {
    origin: "https://www.howard86.com",
    // Public static site: there is no session, so no `login` is needed.
    signedIn: "true",
    params: () => Promise.resolve(params),
    quiet: ["google-analytics.com", "analytics.google.com"],
  },
};
