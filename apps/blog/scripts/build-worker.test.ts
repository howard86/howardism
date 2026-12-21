import { expect, test } from "bun:test";
import { buildWorker } from "./build-worker";

test("an empty key map emits a retirement worker and disables bundle publication", async () => {
  const { enabled, worker } = await buildWorker("{}");
  const text = await worker.text();

  expect(enabled).toBe(false);
  // No offline shell is embedded, and the worker unregisters itself on activate.
  expect(text).not.toContain("/site.webmanifest");
  expect(text).toContain("unregister");
});
