---
name: verify-blog
description: Drive the Howardism blog in Chrome and save proof of what a control does. Use when a change touches the reading UI in apps/blog, when a reported blog bug needs a re-check after its fix, or when someone asks for screenshots of a blog feature.
---

# Verify the blog

Run every command from the repository root. Each `drive` run serves `apps/blog/out` on a free port with a new browser profile, so parallel runs do not collide. Two builds in one worktree do.

## Launch

Install Google Chrome first. The build needs network access and no secrets.

```sh
bun install --frozen-lockfile
DEPLOY_TARGET=pages bun run build --force
```

The site is ready when the build exits 0 and `apps/blog/out/index.html` exists. Rebuild after every edit to the app. `drive` starts and stops its own server.

To look at the build by hand, run this in the background and stop that process when you finish:

```sh
PORT=4174 bun run --cwd apps/blog serve:export
```

## Doctor

```sh
cat apps/blog/out/.well-known/howardism-content.json
git rev-parse HEAD
git status --short
```

`applicationCommit` must equal `HEAD`. If it does not, or if you edited the app after the build, run Launch again. Without `--force`, a cached build can keep the commit of an older run.

## Drive

Open the [feature map](features/README.md), pick the feature, then run its journeys.

```sh
bun run --cwd apps/blog drive <journey> --evidence <absolute dir>
bun run --cwd apps/blog drive <journey> --evidence <absolute dir> --url <origin>
```

`--url` drives a site that is already running. Journeys that write saved state refuse an origin that is not local. Exit 0 means that the journey passed.

## Evidence

Use one absolute directory for each run, outside the repository, such as `/tmp/verify-blog/<branch>`. A journey writes:

- `<journey>.json`: the result, the failure, the observed values, uncaught page errors and the commit of the build.
- `<journey>-before.png` and `<journey>-after.png`, plus one screenshot for each step that the journey names.

A proof is complete when all of these are true:

- Every journey of the feature ran, and `passed` is `true`.
- `build.applicationCommit` is the commit under test. `archive` is the one exception, because the sample cannot satisfy it. Report the commit that it ran against.
- You opened every screenshot, and each one shows what the JSON claims.
- Your report names each entry point in the feature file that no journey drives.

A second run into the same directory overwrites the first, so give each re-run its own directory. A journey that passes on one run and fails on the next is not proof. Find the cause first.

## Re-verify a fix

1. Pick the journey that reaches the reported control. If none shows the symptom, add an assertion for it to `apps/blog/scripts/drive.ts`. Take each selector from the running page with Playwright's `ariaSnapshot()`, not from the JSX.
2. Build the commit before the fix in a second worktree:

   ```sh
   git worktree add --detach /tmp/verify-blog-base <commit before the fix>
   cd /tmp/verify-blog-base
   bun install --frozen-lockfile
   DEPLOY_TARGET=pages bun run build --force
   ```

3. Serve it in the background:

   ```sh
   PORT=4175 bun run --cwd /tmp/verify-blog-base/apps/blog serve:export
   ```

4. From your own worktree, run the journey with `--evidence <dir>/base --url http://127.0.0.1:4175`. It must exit 1, and `failure` must describe the reported symptom.
5. Build the fix, then run the same journey with `--evidence <dir>/fix`. It must exit 0.
6. Compare the two sets of screenshots, and give the user both paths.

## Cleanup

`drive` closes its browser and server, also after a failure. Stop each `serve:export` process that you started by its process ID. If you made the second worktree, remove it:

```sh
git worktree remove --force /tmp/verify-blog-base
```

This command lists the matching processes of every worktree. None of them may be yours. Leave the others running. It exits 1 with no output when there are none:

```sh
pgrep -fl 'scripts/(drive|serve-export|check-offline)\.ts'
```

Keep the evidence directory. Put its path in your report.

## Helpers

- `apps/blog/scripts/drive.ts` holds every journey. Change a journey and its feature file together.
- `bun run test:offline` proves offline reading. See [Shelf and offline](features/shelf-and-offline.md).
- `ui-snapshot.config.ts` configures the visual comparison of whole pages. Use that tool to prove how a page looks, and this skill to prove what a control does.
