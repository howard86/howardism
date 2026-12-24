import { expect, test } from "bun:test";
import { findFullBuild, verifyMergeSnapshot } from "../content/release-gate";

const base = "a".repeat(40);
const head = "b".repeat(40);
const merge = "c".repeat(40);
const otherBase = "d".repeat(40);
const otherHead = "e".repeat(40);
const build = {
  conclusion: "success",
  display_title: `Full Pages build ${merge}`,
  event: "workflow_dispatch",
  head_branch: "main",
  head_sha: base,
  html_url: "https://example.com/actions/runs/1",
};

test("binds the release check to the merge of the current base and head", () => {
  expect(verifyMergeSnapshot(`${merge}\n${base}\n${head}\n`, base, head)).toBe(
    merge
  );
  expect(() =>
    verifyMergeSnapshot(`${merge}\n${otherBase}\n${head}`, base, head)
  ).toThrow("merge ref changed");
  expect(() =>
    verifyMergeSnapshot(`${merge}\n${base}\n${otherHead}`, base, head)
  ).toThrow("merge ref changed");
});

test("accepts a successful dispatch from main for the exact merge", () => {
  expect(findFullBuild([build], base, merge)).toBe(build);
});

test("ignores runs with the wrong provenance, conclusion, or merge", () => {
  expect(
    findFullBuild(
      [
        { ...build, conclusion: "skipped" },
        { ...build, conclusion: "failure" },
        { ...build, event: "pull_request" },
        { ...build, head_branch: "release-candidate" },
        { ...build, head_sha: otherBase },
        { ...build, display_title: `Full Pages build ${otherHead}` },
      ],
      base,
      merge
    )
  ).toBeUndefined();
});
