import { parseArgs } from "node:util";
import {
  ContentBuildMarkerSchema,
  ContentLockSchema,
} from "@howardism/article-contract/manifests/content-release";
import { file } from "bun";
import { BLOG_ROOT } from "./paths";
import { sha256 } from "./release";

export async function verifyLiveArchive(
  url: URL,
  archive: string,
  edition: string | undefined,
  request: (url: URL, init: RequestInit) => Promise<Response> = fetch
): Promise<void> {
  const targets = [
    ["/edition.json", edition],
    ["/archive/", archive],
  ] as const;
  await Promise.all(
    targets.map(async ([path, expected]) => {
      const live = await request(new URL(path, url), {
        cache: "no-store",
        signal: AbortSignal.timeout(30_000),
      });
      if (expected === undefined) {
        if (live.status !== 404) {
          throw new Error(
            "Expected no live edition for an empty release history"
          );
        }
      } else if (
        !live.ok ||
        sha256(new Uint8Array(await live.arrayBuffer())) !== expected
      ) {
        throw new Error(`Live ${path} does not match the verified export`);
      }
    })
  );
}

async function main() {
  const { values } = parseArgs({
    args: process.argv.slice(2),
    options: {
      url: { type: "string" },
      commit: { type: "string" },
      edition: { type: "string" },
      archive: { type: "string" },
    },
  });
  if (!(values.url && values.commit)) {
    throw new Error("Require --url and exact --commit before promotion");
  }
  if (values.edition !== undefined && !values.archive) {
    throw new Error("An edition digest requires an archive digest");
  }
  const url = new URL(values.url);
  if (url.protocol !== "https:") {
    throw new Error("Deployment verification requires HTTPS");
  }
  const response = await fetch(
    new URL("/.well-known/howardism-content.json", url),
    { cache: "no-store", signal: AbortSignal.timeout(30_000) }
  );
  if (!response.ok) {
    throw new Error(`Missing deployment marker (${response.status})`);
  }
  const marker = ContentBuildMarkerSchema.parse(await response.json());
  const lock = ContentLockSchema.parse(
    await file(`${BLOG_ROOT}/content.lock.json`).json()
  );
  if (
    marker.applicationCommit !== values.commit ||
    marker.releaseSha256 !== lock.releaseSha256
  ) {
    throw new Error(
      "Deployment does not match approved application/content pair"
    );
  }
  if (values.archive !== undefined) {
    await verifyLiveArchive(url, values.archive, values.edition);
  }
  process.stdout.write(
    `${JSON.stringify({ verified: true, deployment: url.origin, ...marker })}\n`
  );
}

if (import.meta.main) {
  await main();
}
