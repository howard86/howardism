// The single source of truth for time: the page (picture) and score.ts (sound)
// both import it, so every landing, page turn and sound falls on one number.
// Plain ES module: no DOM, no Node APIs.

export const BPM = 96;
export const BEAT = 60 / BPM; // 0.625 s
export const BAR = BEAT * 4; // 2.5 s
/** Beat number to seconds; fractions allowed. */
export const b = (n) => n * BEAT;

export const DUR = b(48); // 12 bars = 30 s

// Shots on the grid. The QA tools report motion per shot.
export const SHOTS = [
  { id: "hook", t0: b(0), t1: b(4) },
  { id: "domains", t0: b(4), t1: b(16) },
  { id: "note", t0: b(16), t1: b(26) },
  { id: "issues", t0: b(26), t1: b(34) },
  { id: "shelf", t0: b(34), t1: b(42) },
  { id: "end", t0: b(42), t1: b(48) },
];

/** The moment each of the fifteen domain volumes is home on the shelf. */
export const DOMAIN_LANDS = [
  5, 6, 7, 7.5, 8, 8.5, 9, 9.5, 10, 10.25, 10.5, 10.75, 11, 11.25, 11.5,
].map(b);

/** The moment each issue volume is home on the lower ledge. */
export const ISSUE_LANDS = [
  27, 27.5, 28, 28.5, 29, 29.25, 29.5, 29.75, 30, 30.5, 31.5, 32.5,
].map(b);

export const T = {
  heroLand: b(0.5),
  heroTurn: b(3.25), // cover turns away, spine comes round
  pull: b(16), // one volume leaves the shelf
  open: b(19), // its cover swings open
  leaves: [b(20), b(20.5), b(21)], // three leaves turn
  mark: b(23), // the bookmark tab goes in
  close: b(24.5),
  home: b(26), // the volume is back in its slot
  picks: [b(34.5), b(35.25), b(36)], // volumes leave for the reader's shelf
  shelved: [b(35.5), b(36.25), b(37)], // and land on it
  save: b(38), // "Save offline" is pressed
  offline: b(39), // the archive behind goes faint
  heroReturn: b(43), // the Howardism volume joins the reader's shelf
  title: b(44),
};

// Picture events that need a sound. `t` is when the sound starts, which for a
// few of them is a little after the move begins: the cover is heard when it
// meets the block, not when it starts to swing.
export const CUES = [
  { t: T.heroLand, sfx: "thud" },
  { t: T.heroTurn + 0.1, sfx: "turn" },
  ...DOMAIN_LANDS.map((t, i) => ({ t, sfx: "land", i })),
  { t: T.pull, sfx: "slide" },
  { t: T.open, sfx: "open" },
  ...T.leaves.map((t) => ({ t: t + 0.12, sfx: "leaf" })),
  { t: T.mark + 0.2, sfx: "mark" },
  { t: T.close + 0.36, sfx: "shut" },
  { t: T.home, sfx: "knock" },
  ...ISSUE_LANDS.map((t, i) => ({ t, sfx: "issue", i })),
  ...T.picks.map((t) => ({ t, sfx: "slide" })),
  ...T.shelved.map((t, i) => ({ t, sfx: "shelve", i })),
  { t: T.save, sfx: "press" },
  { t: T.offline, sfx: "offline" },
  { t: T.heroReturn + BEAT, sfx: "thud" },
];

// The end card is a deliberate hold, not dead air.
export const HOLDS = [[b(45.5), DUR]];
// No inhale-then-hit curve in this film, so nothing for the drop check.
export const DROPS = [];
