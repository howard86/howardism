# Howardism showreel: brief

The film is built to this brief. It is also the prompt to reuse if the film is
remade with another subject or tool. Made with the `motion-showreel` skill.

```text
<role>
A motion designer who writes films in code: one deterministic page, rendered
frame by frame.
</role>

<inputs>
Subject: Howardism itself, a public wiki of working notes on interaction-era AI,
  told as a tour of the site.
One picture to remember: a cloth-bound volume leaves a full shelf, opens to
  a page of notes, and later stands on the reader's own shelf while the archive
  behind it goes faint.
Material: none filmed and no screenshots. Books and interface are drawn in code.
Spec: 30 s exactly · landscape · 1920x1080 · 30 fps.
Audience and platform: visitors to the site's /showreel page; plays inline in a
  browser, often on a phone, sometimes muted. (Inferred from the request for an
  own page.)
Facts used, all from the repository:
  - the wiki domains and their order (packages/article-contract, WIKI_DOMAINS).
    The code lists fifteen and each gets a volume, but the film states no count:
    when v2 was made the public site showed notes in fourteen of them.
  - domain labels and the Interpretability blurb (apps/blog articles/domain-meta.ts)
  - domain and theme colours (packages/ui globals.css, --domain-* and theme tokens)
  - home page copy: "A wiki, set in plates.", "Working notes on interaction-era
    AI", "Batched, not scheduled" (apps/blog page.tsx)
  - feature names: Articles, Questions, Search, Archive, issues, Shelf, Save offline
  Not used: article counts, a current issue number, or any statistic. The content
  in the repository is sample content. The twelve issue volumes are an
  illustration of a numbered run, not a count.
Brand: paper oklch(0.965 0.012 82), ink oklch(0.24 0.02 45), terracotta
  oklch(0.55 0.155 35). Type: Fraunces (display), Newsreader (text), JetBrains
  Mono (labels), the site's own faces, in fonts/ with their licences.
Music: synthesised in score.ts with the skill's synth engine. No narration.
Effects: synthesised in score.ts from the cues in timeline.js.
</inputs>

<confirmations>
Request, confirmed by the user in two rounds of questions on 2026-12-23:
  "Blog tour, own page" · "30 s landscape" · "AI music + AI effects" ·
  3D books on "Shelf + issues".
Style-frame stop and preview-before-export stop: waived by the user's answer
  "Skip both, decide for me". Scope of the waiver: those two stops only. The work
  they protect was still done: three directions were rendered side by side
  (qa/directions.png), one was chosen with reasons below, and the stills, the
  continuous motion and the sound were reviewed before export (qa/review_log.md).
  Nobody other than the maker has watched the film yet.
Duration conflicts: none.
</confirmations>

<direction>
Reel Read:
  format: product tour for a reading site, 30 s, one continuous take.
  benchmark: a publisher's catalogue film. Learn: objects that carry the
    information, long holds on type. Do not learn: a voice-over, lifestyle shots.
  structure: three candidates were
    (1) one continuous tracking shot along a single shelf,
    (2) the journey of one book from shelf to reader,
    (3) a powers-of-ten pull-out from one word to the whole library.
    Chosen: (2) carried on the camera of (1). One paper page holds three ledges
    (domains, archive, the reader's shelf) and the camera reads down it, so the
    site's four ideas arrive in order and the hero volume returns at the end.
    (3) was dropped because it needs real counts to pay off.
  style: swiss-editorial (styles/swiss-editorial.md), adapted. Changes: the
    site's serif and mono faces replace the single grotesk; the stage is a warm
    paper page with real CSS 3D hardcovers standing on it; terracotta is the only
    signal colour for type and domain colours appear only on cloth.
  signals: left-aligned text columns with extreme size contrast; type turned 90
    degrees (the spine titles); a table-like run (the numbered issues). Turned
    away from the most tired version: no white or black grotesk poster, no red
    square, no visible grid, no centred logo ending.
  hook: at 0.3 s the Howardism volume drops onto an empty ledge, cover out.
  signature: 11.9–13.1 s, the Interpretability volume opens and three leaves turn
    to the article page.
  visual-language: small hardcovers in domain-coloured cloth. Spine: a small mono
    label above a vertical serif title, thin foil rules near top and bottom.
    Cream paper block with fine page lines. Captions are printed on the wall
    behind the books, so they sit in the same space.
  palette: paper background / ink type / terracotta for emphasis and the hero.
  type: display Fraunces at 46–116 px on the stage; labels JetBrains Mono caps.
    Every line meant to be read (eyebrows, sub-lines, the pill, the status, the
    words on the open page) is sized per shot so that it comes out at 34 px or
    more on a 1080 px frame; headlines come out at 91 px or more.
  motion: snap (cubic-bezier 0.7, 0, 0.2, 1) for wipes and placements, glide
    (0.16, 1, 0.3, 1) for arrivals. No bounce and no overshoot. Books fall under
    an ease-in and stop dead with a small knock.
  camera: perspective camera, slow push inside each shot and one eased move
    between shots. No cuts.
  texture: woven cloth noise multiplied into the covers, soft wall shadows,
    two-sample motion blur, light grain (3).
  sound: benchmark woody mallet minimalism · role: accompaniment that scores the
    landings · 96 BPM, bars of 3 + 3 + 2 · D major pentatonic over a struck pedal
    · kalimba, marimba, vibes, soft pad, wooden knocks, paper swishes · one voice
    added at a time, thinned while the book is open, dull while offline · a
    three-note motif (A–D–F sharp) asked four times and answered on the end card
    (F sharp–E–D) · small room, little reverb, −14 LUFS.
One visual system throughout; a volume looks the same in every shot.
Forbidden: dark background with centred glowing type; every element fading in at
once; gradients and glow; HUD labels in corners; linear moves; invented numbers;
a four-on-the-floor kick; an impact and crash on every hit; a bell-and-shimmer
ending.
</direction>

<structure>
Grid: 96 BPM, one beat = 0.625 s, 48 beats = 30 s. Times come from timeline.js.

| Shot | Time (s) | Picture | Words on screen | Sound |
| --- | --- | --- | --- | --- |
| 1 Hook | 0.00–2.50 | The Howardism volume drops onto an empty ledge, then turns spine-out | "A wiki, set in plates." | Knock; the motif is asked on kalimba |
| 2 Domains | 2.50–10.00 | The domain volumes arrive one by one; the camera walks the row, then pulls out to all of it | "01 · Domains: Every domain, a volume." | A marimba note per landing, climbing; shaker; the motif in full |
| 3 Articles | 10.00–16.25 | One volume lifts out, turns cover-out, opens; three leaves turn; a line is marked; a bookmark goes in; it closes | "02 · Articles: Notes, with their sources." / "Articles", "Questions", "Search" as three rows; on the page: "Concept", "Interpretability", its blurb, "Sources", "Open questions" | Thinned to pad and paper; a note per leaf |
| 4 Archive | 16.25–21.25 | The first issue volume falls from the domain shelf and the camera goes down the page with it (15.6–16.9 s); twelve numbered issue volumes drop into a run | "03 · Archive: Released in numbered issues." / "Batched, not scheduled" | Xylophone ticks per issue; shaker returns |
| 5 Your shelf | 21.25–26.25 | Three volumes hop to the reader's own ledge; "Save offline" is pressed; the archive goes faint; "Offline" | "04 · Your shelf: Save offline. Keep reading." | The shelf plays the motif on vibes; then everything behind a low-pass |
| 6 End card | 26.25–30.00 | The Howardism volume lands on the reader's shelf, cover out; hold from 28.4 s | "www.howard86.com / Howardism / A wiki, set in plates." | Knock; the motif is answered; ring out |
</structure>

<directions>
Three directions were rendered at the same moment (9.2 s) into qa/directions.png.
The page keeps all three: add ?dir=b or ?dir=c to see the other two.

A · Editorial bindery (chosen). The site's own paper, ink and terracotta; books
  lit from the upper left against a paper wall; captions printed on that wall.
  Chosen because it is the site's own page turned into a place: the palette and
  faces are the ones a visitor lands on next, the domain colours stay readable on
  cloth, and long serif spine titles hold up at phone size on a light ground.
B · Night study. The site's dark theme, a pooled light, a lower and closer camera.
  Not chosen: handsome, but it reads as a generic keynote and the domain colours
  have to be lightened until they stop matching the site.
C · Plate. A high isometric view, two inks on cream, hard shadows, like a printed
  plate. Not chosen: it gives up the fifteen domain colours, which are the one
  fact the row of books is there to show.
</directions>

<production>
Page: index.html + film.css + main.js (stage, camera, captions), book.js (the
  hardcover), data.js (domains and theme, copied from the site's tokens),
  motion.js (easing helpers), timeline.js (every time in the film).
Sound: score.ts → audio/music.wav.
Build: bun apps/blog/showreel/build.ts [--publish]. It renders in 5 s parts and
  joins them, because one long render lost its headless page on a busy machine.
Export: H.264 yuv420p + AAC, +faststart. The web copy is re-encoded at CRF 24 to
  stay under 8 MB.
Two things the page does only so that headless Chrome captures it right, both
  explained where they are written: every face is repainted each frame
  (`--tick` in film.css), and volumes far outside the frame are not drawn
  (`viewBox` in main.js; `?cull=off` turns that off).
</production>

<v2>
Changes asked for after the first export (2026-12-24):
1. Legibility on a phone. Eyebrows, sub-lines, the pill label, the "Offline"
   status and the end card's URL were 20–31 px on the frame; they are now 34 px
   or more (measured, see qa/review_log.md). The open page was reset larger, its
   blurb broken over four lines, its long kind line cut to "Concept", and the
   row numerals replaced with dots, so nothing on it is under 34 px. The
   "Articles · Questions · Search" line became three rows because it no longer
   fitted on one. Lettering on spines and covers stays small on purpose.
2. The move from the open book to the archive crossed bare paper for a few
   frames. The first issue volume now falls the whole way with the camera.
3. "Fifteen domains of working notes." became "Every domain, a volume." All the
   domains in code still stand on the shelf.
4. Cue times in timeline.js now mean "when the sound starts"; the mix itself is
   bit-for-bit the one from v1.
</v2>
```
