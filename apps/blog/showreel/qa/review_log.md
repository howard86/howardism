# Review log

Film: `apps/blog/public/showreel/howardism-showreel.mp4` (30.00 s, 1920x1080,
30 fps, H.264 + AAC, 7.60 MB), built from this directory by
`build.ts --publish` on 2026-12-24 (v2). Round 1 below describes the first
export, of 2026-12-23; Round 2 describes what changed and the file that ships.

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

## Round 2 (v2)

Four changes were asked for after the first export. Nobody has watched or
listened to this version either.

### What changed

1. **Phone legibility.** Every line meant to be read now comes out at 35.5 px or
   more on the 1080 px frame (the request was 34 px). Sizes are set per caption,
   because each shot has its own camera distance. The open page was reset: kind
   line cut to "Concept", blurb on four lines, row numerals replaced by dots.
   "Articles · Questions · Search" became three rows, since one row no longer
   fitted. The archive shot's camera pulls back a little (scale 1.9 to 1.8) to
   keep its sub-line off the right edge.
2. **The join at 16.3–16.7 s.** The first issue volume now starts falling at
   15.6 s, comes into the frame from the top at about 15.95 s, falls in front of
   the domain row and lands on the archive ledge at 16.9 s. The camera goes down
   with it. Every frame of the shipped file from 16.00 to 16.77 s was looked at
   (24 frames): each has the volume in it, and from about 16.5 s the archive
   ledge as well. A first version let it fall through the row; it now passes
   clear in front.
3. **The domains line** reads "Every domain, a volume." No count is stated
   anywhere in the film. All fifteen domains in `WIKI_DOMAINS` still stand on
   the shelf, numbered 01–15 on their spines.
4. **Text framing.** All twelve marked frames were opened. See below.

Also changed:

- The domains caption comes in at 7.75 s and leaves at 10.06 s. Before, it was
  revealed while the camera was still moving and part of it was below the frame.
- Cue times in `timeline.js` now mean "when the sound starts" (four cues had an
  offset hidden in `score.ts`). The mix is unchanged: `audio/music.wav` has the
  same SHA-1 as in round 1.
- `build.ts` retries the three short browser jobs (determinism, text check,
  poster) when the headless page is lost, as it already did for the parts. A
  "not deterministic" verdict is not retried.

### A rendering fault found on the way

The determinism check failed four times in a row: "NOT deterministic at 27.9s
(2.78% pixels differ)". The page's DOM was identical in both orders (993
elements compared, inline styles and all). What differed was the picture:
after the frames at 3.3, 11.1, 15 and 21.9 s, the frame at 27.9 s was captured
with the spine of the Interpretability volume missing. Capturing the same frame
again 2.5 s later, without touching the page, gave the right picture. So Chrome
was being photographed before it had redrawn a face that had been turned away.

Two changes, both commented in the source:

- Every face is repainted on every frame (`--tick` on `.face` in `film.css`).
  This is what fixed it: the same sequence then matched a fresh render.
- Volumes well outside the frame are not drawn (`viewBox` in `main.js`), and the
  inside faces of the one volume that opens are hidden while it is shut. With
  culling on and off (`?cull=off`), 150 frames across the film were compared:
  none differed by more than 1 level in 255.

The check now passes: "deterministic: 6 frames match across render orders (3.3,
11.1, 15, 21.9, 27.9, 29.967 s)". It passed each time it ran to the end. On this
machine (load average 100–260 from other work) the headless page was lost in
most attempts before the check finished. In 20 runs of 90 frames the page was
lost three times, once with the repaint on and twice with it off, so the
repaint does not explain the losses.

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

- Frozen ≥ 0.8 s: none. Hard cuts: none. Flash frames: none.
- Text framing (`render.ts --text-check`): 84 findings, down from 97.

### Type sizes

Measured in the page at 1920x1080, every 0.1 s: a rod one em tall is placed
inside each readable element and its height on screen is read, so the figure is
the font size as drawn, after the camera. (The text check's own "size" is the
height of the element's box divided by 1.2; it is given too where it is lower.)
Cap height is about 0.73 em in JetBrains Mono, so a 35.5 px line has capitals
about 26 px tall.

| Text                                                   | Drawn size (px) |
| ------------------------------------------------------ | --------------- |
| Headlines, shots 1–5                                   | 91–146          |
| "Howardism" on the end card                            | 158             |
| End-card strap "A wiki, set in plates."                | 62              |
| Eyebrows ("01 · Domains" … "04 · Your shelf", the URL) | 37.9–40.3       |
| "Articles", "Questions", "Search"                      | 38.8–39.2       |
| "Batched, not scheduled"                               | 37.4            |
| "Save offline" pill label                              | 39.7 (box 35.8) |
| "Offline" status                                       | 41.9            |
| Open page: "Concept", "Sources", "Open questions"      | 35.5            |
| Open page: half-title "Howardism"                      | 35.7            |
| Open page: "Interpretability"                          | 51.4            |
| Open page: the four blurb lines                        | 39.0 (box 34.6) |

Smallest readable text in the film: 35.5 px. No readable element was off the
frame in any sample. In round 1 the smallest was 20.4 px.

Exempt, as asked: the mono numerals and "Issue" labels on spines, and the small
lines on covers ("Domain 07", "A wiki", "Archive", the URL at the foot). Spine
titles and the cover titles the camera dwells on ("Howardism",
"Interpretability") read on the phone sheet.

### Text framing review

All 84 findings are lettering on books. None is on a caption, the pill,
the status or the open page. The twelve marked frames, all opened:

| Frame (s)              | What is marked                                                                                   | Judgement                                                                               |
| ---------------------- | ------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------- |
| 6.6, 7.0               | Spine titles "Agent Systems", "Agent Security" and a cover foot URL at the left edge             | Acceptable: the camera is walking along the row and these volumes are leaving the frame |
| 8.0, 8.2, 8.4          | Spine numerals 01–09 and cover eyebrows, "tiny" at 17 px                                         | Acceptable: decorative lettering in the one wide shot of the whole row; the titles read |
| 11.0, 11.2, 11.4, 11.6 | Spine titles and numerals of the row along the bottom edge                                       | Acceptable: the row is cropped on purpose as the foreground of shot 3                   |
| 12.8, 13.0, 13.2       | Numerals of the cropped row; at 12.8 the half-title on a leaf seen nearly edge-on while it turns | Acceptable: same crop; the leaf is in mid-turn for a few frames                         |

The findings after 13.2 s have no marked frame (the tool marks the first
twelve). They were checked in the contact sheet and in stills: the cropped row
until 16.2 s; "Issue" on the issue spines (17 px) from 17.8 s; the archive
ledge cropped by the top edge in shot 5, which cuts its cover eyebrows; and the
small cover lines on the reader's shelf and on the end card.

In the marked frames at 8.0 and 8.2 s the domains caption looks cut. It is
half-way through its wipe; by 8.4 s it is whole.

### Sound, measured

Nobody could listen here, so these are measurements.

- Mix (`audio/music.wav`), by `audio.ts check` and by ffmpeg's `ebur128`, which
  agree: integrated loudness −14.1 LUFS, loudness range 7.8 LU, true peak
  −1.4 dBFS. In the shipped file after AAC: −14.1 LUFS, LRA 7.9 LU, −1.4 dBTP.
- Cue onsets, on the shipped file. Its audio was decoded to mono 48 kHz. For
  each of the 46 cues in `timeline.js`, every 2.5 ms from 50 ms before the cue
  to 50 ms after, the level of the next 10 ms was compared with the level of
  the 20 ms that ended 10 ms earlier, in the full band and in a treble-weighted
  copy (first difference). A rise of 6 dB or more counts as an onset.
  **39 of 46 cues have one**, all between 5 ms before and 27.5 ms after the cue
  time. By kind: thud 2/2, land 14/15, leaf 3/3, mark 1/1, shut 1/1, knock 1/1,
  issue 11/12, shelve 3/3, press 1/1, slide 2/4, turn 0/1, open 0/1,
  offline 0/1.
- The seven without: five are sounds with a slow attack by design (the swipes
  for "turn" and two "slide", the whoosh for "open", the falling sweep for
  "offline"; rises of 0.9–3.4 dB). Two are landings that come 156 ms after the
  one before and sit in its tail: "land 14" at 7.03 s (6.0 dB to one decimal, just
  under the line; just over it on the uncompressed mix, where 40 of 46 pass) and "issue 8" at
  18.59 s (4.9 dB).
- Many cues fall on a beat where the music also plays a note, so an onset near
  a cue is not proof that it is the effect and not the note.

This is evidence that the sounds are where the picture says they are. It says
nothing about how they sound.

### What was looked at

- The twelve marked text-check frames, as three sheets at half size.
- Contact sheet and phone-size sheet of the shipped file, and the poster.
- All 24 frames of the shipped file from 16.00 to 16.77 s.
- Stills of the fall at 15.95, 16.1, 16.2, 16.3, 16.4, 16.55, 16.7 and 16.85 s.

### Issues left

1. **Nobody has watched or heard it.** Same as round 1.
2. **Motion blur is two samples.** In a paused frame of a fast move the type is
   doubled. It was like this in round 1; at 30 fps in motion it should read as
   blur, but that is a judgement from stills.
3. **The falling issue covers two or three spine titles** for about six frames
   (16.1–16.3 s) as it passes in front of the domain row.
4. **Rendering is fragile on a loaded machine.** The page is lost often; the
   build retries. A failed build leaves the previous files in `public/`.

### Not verified

- The sound, by ear.
- Playback in the site's page and in Safari and Firefox.
- Directions B and C (`?dir=b`, `?dir=c`) were not rendered again after the
  changes to type sizes and timing.
