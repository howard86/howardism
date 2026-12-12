import { generateKeyPairSync } from "node:crypto";
import { join } from "node:path";

const { privateKey, publicKey } = generateKeyPairSync("ed25519");
const keys = JSON.stringify({
  test: publicKey.export({ format: "der", type: "spki" }).toString("base64"),
});

async function run(script: string[], extra: Record<string, string> = {}) {
  const child = Bun.spawn(["bun", ...script], {
    cwd: join(import.meta.dir, "../../.."),
    env: {
      ...process.env,
      DEPLOY_TARGET: "pages",
      NEXT_PUBLIC_OFFLINE_KEYS: keys,
      NEXT_PUBLIC_OFFLINE_BUNDLES: "/offline",
      ...extra,
    },
    stdout: "inherit",
    stderr: "inherit",
  });
  if ((await child.exited) !== 0) {
    throw new Error(`Failed to run bun ${script.join(" ")}`);
  }
}

await run(["run", "build"]);
await run(["run", "--cwd", "apps/cli", "pages:redirects"]);
await run(["apps/blog/scripts/build-worker.ts"]);
await run(["apps/cli/src/offline/build.ts"], {
  OFFLINE_TEST_SAMPLE: process.env.CONTENT_PROFILE === "full" ? "0" : "1",
  OFFLINE_KID: "test",
  OFFLINE_PUBLIC_KEYS: keys,
  OFFLINE_PRIVATE_KEY: privateKey
    .export({ format: "der", type: "pkcs8" })
    .toString("base64"),
});
await run(["run", "--cwd", "apps/cli", "pages:verify"]);
await run(["apps/blog/scripts/check-offline.ts"]);
