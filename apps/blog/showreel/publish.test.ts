import { afterEach, beforeEach, expect, test } from "bun:test";
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { publishShowreel } from "./publish";

const VIDEO = "howardism-showreel.mp4";
const POSTER = "poster.jpg";
let publicDir: string;

beforeEach(() => {
  publicDir = mkdtempSync(join(tmpdir(), "showreel-publish-"));
});

afterEach(() => {
  rmSync(publicDir, { force: true, recursive: true });
});

test("publishes the finished video and poster", () => {
  const videoPath = join(publicDir, VIDEO);
  const posterPath = join(publicDir, POSTER);
  writeFileSync(videoPath, "old video");
  writeFileSync(posterPath, "old poster");

  publishShowreel(publicDir, (video, poster) => {
    writeFileSync(video, "finished video");
    writeFileSync(poster, "finished poster");
  });

  expect(readFileSync(videoPath, "utf8")).toBe("finished video");
  expect(readFileSync(posterPath, "utf8")).toBe("finished poster");
  expect(readdirSync(publicDir).sort()).toEqual([VIDEO, POSTER]);
});

test("keeps the last publish when preparation fails after encoding the video", () => {
  const videoPath = join(publicDir, VIDEO);
  const posterPath = join(publicDir, POSTER);
  writeFileSync(videoPath, "old video");
  writeFileSync(posterPath, "old poster");
  const failure = new Error("poster encoding failed");

  expect(() =>
    publishShowreel(publicDir, (video, poster) => {
      writeFileSync(video, "finished video");
      writeFileSync(poster, "partial poster");
      throw failure;
    })
  ).toThrow(failure);

  expect(readFileSync(videoPath, "utf8")).toBe("old video");
  expect(readFileSync(posterPath, "utf8")).toBe("old poster");
  expect(readdirSync(publicDir).sort()).toEqual([VIDEO, POSTER]);
});

test("restores the old poster if the public video cannot be replaced", () => {
  mkdirSync(join(publicDir, VIDEO));
  const posterPath = join(publicDir, POSTER);
  writeFileSync(posterPath, "old poster");

  expect(() =>
    publishShowreel(publicDir, (video, poster) => {
      writeFileSync(video, "finished video");
      writeFileSync(poster, "finished poster");
    })
  ).toThrow();

  expect(readFileSync(posterPath, "utf8")).toBe("old poster");
  expect(readdirSync(publicDir).sort()).toEqual([VIDEO, POSTER]);
});
