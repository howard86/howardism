export const ENGINES = ["codex", "claude", "agy", "kiro", "cursor"] as const;

export type Engine = (typeof ENGINES)[number];

/** Cursor's "composer" model — overridable per run via `TRANSLATE_CURSOR_MODEL`. */
export const DEFAULT_CURSOR_MODEL = "composer-2.5";

/** codex's default model, pinned via `-m` for reproducible runs (see {@link buildEngineArgv}). */
const DEFAULT_CODEX_MODEL = "gpt-6-luna";

/**
 * Reasoning effort for codex. `low` looks like the cheap choice for a
 * mechanical task, but it is false economy: measured on `chloe-li.mdx` (2.4KB,
 * identical 17,436-token input either way), `low` silently dropped an internal
 * `/articles/...` cross-reference and failed link validation, forcing a second
 * attempt that also failed — paying twice for nothing. `medium` reproduced the
 * source link multiset exactly on the first attempt for ~300 extra output
 * tokens. One passing attempt beats two failing ones on both cost and quality.
 * Override per run with `TRANSLATE_REASONING_EFFORT`.
 */
export const DEFAULT_CODEX_REASONING_EFFORT = "medium";

/**
 * Per-engine default model, keyed by {@link Engine}. `null` means the engine
 * has no configurable model (claude/agy/kiro use their own default / ACP
 * negotiation) — see {@link defaultModelForEngine}.
 */
export const DEFAULT_ENGINE_MODELS: Record<Engine, string | null> = {
  agy: null,
  claude: null,
  codex: DEFAULT_CODEX_MODEL,
  cursor: DEFAULT_CURSOR_MODEL,
  kiro: null,
};

/** Look up `engine`'s default model, or `null` if it has none. */
export function defaultModelForEngine(engine: Engine): string | null {
  return DEFAULT_ENGINE_MODELS[engine];
}

/**
 * Best-effort cost/usage telemetry parsed from an engine's stdout. Every field
 * is optional: `claude --output-format json` populates cost/tokens/model;
 * `codex exec --json` populates token counts (input/cached/cache-write/output/
 * reasoning) plus the requested model, but never a cost — see `pricing.ts`
 * for computing one, and `costEstimated` flags a computed (not reported)
 * cost; `kiro` may surface credits over ACP; `cursor --output-format json`
 * reports input/output tokens (no cost/model); `agy` exposes nothing
 * machine-readable (left undefined; the orchestrator backfills a configured
 * model label).
 */
export interface EngineUsage {
  cachedInputTokens?: number;
  cacheWriteInputTokens?: number;
  costEstimated?: boolean;
  costUsd?: number;
  credits?: number;
  inputTokens?: number;
  model?: string;
  outputTokens?: number;
  reasoningOutputTokens?: number;
}

export interface EngineRunResult {
  stderr: string;
  stdout: string;
  usage?: EngineUsage;
}

export interface EngineSpawnOptions {
  cwd: string;
  /** Extra env vars merged over the inherited environment. */
  env?: Record<string, string>;
  /** Called for each stderr line as it arrives; useful for live progress. */
  onStderrLine?: (line: string) => void;
  /** Kill the subprocess after this many ms (0/undefined = no timeout). */
  timeoutMs?: number;
}

export type EngineRunner = (
  argv: string[],
  spawnOptions: EngineSpawnOptions
) => Promise<EngineRunResult>;

export interface BuildEngineArgvArgs {
  /** Model passed to `cursor --model`; defaults to {@link DEFAULT_CURSOR_MODEL}. */
  cursorModel?: string;
  /**
   * claude `--json-schema`: a JSON Schema string. When set, claude runs as a
   * tool-less single-turn structured call and the result is the `structured_output`
   * field of its stdout JSON. Ignored by every other engine.
   */
  jsonSchema?: string;
  /** Absolute path to the kiro-acp.py client; required only for `kiro`. */
  kiroClient?: string;
  /** Model passed to `codex exec -m`; defaults to {@link DEFAULT_CODEX_MODEL}. */
  model?: string;
  /** codex `-o`: file the final message is written to; pairs with `outputSchemaPath`. */
  outputLastMessagePath?: string;
  /** codex `--output-schema`: JSON Schema constraining the final message. */
  outputSchemaPath?: string;
  prompt: string;
  /** codex `model_reasoning_effort`; defaults to {@link DEFAULT_CODEX_REASONING_EFFORT}. */
  reasoningEffort?: string;
  scopeDir: string;
  /**
   * codex `--skip-git-repo-check`: allow a `scopeDir` outside any git repo.
   * `codex exec` otherwise refuses to start there ("Not inside a trusted
   * directory"); the curate grader runs in a fresh temp dir. Ignored by every
   * other engine.
   */
  skipGitRepoCheck?: boolean;
}

export interface RunEngineArgs {
  /** Model passed to `cursor --model`; defaults to {@link DEFAULT_CURSOR_MODEL}. */
  cursorModel?: string;
  /** Extra env vars merged over the inherited environment for the subprocess. */
  env?: Record<string, string>;
  /** claude `--json-schema` (see {@link BuildEngineArgvArgs.jsonSchema}). */
  jsonSchema?: string;
  kiroClient?: string;
  /** Model passed to `codex exec -m`; defaults to {@link DEFAULT_CODEX_MODEL}. */
  model?: string;
  /** Called for each stderr line as it arrives; useful for live progress. */
  onStderrLine?: (line: string) => void;
  /** codex `-o`: file the final message is written to; pairs with `outputSchemaPath`. */
  outputLastMessagePath?: string;
  /** codex `--output-schema`: JSON Schema constraining the final message. */
  outputSchemaPath?: string;
  prompt: string;
  /** codex `model_reasoning_effort`; defaults to {@link DEFAULT_CODEX_REASONING_EFFORT}. */
  reasoningEffort?: string;
  runner?: EngineRunner;
  scopeDir: string;
  /** codex `--skip-git-repo-check` (see {@link BuildEngineArgvArgs.skipGitRepoCheck}). */
  skipGitRepoCheck?: boolean;
  /** Kill the subprocess after this many ms (0/undefined = no timeout). */
  timeoutMs?: number;
}

const isEngine = (value: string): value is Engine =>
  (ENGINES as readonly string[]).includes(value);

/**
 * Validate `TRANSLATE_ENGINE` (or any caller-supplied string) and return it
 * narrowed to `Engine`. Throws a clear listing of allowed engines on miss.
 */
export function parseEngine(value: string | undefined): Engine {
  if (!value) {
    throw new Error(
      `TRANSLATE_ENGINE is required (one of: ${ENGINES.join(", ")})`
    );
  }
  if (!isEngine(value)) {
    throw new Error(
      `Unknown engine "${value}" — must be one of: ${ENGINES.join(", ")}`
    );
  }
  return value;
}

/**
 * Build the argv array for spawning `engine` with `prompt`. Pure: no env, no
 * filesystem, no spawning — unit-tested directly.
 *
 * - codex runs `codex exec --json --ignore-user-config -m <model> -c
 *   model_reasoning_effort="<effort>" --cd <scopeDir> -s workspace-write
 *   --color never <prompt>`: `--ignore-user-config` decouples the run from
 *   the developer's personal `~/.codex/config.toml` (auth still resolves via
 *   `CODEX_HOME`, so this is safe) and `--json` emits JSONL usage telemetry
 *   (see {@link parseCodexUsage}); claude takes the prompt as the final
 *   positional argument. Supplying BOTH `outputSchemaPath` and
 *   `outputLastMessagePath` switches codex to structured single-turn mode
 *   (`--output-schema` + `-o`), where the model returns the whole translation
 *   as one schema-constrained JSON message instead of writing files — so the
 *   sandbox drops to `read-only`.
 * - claude with `jsonSchema` runs a tool-less structured turn
 *   (`--tools "" --no-session-persistence --json-schema <schema>`, plus
 *   `--model` when one is given); without it the argv is unchanged.
 * - agy uses `--add-dir <scope>` and `--print-timeout 1800s` plus
 *   `--dangerously-skip-permissions` so it runs unattended.
 * - cursor runs `cursor-agent -p` headlessly with `--output-format json` (for
 *   usage capture), `--force` + `--trust` so it can write files / shell out to
 *   the glossary CLI without prompting, and `--model <cursorModel>` (defaults to
 *   the composer model).
 * - kiro shells out to a Python ACP client (`kiroClient`) that drives the
 *   `kiro-cli acp` JSON-RPC protocol; we never hardcode that path here so the
 *   tooling is portable across machines.
 */
export function buildEngineArgv(
  engine: Engine,
  args: BuildEngineArgvArgs
): string[] {
  const {
    prompt,
    scopeDir,
    kiroClient,
    cursorModel,
    jsonSchema,
    model,
    outputLastMessagePath,
    outputSchemaPath,
    reasoningEffort,
    skipGitRepoCheck,
  } = args;
  if (engine === "codex") {
    const structuredArgs =
      outputSchemaPath && outputLastMessagePath
        ? ["--output-schema", outputSchemaPath, "-o", outputLastMessagePath]
        : [];
    return [
      "codex",
      "exec",
      ...(skipGitRepoCheck ? ["--skip-git-repo-check"] : []),
      "--json",
      "--ignore-user-config",
      // Without the user config, codex defaults to asking for approval, which
      // `exec` cannot do: it rejects each request and prints a warning per run.
      "-c",
      'approval_policy="never"',
      "-m",
      model ?? DEFAULT_CODEX_MODEL,
      "-c",
      `model_reasoning_effort="${reasoningEffort ?? DEFAULT_CODEX_REASONING_EFFORT}"`,
      "--cd",
      scopeDir,
      "-s",
      structuredArgs.length > 0 ? "read-only" : "workspace-write",
      "--color",
      "never",
      ...structuredArgs,
      prompt,
    ];
  }
  if (engine === "claude") {
    if (jsonSchema) {
      // Structured single turn: no tools, no session on disk, and the model's
      // answer arrives schema-validated as `structured_output` in the stdout JSON.
      return [
        "claude",
        "-p",
        "--output-format",
        "json",
        "--tools",
        "",
        "--no-session-persistence",
        "--json-schema",
        jsonSchema,
        ...(model ? ["--model", model] : []),
        prompt,
      ];
    }
    // `--output-format json` makes the final stdout a single JSON object with
    // total_cost_usd / usage / modelUsage — the agent still writes the output
    // file via its tools, so the file-based workflow is unchanged.
    return ["claude", "-p", "--output-format", "json", prompt];
  }
  if (engine === "agy") {
    return [
      "agy",
      "--add-dir",
      scopeDir,
      "--print-timeout",
      "1800s",
      "--dangerously-skip-permissions",
      "-p",
      prompt,
    ];
  }
  if (engine === "cursor") {
    return [
      "cursor-agent",
      "-p",
      "--output-format",
      "json",
      "--model",
      cursorModel ?? DEFAULT_CURSOR_MODEL,
      "--force",
      "--trust",
      "--workspace",
      scopeDir,
      prompt,
    ];
  }
  if (!kiroClient) {
    throw new Error(
      "KIRO_ACP_CLIENT is not set. Set it to the absolute path of your kiro-acp.py client to use the `kiro` engine."
    );
  }
  return ["python3", kiroClient, "--cwd", scopeDir, "--model", "auto", prompt];
}

// Consumed-but-not-yet-trimmed prefix past which `buffer` gets compacted —
// amortises the trim instead of re-slicing the remainder on every line.
const COMPACT_THRESHOLD = 64 * 1024;

// Drain a ReadableStream<Uint8Array> line by line, calling onLine for each
// line as it arrives and returning the full text when the stream closes.
// Must be used with Promise.all over stdout+stderr to avoid pipe deadlocks.
export async function drainStream(
  stream: ReadableStream<Uint8Array>,
  onLine?: (line: string) => void
): Promise<string> {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  // Index of the first unconsumed character in `buffer` — lines before it
  // have already been sliced out, so each `indexOf` only scans forward from
  // here instead of `buffer` re-flattening on every line found.
  let start = 0;
  const all: string[] = [];
  try {
    let chunk = await reader.read();
    while (!chunk.done) {
      buffer += decoder.decode(chunk.value, { stream: true });
      let newline = buffer.indexOf("\n", start);
      while (newline !== -1) {
        // Strip trailing \r so CRLF-terminated lines don't corrupt terminal output.
        const line = buffer.slice(start, newline).replace(TRAILING_CR_RE, "");
        start = newline + 1;
        all.push(line);
        onLine?.(line);
        newline = buffer.indexOf("\n", start);
      }
      if (start > COMPACT_THRESHOLD) {
        buffer = buffer.slice(start);
        start = 0;
      }
      // biome-ignore lint/performance/noAwaitInLoops: a stream is consumed one chunk at a time; there is no next chunk to request until this one lands
      chunk = await reader.read();
    }
    // Flush the TextDecoder's internal buffer so multi-byte UTF-8 sequences
    // split across the last two chunks are not silently dropped.
    buffer += decoder.decode();
    const remainder = buffer.slice(start);
    if (remainder) {
      all.push(remainder);
      onLine?.(remainder);
    }
  } finally {
    reader.releaseLock();
  }
  return all.join("\n");
}

const activeEngineProcesses = new Map<number, ReturnType<typeof Bun.spawn>>();

export function activeEnginePids(): number[] {
  return [...activeEngineProcesses.keys()];
}

/** Stop all currently running detached engine groups and escalate if needed. */
export async function terminateActiveEngineGroups(
  graceMs = 500
): Promise<void> {
  const active = [...activeEngineProcesses.entries()];
  if (active.length === 0) {
    return;
  }

  for (const [pid, proc] of active) {
    signalEngineGroup(pid, proc, "SIGTERM");
  }
  const deadline = Date.now() + graceMs;
  while (
    active.some(([pid]) => isEngineGroupAlive(pid)) &&
    Date.now() < deadline
  ) {
    // biome-ignore lint/performance/noAwaitInLoops: poll active groups until grace expires or all have exited
    await Bun.sleep(25);
  }
  for (const [pid, proc] of active) {
    if (isEngineGroupAlive(pid)) {
      signalEngineGroup(pid, proc, "SIGKILL");
    }
  }
}

export const defaultEngineRunner: EngineRunner = async (argv, spawnOptions) => {
  const proc = Bun.spawn(argv, {
    cwd: spawnOptions.cwd,
    detached: true,
    // Bun.spawn REPLACES the environment, so merge over the inherited one.
    env: spawnOptions.env
      ? { ...process.env, ...spawnOptions.env }
      : process.env,
    stderr: "pipe",
    stdout: "pipe",
  });
  activeEngineProcesses.set(proc.pid, proc);
  // Guard against a subprocess that never EOFs: kill it after timeoutMs so a
  // hung engine can't pin a concurrency slot forever (only agy has its own
  // --print-timeout). Killing closes the pipes, so the drainStream reads resolve.
  let timedOut = false;
  const timer =
    spawnOptions.timeoutMs && spawnOptions.timeoutMs > 0
      ? setTimeout(() => {
          timedOut = true;
          killProcessGroup(proc, "SIGKILL");
        }, spawnOptions.timeoutMs)
      : null;
  try {
    const [stdout, stderr] = await Promise.all([
      drainStream(proc.stdout),
      drainStream(proc.stderr, spawnOptions.onStderrLine),
    ]);
    const exitCode = await proc.exited;
    if (timedOut) {
      throw new Error(
        `${argv[0]} timed out after ${spawnOptions.timeoutMs}ms and was killed`
      );
    }
    if (exitCode !== 0) {
      throw new Error(
        `${argv[0]} failed (exit ${exitCode})\nstdout: ${stdout}\nstderr: ${stderr}`
      );
    }
    return { stdout, stderr };
  } finally {
    if (timer) {
      clearTimeout(timer);
    }
    // Kill the subprocess on any error path so a failed drainStream can't
    // leave it running and pinning a concurrency slot indefinitely.
    try {
      killProcessGroup(proc);
    } catch {
      // already exited — ignore
    }
    activeEngineProcesses.delete(proc.pid);
  }
};

/** Kill the detached engine and any descendants in its process group. */
function killProcessGroup(
  proc: ReturnType<typeof Bun.spawn>,
  signal: NodeJS.Signals = "SIGTERM"
): void {
  signalEngineGroup(proc.pid, proc, signal);
}

function signalEngineGroup(
  pid: number,
  proc: ReturnType<typeof Bun.spawn>,
  signal: NodeJS.Signals
): void {
  if (process.platform === "win32") {
    proc.kill(signal);
    return;
  }
  try {
    process.kill(-pid, signal);
  } catch {
    // Not a group leader (setsid refused, e.g. in a sandbox): signal the child.
    proc.kill(signal);
  }
}

function isEngineGroupAlive(pid: number): boolean {
  if (process.platform === "win32") {
    return activeEngineProcesses.has(pid);
  }
  try {
    process.kill(-pid, 0);
    return true;
  } catch {
    // No such group: fall back to the direct child, which may still be running.
    return activeEngineProcesses.get(pid)?.exitCode === null;
  }
}

const numberOr = (value: unknown): number | undefined =>
  typeof value === "number" && Number.isFinite(value) ? value : undefined;

/**
 * Parse `codex exec --json` JSONL stdout for token usage: scan every line,
 * `JSON.parse` those that look like objects, and for each
 * `{"type":"turn.completed","usage":{...}}` line sum the usage fields — a
 * session can have several turns. Unparseable/unrelated lines are ignored.
 * Returns undefined when no `turn.completed` line was found. `input_tokens`
 * already includes the cached portion, so it is summed as-is (never added to
 * `cached_input_tokens`); `reasoning_output_tokens` is likewise already
 * included in `output_tokens` and is only recorded, not added on top.
 */
const parseCodexUsage = (stdout: string): EngineUsage | undefined => {
  let found = false;
  let inputTokens = 0;
  let cachedInputTokens = 0;
  let cacheWriteInputTokens = 0;
  let outputTokens = 0;
  let reasoningOutputTokens = 0;
  for (const line of stdout.split("\n")) {
    const trimmed = line.trim();
    if (!(trimmed.startsWith("{") && trimmed.endsWith("}"))) {
      continue;
    }
    let json: Record<string, unknown>;
    try {
      json = JSON.parse(trimmed) as Record<string, unknown>;
    } catch {
      continue;
    }
    const usage = json.usage as Record<string, unknown> | undefined;
    if (json.type !== "turn.completed" || !usage) {
      continue;
    }
    found = true;
    inputTokens += numberOr(usage.input_tokens) ?? 0;
    cachedInputTokens += numberOr(usage.cached_input_tokens) ?? 0;
    cacheWriteInputTokens += numberOr(usage.cache_write_input_tokens) ?? 0;
    outputTokens += numberOr(usage.output_tokens) ?? 0;
    reasoningOutputTokens += numberOr(usage.reasoning_output_tokens) ?? 0;
  }
  if (!found) {
    return;
  }
  return {
    cachedInputTokens,
    cacheWriteInputTokens,
    inputTokens,
    outputTokens,
    reasoningOutputTokens,
  };
};

/** Parse `claude --output-format json` stdout for cost / tokens / model. */
const parseClaudeUsage = (stdout: string): EngineUsage | undefined => {
  let json: Record<string, unknown>;
  try {
    json = JSON.parse(stdout) as Record<string, unknown>;
  } catch {
    return;
  }
  const usage: EngineUsage = {};
  usage.costUsd = numberOr(json.total_cost_usd);
  const inner = json.usage as Record<string, unknown> | undefined;
  if (inner) {
    usage.inputTokens = numberOr(inner.input_tokens);
    usage.outputTokens = numberOr(inner.output_tokens);
  }
  const modelUsage = json.modelUsage as Record<string, unknown> | undefined;
  if (modelUsage && typeof modelUsage === "object") {
    usage.model = Object.keys(modelUsage)[0];
  } else if (typeof json.model === "string") {
    usage.model = json.model;
  }
  return hasAnyField(usage) ? usage : undefined;
};

const CREDITS_RE = /(?<amount>[\d.]+)\s+(?:total\s+)?credits/iu;
const TRAILING_CR_RE = /\r$/u;

/**
 * Best-effort usage parse for the kiro ACP client: prefer a JSON line carrying
 * usage fields, else fall back to a "<n> credits" line. Returns undefined when
 * the client surfaced nothing parseable.
 */
const parseKiroUsage = (stdout: string): EngineUsage | undefined => {
  const usage: EngineUsage = {};
  for (const line of stdout.split("\n")) {
    const trimmed = line.trim();
    if (trimmed.startsWith("{") && trimmed.endsWith("}")) {
      try {
        const json = JSON.parse(trimmed) as Record<string, unknown>;
        usage.credits ??= numberOr(json.credits);
        usage.costUsd ??= numberOr(json.cost_usd ?? json.total_cost_usd);
        usage.inputTokens ??= numberOr(json.input_tokens);
        usage.outputTokens ??= numberOr(json.output_tokens);
        if (!usage.model && typeof json.model === "string") {
          usage.model = json.model;
        }
      } catch {
        // not a usage line — ignore
      }
    }
  }
  if (usage.credits === undefined) {
    const m = stdout.match(CREDITS_RE);
    if (m) {
      usage.credits = Number.parseFloat(m[1]);
    }
  }
  return hasAnyField(usage) ? usage : undefined;
};

const hasAnyField = (usage: EngineUsage): boolean =>
  Object.values(usage).some((v) => v !== undefined);

/**
 * Parse `cursor-agent --output-format json` stdout for token usage. The final
 * line is a single result object `{ type: "result", usage: { inputTokens,
 * outputTokens, … } }`; we scan for the last parseable result object so any
 * preceding log lines are ignored. Cursor reports no cost or model.
 */
const parseCursorUsage = (stdout: string): EngineUsage | undefined => {
  let usage: EngineUsage | undefined;
  for (const line of stdout.split("\n")) {
    const trimmed = line.trim();
    if (!(trimmed.startsWith("{") && trimmed.endsWith("}"))) {
      continue;
    }
    try {
      const json = JSON.parse(trimmed) as Record<string, unknown>;
      const inner = json.usage as Record<string, unknown> | undefined;
      if (inner) {
        usage = {
          inputTokens: numberOr(inner.inputTokens),
          outputTokens: numberOr(inner.outputTokens),
        };
      }
    } catch {
      // not a JSON line — ignore
    }
  }
  return usage && hasAnyField(usage) ? usage : undefined;
};

/**
 * Extract usage from a finished run; codex/claude/kiro/cursor expose
 * something, agy does not. `requestedModel` (the model codex was actually
 * invoked with) is stamped onto the parsed codex usage, since codex's JSONL
 * never reports which model served the run.
 */
export function parseUsage(
  engine: Engine,
  result: EngineRunResult,
  requestedModel?: string
): EngineUsage | undefined {
  if (engine === "codex") {
    const usage = parseCodexUsage(result.stdout);
    return usage && requestedModel
      ? { ...usage, model: requestedModel }
      : usage;
  }
  if (engine === "claude") {
    return parseClaudeUsage(result.stdout);
  }
  if (engine === "kiro") {
    return parseKiroUsage(result.stdout);
  }
  if (engine === "cursor") {
    return parseCursorUsage(result.stdout);
  }
}

/**
 * Spawn `engine` against `scopeDir` with `prompt`, returning captured streams
 * plus best-effort usage telemetry. `runner` is injected by tests so unit
 * tests never spawn a real process. Throws (via the runner) on non-zero exit
 * with stdout/stderr in the message.
 */
export async function runEngine(
  engine: Engine,
  args: RunEngineArgs
): Promise<EngineRunResult> {
  const argv = buildEngineArgv(engine, {
    cursorModel: args.cursorModel,
    jsonSchema: args.jsonSchema,
    kiroClient: args.kiroClient,
    model: args.model,
    outputLastMessagePath: args.outputLastMessagePath,
    outputSchemaPath: args.outputSchemaPath,
    prompt: args.prompt,
    reasoningEffort: args.reasoningEffort,
    scopeDir: args.scopeDir,
    skipGitRepoCheck: args.skipGitRepoCheck,
  });
  const exec = args.runner ?? defaultEngineRunner;
  const result = await exec(argv, {
    cwd: args.scopeDir,
    env: args.env,
    onStderrLine: args.onStderrLine,
    timeoutMs: args.timeoutMs,
  });
  const requestedModel =
    engine === "codex" ? (args.model ?? DEFAULT_CODEX_MODEL) : undefined;
  const usage = parseUsage(engine, result, requestedModel);
  return usage ? { ...result, usage } : result;
}
