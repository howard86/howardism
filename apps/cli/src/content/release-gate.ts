import { appendFileSync } from "node:fs";

const SHA_PATTERN = /^[0-9a-f]{40}$/u;
const PR_NUMBER_PATTERN = /^[1-9][0-9]*$/u;
const MAIN_REF = "refs/heads/main";
const CONTENT_LOCK = "apps/blog/content.lock.json";

interface PullRequest {
  base: { ref: string };
  head: { sha: string };
  state: string;
}

interface BuildRun {
  conclusion: string;
  display_title: string;
  event: string;
  head_branch: string;
  head_sha: string;
  html_url: string;
}

export function verifyMergeSnapshot(
  revisions: string,
  base: string,
  head: string
): string {
  const [merge, firstParent, secondParent] = revisions.trim().split("\n");
  if (
    !(merge && SHA_PATTERN.test(merge)) ||
    firstParent !== base ||
    secondParent !== head
  ) {
    throw new Error("The PR merge ref changed. Run the check again from main.");
  }
  return merge;
}

export function findFullBuild(
  runs: BuildRun[],
  base: string,
  merge: string
): BuildRun | undefined {
  return runs.find(
    (run) =>
      run.conclusion === "success" &&
      run.event === "workflow_dispatch" &&
      run.head_branch === "main" &&
      run.head_sha === base &&
      run.display_title === `Full Pages build ${merge}`
  );
}

function command(args: [string, ...string[]]): string {
  const result = Bun.spawnSync(args, { stderr: "inherit" });
  if (result.exitCode !== 0) {
    throw new Error(
      `${args[0]} ${args[1]} failed with exit code ${result.exitCode}`
    );
  }
  return result.stdout.toString().trim();
}

function api<T>(endpoint: string): T {
  return JSON.parse(command(["gh", "api", endpoint])) as T;
}

function lockChanged(base: string, merge: string): boolean {
  const result = Bun.spawnSync(
    [
      "git",
      "diff",
      "--quiet",
      "--no-ext-diff",
      "--no-textconv",
      base,
      merge,
      "--",
      CONTENT_LOCK,
    ],
    { stderr: "inherit" }
  );
  if (result.exitCode !== 0 && result.exitCode !== 1) {
    throw new Error("Git could not compare the content locks.");
  }
  return result.exitCode === 1;
}

function main(): void {
  const [, , mode] = process.argv;
  const {
    GITHUB_OUTPUT,
    GITHUB_REF,
    GITHUB_REPOSITORY,
    GITHUB_SHA,
    GITHUB_STEP_SUMMARY,
    PR_NUMBER,
    REQUESTED_MERGE_SHA,
  } = process.env;
  if (
    !(mode === "gate" || mode === "plan") ||
    GITHUB_REF !== MAIN_REF ||
    !(GITHUB_SHA && SHA_PATTERN.test(GITHUB_SHA)) ||
    !(PR_NUMBER && PR_NUMBER_PATTERN.test(PR_NUMBER)) ||
    !(GITHUB_OUTPUT && GITHUB_REPOSITORY && GITHUB_STEP_SUMMARY)
  ) {
    throw new Error("Run this workflow from main with a valid PR number.");
  }

  const repo = `repos/${GITHUB_REPOSITORY}`;
  const pr = api<PullRequest>(`${repo}/pulls/${PR_NUMBER}`);
  if (pr.state !== "open" || pr.base.ref !== "main") {
    throw new Error("The PR must be open and target main.");
  }
  command([
    "git",
    "fetch",
    "--quiet",
    "--depth=2",
    "origin",
    `refs/pull/${PR_NUMBER}/merge`,
  ]);
  const merge = verifyMergeSnapshot(
    command(["git", "rev-parse", "FETCH_HEAD", "FETCH_HEAD^1", "FETCH_HEAD^2"]),
    GITHUB_SHA,
    pr.head.sha
  );
  const currentMain = api<{ object: { sha: string } }>(
    `${repo}/git/ref/heads/main`
  );
  if (currentMain.object.sha !== GITHUB_SHA) {
    throw new Error(
      "Main advanced. Start a fresh content release check from main."
    );
  }
  appendFileSync(GITHUB_OUTPUT, `merge_sha=${merge}\n`);

  if (mode === "plan") {
    if (REQUESTED_MERGE_SHA !== merge) {
      throw new Error(
        "The requested merge SHA is stale. Start a fresh content release check."
      );
    }
    return;
  }

  let state = "success";
  let summary = `Merge commit ${merge} does not change the content lock.\n`;
  if (lockChanged(GITHUB_SHA, merge)) {
    const { workflow_runs: runs } = api<{ workflow_runs: BuildRun[] }>(
      `${repo}/actions/workflows/content-integration.yml/runs?event=workflow_dispatch&branch=main&head_sha=${GITHUB_SHA}&status=success&per_page=100`
    );
    const build = findFullBuild(runs, GITHUB_SHA, merge);
    if (build) {
      summary = `Full Pages build for merge commit ${merge}: ${build.html_url}\n`;
    } else {
      state = "failure";
      summary = [
        `No full Pages build for merge commit ${merge}.`,
        "",
        "Approve the build only after reviewing the candidate. After it passes, start a fresh release check.",
        "",
        "```sh",
        `gh workflow run content-integration.yml --ref main -f pull_request=${PR_NUMBER} -f merge_sha=${merge}`,
        `gh workflow run content-release.yml --ref main -f pull_request=${PR_NUMBER}`,
        "```",
        "",
      ].join("\n");
    }
  }
  appendFileSync(GITHUB_STEP_SUMMARY, summary);
  appendFileSync(GITHUB_OUTPUT, `state=${state}\n`);
}

if (import.meta.main) {
  main();
}
