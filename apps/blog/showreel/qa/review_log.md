# Review log

Film: `apps/blog/public/showreel/howardism-showreel.mp4` (30.00 s, 1920x1080,
30 fps, H.264 + AAC, 7.61 MB), built from this directory by `build.ts --publish`
on 2026-12-23.

The user waived the style-frame stop and the preview-before-export stop ("Skip
both, decide for me"). This review was done by the maker alone. No person has
watched the film yet, and nobody has listened to it: the sound was judged from
its measurements and its waveform and spectrum images only.

## Round 1

### Technical check, on the shipped file

`inspect.ts qa ../public/showreel/howardism-showreel.mp4 --expect-size 1920x1080
--expect-fps 30 --expect-duration 30 --audio required`

```text
PASS  file decodes — 900 frames, 30.00s
PASS  size — 1920x1080 (expected 1920x1080)
PASS  fps — 30.00 (expected 30)
PASS  duration — 30.000s (expected 30s)
PASS  frame count matches duration × fps — 900 vs 900
PASS  audio track present — yes
PASS  no black frames — none
PASS  loudness −14 ± 1.5 LUFS — -14.1 LUFS
PASS  true peak ≤ −1 dBTP — -1.4 dBTP
```

- Determinism (`render.ts --determinism`): 6 frames match across render orders
  (3.3, 11.1, 15, 21.9, 27.9, 29.967 s).
- Audio (`audio.ts check audio/music.wav`): 30.00 s · −14.1 LUFS · LRA 7.8 LU ·
  true peak −1.4 dBFS · "OK: loudness, peaks and band balance look sane".
  Octave power re 1 kHz: 63 Hz +2.2, 125 Hz +1.4, 250 Hz +2, 500 Hz +4,
  2 kHz −11.5, 4 kHz −14.9, 8 kHz −17.6, 16 kHz −21.1 dB.
- Motion report: frozen ≥ 0.8 s none · hard cuts none · flash frames none.
  Per shot (moving / still / jumps): hook 2.7% / 31% / 6 · domains 17% / 21% / 0
  · note 7.3% / 23% / 48 · issues 2.7% / 28% / 8 · shelf 4.3% / 53% / 39 ·
  end 1.7% / 51% / 2. The jumps are the fast moves (book drops, the take-down,
  the camera move at 16.3 s, the three hops); the strips below show no glitch.
- Text framing (`render.ts --text-check`): 97 findings (cut, bleed, tiny). All
  are text on book faces. See "Composition and legibility".

### What was looked at

- Contact sheet and phone-size sheet of the shipped file (`qa/web-sheet.png`,
  `qa/web-phone.png`), and the poster.
- Frame strips of the shipped file at 12.2, 15.6, 22.4 and 29.0 s; strips of an
  earlier draft at 0.2, 2.2, 10.6, 16.6, 21.8 and 27.5 s.
- Full-size stills at 9.2, 14.2, 19.5, 23.5, 25.5 and 29.4 s.
- Two of the twelve marked text-check frames (8.2 s and 11.2 s).
- `qa/music-wave.png`. The spectrum image was not opened; its numbers are above.

### Review table

| Item                          | Observation                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Opening                       | The first frame is paper, an empty ledge and the foot of a falling book; the cover is fully in by 0.3 s and the headline is up by about 1.3 s. It works in motion. As a still it is weak, so the poster is taken from the end card instead.                                                                                                                                                                                                                                |
| Pace and density              | One idea per shot, each held long enough to read. The busiest stretch is the row filling (2.5–7.2 s); the quietest is the open book. The end card holds for 1.6 s, declared in `HOLDS`.                                                                                                                                                                                                                                                                                    |
| Motion quality                | Snap and glide only, no bounce. Drops stop dead. Two-sample motion blur covers the fast moves. No stutter seen in the strips.                                                                                                                                                                                                                                                                                                                                              |
| Content change and continuity | The ideas happen to objects: a volume opens into an article, issues accumulate, three volumes move to the reader's ledge, the archive fades while they stay. The same Interpretability volume is followed from shot 2 to shot 6. No cuts.                                                                                                                                                                                                                                  |
| Composition and legibility    | Headlines and spine titles read at phone size. The mono eyebrows (17 px), the "Articles · Questions · Search" line, the pill label and the small labels on the page do not. The text check's 97 findings are all on book faces: covers and pages hidden inside closed books, spines that leave the frame as the camera walks the row, and the row cropped along the bottom of shot 3 on purpose. The two marked frames opened confirm this; the other ten were not opened. |
| Facts and numbers             | Fifteen domains, their labels and order, and the Interpretability blurb match the repository. No counts or statistics are shown. The issue volumes are numbered 01–12 as an illustration of a run; the brief records that this is not a count of real issues.                                                                                                                                                                                                              |
| Memory point                  | The book opening at 11.9 s, with the leaves turning to the article page. Clean in the strip at 12.2 s.                                                                                                                                                                                                                                                                                                                                                                     |
| Style consistency             | One palette, three faces and one kind of object throughout. Nothing from the forbidden list appears.                                                                                                                                                                                                                                                                                                                                                                       |
| Cliché check                  | Not the tired swiss poster: no grotesk, no red square, no grid lines, no centred logo. The film would not fit another subject unchanged, since its objects are this site's domains, issues and shelf.                                                                                                                                                                                                                                                                      |
| Sound and picture             | Every landing, leaf, press and knock is placed from `CUES` in `timeline.js`, so they are aligned by construction. Not verified by ear.                                                                                                                                                                                                                                                                                                                                     |
| Finish                        | No flicker, no flash frames, no overlapping text. An earlier build hid a corner of the issue volume behind the veil on the end card; fixed and checked in the 29.4 s still. The ending holds and rings out; it is not abrupt.                                                                                                                                                                                                                                              |

### The three most serious issues left

1. **Small labels are unreadable on a phone** (whole film). The eyebrows, the
   sub-lines and the pill label are 15–20 px on a 1080 px stage. The headlines
   carry the meaning without them, so this was left. Fix: raise them to about
   26 px and re-check the layouts of shots 2–5.
2. **[16.3–16.7 s] the move down to the archive crosses bare paper** for about a
   third of a second. It reads as a breath, but it is the weakest join. Fix:
   start the first issue volume falling before the camera arrives.
3. **Nobody has heard the mix.** The balance of pad, mallets and knocks was set
   from the waveform and the band levels. It needs one listen with the picture.

### Fixed in this round

- The open book leaned sideways instead of back (the tilt was on the wrong axis).
- The inside of the back board had no endpaper, so the open book had no rim.
- The "Save offline" icon drew its tray at the top (a CSS selector matched the
  wrong elements).
- The paper veil over the archive cut its shadow in half and, once widened, hid a
  corner of a volume on the reader's shelf. The shadows now fade with the veil.
- The "01 · Domains" eyebrow sat behind the ledge.
- A "Your shelf" tag was hidden behind its ledge. Removed; the eyebrow now says
  "04 · Your shelf".
- The bass was a held tone that filled whole sections at one level, plain in the
  waveform. It is now a struck marimba bar with a short sub note under it. The
  first struck version drew a "thin: almost no low end" warning; after the
  levels were rebalanced the check reports LRA 7.8 LU and no warning.
- Captions, pill and status are taken out of the layout when they are fully
  wiped, which removed the text check's false findings about them.
- One long render lost its headless page part-way, nine attempts in a row. The
  machine was shared with other work; its load average read between 9 and 82. `build.ts` now renders in 5 s parts with retries and joins them.

### Not verified

- The sound, by ear.
- Playback in the site's page and in Safari and Firefox. The film was only
  decoded by ffmpeg.
- The editor workspace was not opened.
