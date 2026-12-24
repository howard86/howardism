import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  renameSync,
  rmSync,
  statSync,
} from "node:fs";
import { join } from "node:path";

const VIDEO_NAME = "howardism-showreel.mp4";
const POSTER_NAME = "poster.jpg";

/** Prepare both files before replacing either one. Returns the video size. */
export function publishShowreel(
  publicDir: string,
  prepare: (video: string, poster: string) => void
): number {
  mkdirSync(publicDir, { recursive: true });
  // Stage on the destination filesystem so each rename replaces a whole file.
  const stagingDir = mkdtempSync(join(publicDir, ".publish-"));
  try {
    const video = join(stagingDir, VIDEO_NAME);
    const poster = join(stagingDir, POSTER_NAME);
    prepare(video, poster);
    const { size } = statSync(video);
    const publicPoster = join(publicDir, POSTER_NAME);
    const previousPoster = join(stagingDir, "previous-poster.jpg");
    const hadPoster = existsSync(publicPoster);
    if (hadPoster) {
      copyFileSync(publicPoster, previousPoster);
    }

    renameSync(poster, publicPoster);
    try {
      renameSync(video, join(publicDir, VIDEO_NAME));
    } catch (error) {
      if (hadPoster) {
        renameSync(previousPoster, publicPoster);
      } else {
        rmSync(publicPoster);
      }
      throw error;
    }
    return size;
  } finally {
    rmSync(stagingDir, { force: true, recursive: true });
  }
}
