#!/usr/bin/env bun
// Rebuilds the film from source and runs the technical acceptance:
//   bun apps/blog/showreel/build.ts            score, determinism, render, checks
//   bun apps/blog/showreel/build.ts --publish  the same, then copy into public/
// It needs the motion-showreel skill (set SKILL to its directory if it is not
// at ~/.claude/skills/motion-showreel), Google Chrome and ffmpeg.
import { rmSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

import { spawnSync, write } from "bun";

import { publishShowreel } from "./publish";
import { DUR } from "./score";

const skill =
  process.env.SKILL ?? join(homedir(), ".claude/skills/motion-showreel");
const FPS = "30";
const SIZE = "1920x1080";
// Export quality agreed in brief.md: two subframes of motion blur, light grain.
const QUALITY = ["--subframes", "2", "--grain", "3"];
// 24 keeps the web copy under 8 MB with the grain on (23 came to 8.7 MB).
const WEB_CRF = "24";
const here = import.meta.dir;
const publicDir = join(here, "../public/showreel");
const film = join(here, "out/final.mp4");
process.chdir(here);

function attempt(command: string[]) {
  return spawnSync(command, {
    stdin: "inherit",
    stdout: "inherit",
    stderr: "inherit",
  }).exitCode;
}

function run(command: string[]) {
  const code = attempt(command);
  if (code !== 0) {
    process.exitCode = code ?? 1;
    throw new Error(`${command[0]} failed (exit ${code ?? 1})`);
  }
}

const script = (name: string, args: string[]) => [
  process.execPath,
  join(skill, "scripts", `${name}.ts`),
  ...args,
];
const tool = (name: string, ...args: string[]) => run(script(name, args));

// One long render can lose its headless page part-way ("page detached") when
// the machine is busy, so the picture is rendered a few seconds at a time, each
// part retried on its own, and the parts are joined without re-encoding.
const PART = 5;
const TRIES = 8;
function renderPart(start: number) {
  const file = `out/part-${String(start).padStart(2, "0")}.mp4`;
  const args = [
    ".",
    "--fps",
    FPS,
    "--size",
    SIZE,
    "--out",
    file,
    "--start",
    String(start),
    "--duration",
    String(Math.min(PART, DUR - start)),
    ...QUALITY,
  ];
  for (let n = 1; n <= TRIES; n += 1) {
    if (attempt(script("render", args)) === 0) {
      return file;
    }
    console.log(`part at ${start}s failed (try ${n} of ${TRIES})`);
  }
  return process.exit(1);
}

// The short browser jobs lose their page the same way. They are run again too,
// but only when the job itself broke: a verdict (not deterministic) stands.
function browserJob(job: string, ...args: string[]) {
  for (let n = 1; n <= TRIES; n += 1) {
    const done = spawnSync(script("render", args), {
      stdin: "inherit",
      stdout: "inherit",
      stderr: "pipe",
    });
    const said = done.stderr.toString();
    process.stderr.write(said);
    if (done.exitCode === 0) {
      return;
    }
    if (!said.includes("render failed:")) {
      break;
    }
    console.log(`${job} lost its page (try ${n} of ${TRIES})`);
  }
  throw new Error(`${job} failed`);
}

const qa = (file: string, out: string) =>
  tool(
    "inspect",
    "qa",
    file,
    "--out",
    out,
    "--expect-size",
    SIZE,
    "--expect-fps",
    FPS,
    "--expect-duration",
    String(DUR),
    "--audio",
    "required"
  );

tool("audio", "build", "score.ts", "--out", "audio/music.wav");
tool("audio", "check", "audio/music.wav", "--out", "qa/music");
browserJob(
  "determinism check",
  ".",
  "--fps",
  FPS,
  "--size",
  SIZE,
  "--determinism"
);
const parts: string[] = [];
for (let start = 0; start < DUR; start += PART) {
  parts.push(renderPart(start));
}
await write(
  "out/parts.txt",
  parts.map((file) => `file '${join(here, file)}'\n`).join("")
);
run([
  "ffmpeg",
  "-v",
  "error",
  "-y",
  "-f",
  "concat",
  "-safe",
  "0",
  "-i",
  "out/parts.txt",
  "-i",
  "audio/music.wav",
  "-c:v",
  "copy",
  "-c:a",
  "aac",
  "-b:a",
  "192k",
  "-shortest",
  "-movflags",
  "+faststart",
  "out/final.mp4",
]);
for (const file of [...parts, "out/parts.txt"]) {
  rmSync(file, { force: true });
}
browserJob(
  "text check",
  ".",
  "--size",
  SIZE,
  "--text-check",
  "--out",
  "qa/text"
);
qa("out/final.mp4", "qa/final");

if (process.argv.includes("--publish")) {
  // The web copy: same picture, a little more compression, moov atom first so
  // it starts playing before it has finished downloading.
  const bytes = publishShowreel(publicDir, (video, poster) => {
    run([
      "ffmpeg",
      "-v",
      "error",
      "-y",
      "-i",
      film,
      "-c:v",
      "libx264",
      "-preset",
      "slow",
      "-crf",
      WEB_CRF,
      "-pix_fmt",
      "yuv420p",
      "-c:a",
      "aac",
      "-b:a",
      "160k",
      "-movflags",
      "+faststart",
      video,
    ]);
    qa(video, "qa/web");
    browserJob("poster", ".", "--size", SIZE, "--poster", "29.4");
    run([
      "ffmpeg",
      "-v",
      "error",
      "-y",
      "-i",
      "out/poster.png",
      "-q:v",
      "4",
      poster,
    ]);
  });
  const megabytes = (bytes / 1e6).toFixed(2);
  console.log(
    `published howardism-showreel.mp4 (${megabytes} MB) and poster.jpg`
  );
}
