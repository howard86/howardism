import { expect, test } from "bun:test";
import { sha256 } from "./release";
import { verifyLiveArchive } from "./verify-deployment";

const URL_ROOT = new URL("https://example.invalid/");
const ARCHIVE = "Archive HTML";
const EDITION = "Edition JSON";

function live(archive: string, edition?: string) {
  return (url: URL) => {
    if (url.pathname === "/archive/") {
      return Promise.resolve(new Response(archive));
    }
    return Promise.resolve(
      edition === undefined
        ? new Response(null, { status: 404 })
        : new Response(edition)
    );
  };
}

test("checks the live archive and verifies that a history-free deployment has no edition", async () => {
  const digest = sha256(ARCHIVE);
  await verifyLiveArchive(URL_ROOT, digest, undefined, live(ARCHIVE));
  await expect(
    verifyLiveArchive(URL_ROOT, digest, undefined, live(ARCHIVE, EDITION))
  ).rejects.toThrow("Expected no live edition");
  await expect(
    verifyLiveArchive(URL_ROOT, digest, undefined, live("stale archive"))
  ).rejects.toThrow("Live /archive/ does not match");
  await verifyLiveArchive(
    URL_ROOT,
    digest,
    sha256(EDITION),
    live(ARCHIVE, EDITION)
  );
  await expect(
    verifyLiveArchive(URL_ROOT, digest, sha256(EDITION), live(ARCHIVE))
  ).rejects.toThrow("Live /edition.json does not match");
});
