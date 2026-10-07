import { mkdir, rename, stat } from "node:fs/promises";
import { basename, dirname, join } from "node:path";

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47]);
const DEFAULT_IMAGE_ENGINE_TIMEOUT_MS = 10 * 60 * 1000;
const imageEngineTimeout = (): number => {
  const value = Number(process.env.IMAGE_ENGINE_TIMEOUT_MS);
  return Number.isFinite(value) && value > 0
    ? value
    : DEFAULT_IMAGE_ENGINE_TIMEOUT_MS;
};

/**
 * Pinned via `-m` so the run doesn't inherit `~/.codex/config.toml`'s model,
 * which a ChatGPT-account login may reject (`gpt-6.1-sol` was). Overridable
 * per run via `IMPORT_CODEX_MODEL`.
 */
const DEFAULT_CODEX_MODEL = "gpt-6-luna";

export interface GenerateImageOptions {
  body: string;
  dryRun?: boolean;
  outputPath: string;
  /** Custom shell runner — injected by tests. Defaults to `codex exec` via Bun.spawn. */
  runner?: (prompt: string) => Promise<{ stdout: string; stderr: string }>;
  /**
   * Directory inside codex's sandbox where the PNG is written before being
   * moved to `outputPath`. Required because codex's `workspace-write` sandbox
   * blocks writes outside its workdir (the CLI app), so we cannot point it
   * directly at the blog's assets dir.
   */
  stagingDir: string;
  title: string;
}

/**
 * Generate a hero image via the Codex CLI.
 *
 * Single codex session: read article body inline → compose visual prompt →
 * invoke `$imagegen` → write PNG into `stagingDir` (sandbox-writable). Then we
 * validate the PNG and rename it to `outputPath`, creating its parent dir if
 * needed.
 */
export async function generateHeroImage(
  options: GenerateImageOptions
): Promise<void> {
  const { title, body, outputPath, stagingDir, dryRun, runner } = options;
  const stagingPath = join(stagingDir, basename(outputPath));
  const prompt = buildPrompt({ title, body, outputPath: stagingPath });

  if (dryRun) {
    console.log(
      `[codex] DRY_RUN — would generate image for "${title}" → ${stagingPath} → ${outputPath}`
    );
    return;
  }

  await mkdir(stagingDir, { recursive: true });

  const exec = runner ?? defaultRunner;
  const { stdout, stderr } = await exec(prompt);

  if (stderr.trim()) {
    console.warn(`[codex] stderr for "${title}":\n${stderr}`);
  }
  if (stdout.trim()) {
    console.log(`[codex] stdout for "${title}":\n${stdout}`);
  }

  await assertValidPng(stagingPath, title);
  await mkdir(dirname(outputPath), { recursive: true });
  await rename(stagingPath, outputPath);
}

async function defaultRunner(
  prompt: string
): Promise<{ stdout: string; stderr: string }> {
  const model = process.env.IMPORT_CODEX_MODEL ?? DEFAULT_CODEX_MODEL;
  const proc = Bun.spawn(["codex", "exec", "-m", model, prompt], {
    // Pass env so the executable is resolved against the live PATH; without it
    // Bun looks it up in the PATH captured at process start.
    env: process.env,
    stdout: "pipe",
    stderr: "pipe",
  });
  const timeoutMs = imageEngineTimeout();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    proc.kill();
  }, timeoutMs);
  try {
    const [stdout, stderr] = await Promise.all([
      new Response(proc.stdout).text(),
      new Response(proc.stderr).text(),
    ]);
    const exitCode = await proc.exited;
    if (timedOut) {
      throw new Error(
        `codex exec timed out after ${timeoutMs}ms and was killed`
      );
    }
    if (exitCode !== 0) {
      throw new Error(
        `codex exec failed (exit ${exitCode})\nstdout: ${stdout}\nstderr: ${stderr}`
      );
    }
    return { stdout, stderr };
  } finally {
    clearTimeout(timer);
  }
}

export function buildPrompt(args: {
  title: string;
  body: string;
  outputPath: string;
}): string {
  const { title, body, outputPath } = args;
  const excerpt = body.slice(0, 1200);

  return [
    "You are generating a hero illustration for a blog article.",
    "",
    "Step 1 — Compose a single sentence describing an editorial illustration for the article below. Aim for a minimal composition, warm terracotta accent, paper-grain backdrop, no text in the image.",
    "",
    "Step 2 — Use the $imagegen skill with that sentence to render a 1600x900 PNG.",
    `Step 3 — Save the rendered PNG to: ${outputPath}`,
    "Step 4 — Print the absolute path of the saved file on its own line.",
    "",
    `Title: ${title}`,
    "",
    "Article excerpt:",
    excerpt,
  ].join("\n");
}

async function assertValidPng(path: string, label: string): Promise<void> {
  let info: Awaited<ReturnType<typeof stat>>;
  try {
    info = await stat(path);
  } catch (err) {
    throw new Error(
      `codex did not produce ${path} for "${label}" — image generation failed`,
      { cause: err }
    );
  }

  if (info.size === 0) {
    throw new Error(`Generated PNG is empty: ${path} (for "${label}")`);
  }

  const head = new Uint8Array(await Bun.file(path).slice(0, 4).arrayBuffer());
  if (!Buffer.from(head).equals(PNG_MAGIC)) {
    throw new Error(
      `Generated file is not a PNG (bad magic bytes): ${path} (for "${label}")`
    );
  }
}
