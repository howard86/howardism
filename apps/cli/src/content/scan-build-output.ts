/** biome-ignore-all lint/performance/noAwaitInLoops: Traverse deployable output serially to bound open files and memory. */
import { lstat, readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

const BANNED_CODE = [
  "@aws-sdk/client-s3",
  "r2.cloudflarestorage.com",
  "apps/cli/src/content/r2",
  "apps/cli/src/content/publish",
];

export function scanBuildBytes(bytes: Uint8Array, secrets: string[]): void {
  const content = Buffer.from(bytes);
  for (const secret of secrets) {
    if (secret.length < 8) {
      throw new Error("Credential too short for meaningful output scan");
    }
    if (content.includes(Buffer.from(secret))) {
      throw new Error("Credential found in deployable output");
    }
  }
  for (const signature of BANNED_CODE) {
    if (content.includes(Buffer.from(signature))) {
      throw new Error(
        `Publication tooling found in deployable output: ${signature}`
      );
    }
  }
}

async function scanBuildOutput(
  roots: string[],
  secrets: string[]
): Promise<number> {
  let scanned = 0;
  const visit = async (path: string): Promise<void> => {
    const info = await lstat(path);
    if (info.isSymbolicLink()) {
      throw new Error("Symlink found in deployable output");
    }
    if (info.isDirectory()) {
      for (const child of await readdir(path)) {
        await visit(join(path, child));
      }
      return;
    }
    if (!info.isFile()) {
      throw new Error("Unsupported deployable output entry");
    }
    scanBuildBytes(await readFile(path), secrets);
    scanned += 1;
  };
  for (const root of roots) {
    await visit(root);
  }
  if (scanned === 0) {
    throw new Error("No deployable output was scanned");
  }
  return scanned;
}

if (import.meta.main) {
  const { R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY } = process.env;
  if (!(R2_ACCESS_KEY_ID && R2_SECRET_ACCESS_KEY)) {
    throw new Error("R2 credentials required for output scan");
  }
  const scanned = await scanBuildOutput(process.argv.slice(2), [
    R2_ACCESS_KEY_ID,
    R2_SECRET_ACCESS_KEY,
  ]);
  console.log(`scan-build-output: OK (${scanned} files)`);
}
