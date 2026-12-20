import { createHash } from "node:crypto";
import { appendFile, readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

const root = join(import.meta.dir, "..");
const outdir = join(root, "out");
const shellFile =
  /^(?:(?:shelf\/)?(?:index\.html|(?:index|__next\.[^/]+)\.txt)|shelf\/manifest\.json|assets\/social\.svg|_next\/static\/.+\.(?:css|js|woff2)|site\.webmanifest|android-chrome-\d+x\d+\.png|favicon-\d+x\d+\.png|favicon\.ico)$/u;

async function exportShell() {
  const shell = (await readdir(outdir, { recursive: true }))
    .filter((path) => shellFile.test(path))
    .sort()
    .map((path) => `/${path}`);

  for (const required of [
    "/index.html",
    "/shelf/index.html",
    "/shelf/manifest.json",
  ]) {
    if (!shell.includes(required)) {
      throw new Error(`Missing offline shell file ${required}`);
    }
  }
  return shell;
}

export async function buildWorker(publicKeys: string, publish = false) {
  const enabled = Object.keys(JSON.parse(publicKeys)).length > 0;
  const shell = enabled ? await exportShell() : [];
  const revision = createHash("sha256");
  for (const bytes of await Promise.all(
    shell.map((path) => readFile(join(outdir, path)))
  )) {
    revision.update(bytes);
  }

  const result = await Bun.build({
    entrypoints: [join(root, "src/app/sw.ts")],
    target: "browser",
    format: "iife",
    minify: true,
    ...(publish && { outdir }),
    define: {
      __OFFLINE_REVISION__: JSON.stringify(revision.digest("hex")),
      __OFFLINE_SHELL__: JSON.stringify(shell),
      "process.env.NEXT_PUBLIC_OFFLINE_KEYS": JSON.stringify(publicKeys),
    },
  });
  const [worker] = result.outputs;
  if (!(result.success && worker)) {
    throw new Error("Could not build the offline reader worker");
  }
  return { enabled, worker };
}

if (import.meta.main) {
  const { enabled } = await buildWorker(
    process.env.NEXT_PUBLIC_OFFLINE_KEYS || "{}",
    true
  );
  if (process.env.GITHUB_OUTPUT) {
    await appendFile(process.env.GITHUB_OUTPUT, `enabled=${enabled}\n`);
  }
}
