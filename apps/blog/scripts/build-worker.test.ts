import { expect, test } from "bun:test";
import { buildWorker } from "./build-worker";

test("an empty key map emits a retirement worker and disables bundle publication", async () => {
  const { enabled, worker } = await buildWorker("{}");

  expect(enabled).toBe(false);
  expect(worker.size).toBeGreaterThan(0);
});
