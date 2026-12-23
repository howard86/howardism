// The score: mallets, a soft pad and wooden knocks, written against the same
// timeline as the picture. Build it with the motion-showreel skill:
//   bun <skill>/scripts/audio.ts build score.ts --out audio/music.wav
// Sound direction (brief.md): a small-room mallet piece that adds one voice at a
// time, thins out while the book is open, and goes dull when the reader is
// offline, with a three-note motif that the reader's shelf plays back.

import { BPM, CUES, DOMAIN_LANDS, ISSUE_LANDS, T } from "./timeline.js";

export { DUR } from "./timeline.js";

type Mono = Float32Array;
interface Stereo {
  L: Float32Array;
  R: Float32Array;
}
type Sound = Mono | Stereo;
type Note = string | number;

interface Bus {
  add: (sound: Sound, at: number, mix?: { gain?: number; pan?: number }) => Bus;
}

/** The part of the skill's synth session (scripts/lib/synth.ts) used here. */
interface Session {
  beat: (n: number) => number;
  bus: (name: string, options?: Record<string, number>) => Bus;
  chord: (root: Note, quality?: string, inversion?: number) => number[];
  click: (options?: { tone?: number }) => Mono;
  downlifter: (dur?: number, options?: { from?: number; to?: number }) => Mono;
  expEnv: (length: number, decay: number, attack?: number) => Mono;
  highpass: (buffer: Mono, frequency: number) => Mono;
  kick: (options?: Record<string, number>) => Mono;
  mallet: (
    note: Note,
    dur?: number,
    options?: { material?: string; bright?: number; decay?: number }
  ) => Mono;
  mul: (buffer: Mono, by: number | ArrayLike<number>) => Mono;
  noise: (seconds: number, seed?: number) => Mono;
  pad: (notes: Note[], dur: number, options?: Record<string, number>) => Stereo;
  pop: (note?: Note, options?: { decay?: number }) => Mono;
  rim: (options?: { tone?: number; decay?: number }) => Mono;
  scale: (root: Note, name?: string) => (degree: number) => number;
  shaker: (options?: { decay?: number; tone?: number }) => Mono;
  space: (options: { room?: number; damp?: number; width?: number }) => Session;
  sub: (note: Note, dur: number, options?: { harm?: number }) => Mono;
  swipe: (dur?: number, options?: { up?: boolean; seed?: number }) => Mono;
  tempo: (bpm: number) => Session;
  whoosh: (dur?: number, options?: Record<string, number>) => Stereo;
}

// The motif: asked on the way up, answered on the way home.
const ASK: Note[] = ["A4", "D5", "F#5"];
const ANSWER: Note[] = ["F#5", "E5", "D5"];
// Each volume that lands plays the next step of a climbing figure.
const CLIMB = [0, 2, 1, 3, 2, 4, 3, 5, 4, 6, 5, 7, 6, 8, 10];

export default function score(S: Session) {
  S.tempo(BPM);
  S.space({ room: 0.55, damp: 0.45 });
  const bed = S.bus("bed", { gain: 0.19, reverb: 0.25, highpass: 170 });
  const mallets = S.bus("mallets", { gain: 0.85, reverb: 0.2 });
  const low = S.bus("low", { gain: 0.62 });
  const perc = S.bus("perc", { gain: 0.34, reverb: 0.06 });
  const sfx = S.bus("sfx", { gain: 0.7, reverb: 0.1 });
  // What the archive sounds like once the reader is offline: behind a wall.
  const dull = S.bus("dull", { gain: 0.5, reverb: 0.3, lowpass: 900 });

  const pentatonic = S.scale("D3", "penta");
  const beat = (n: number) => S.beat(n);
  const pad = (beats: number, root: Note, quality: string) =>
    S.pad(S.chord(root, quality), beat(beats) - 0.5, {
      cutoff: 1500,
      attack: 0.45,
      release: 0.9,
      voices: 3,
      cents: 9,
    });

  // ── harmony: one chord per section, over a pedal that only moves twice ──
  const HARMONY: [number, number, Note, string, Note | null][] = [
    [1, 3, "D3", "add9", null],
    [4, 8, "D3", "add9", "D2"],
    [12, 4, "G3", "add9", "D2"],
    [16, 4, "B2", "min7", null],
    [20, 4, "G3", "maj7", null],
    [24, 2, "A3", "sus4", null],
    [26, 4, "G3", "maj7", "G2"],
    [30, 4, "E3", "min7", "E2"],
    [34, 5, "A3", "sus4", "A2"],
    [44, 3.2, "D3", "add9", "D2"],
  ];
  for (const [at, beats, root, quality, pedal] of HARMONY) {
    bed.add(pad(beats, root, quality), beat(at));
    // The pedal is struck, not held: a low marimba bar at the top of each bar.
    for (let n = 0; pedal && n < beats; n += 4) {
      low.add(
        S.mallet(pedal, 2.2, { material: "marimba", bright: 0.2 }),
        beat(at + n),
        {
          gain: 0.7,
        }
      );
      low.add(S.sub(pedal, 0.5, { harm: 0.3 }), beat(at + n), { gain: 0.4 });
    }
  }
  dull.add(pad(4.4, "D3", "add9"), beat(39));

  // ── the ostinato: three strokes in a bar, 3 + 3 + 2 ──
  const strokes = (from: number, bars: number, notes: Note[], gain: number) => {
    for (let bar = 0; bar < bars; bar += 1) {
      [0, 1.5, 3].forEach((offset, i) => {
        mallets.add(
          S.mallet(notes[i % notes.length] ?? "D4", 0.9, {
            material: "kalimba",
            bright: 0.35,
          }),
          beat(from + bar * 4 + offset),
          { gain, pan: i === 1 ? 0.25 : -0.2 }
        );
      });
    }
  };
  strokes(4, 2, ["D4", "A4", "E4"], 0.3);
  strokes(12, 1, ["D4", "B4", "G4"], 0.34);
  strokes(26, 1, ["G4", "D5", "B4"], 0.3);
  strokes(30, 1, ["E4", "B4", "G4"], 0.3);

  // Shaker in eighths once the row is filling, and again for the issues.
  for (const [from, to] of [
    [8, 16],
    [27, 34],
  ] as const) {
    for (let n = from; n < to; n += 0.5) {
      perc.add(S.shaker({ decay: 0.04 }), beat(n), {
        gain: n % 1 === 0 ? 0.5 : 0.85,
        pan: 0.3,
      });
    }
  }

  // The motif: asked in the hook, sung out when the row is whole, played by the
  // reader's shelf, repeated while offline, and answered on the end card.
  const say = (
    notes: Note[],
    times: number[],
    material: string,
    gain: number
  ) =>
    notes.forEach((note, i) => {
      mallets.add(
        S.mallet(note, 1.6, { material, bright: 0.4 }),
        times[i] ?? 0,
        {
          gain,
          pan: (i - 1) * 0.2,
        }
      );
    });
  say(ASK, [1.5, 2, 2.5].map(beat), "kalimba", 0.5);
  say(ASK, [12, 12.75, 13.5].map(beat), "marimba", 0.6);
  mallets.add(S.mallet("E5", 1.4, { material: "marimba" }), beat(14.5), {
    gain: 0.45,
  });
  say(ASK, T.shelved, "vibes", 0.62);
  say(ASK, [40, 40.5, 41].map(beat), "vibes", 0.36);
  say(ANSWER, [44.5, 45, 45.5].map(beat), "vibes", 0.6);
  for (const [i, note] of (["D3", "A3", "D4", "F#4"] as const).entries()) {
    mallets.add(
      S.mallet(note, 2.4, { material: "marimba" }),
      beat(44) + i * 0.04,
      {
        gain: 0.5,
      }
    );
  }

  // ── picture events ──
  const knock = (note: Note, gain: number, at: number) => {
    sfx.add(S.mallet(note, 0.5, { material: "wood", bright: 0.3 }), at, {
      gain,
    });
    low.add(
      S.kick({ tone: 52, start: 105, decay: 0.15, click: 0.2, drive: 0.2 }),
      at,
      {
        gain: gain * 0.55,
      }
    );
  };
  const leaf = (at: number, seed: number) => {
    const paper = S.highpass(S.noise(0.2, seed), 2600);
    sfx.add(S.mul(paper, S.expEnv(paper.length, 0.035, 0.025)), at, {
      gain: 0.3,
      pan: -0.2,
    });
  };

  DOMAIN_LANDS.forEach((at, i) => {
    mallets.add(
      S.mallet(pentatonic(CLIMB[i] ?? 0), 1.1, {
        material: "marimba",
        bright: 0.45,
      }),
      at,
      { gain: 0.46, pan: -0.5 + i / 14 }
    );
    sfx.add(S.rim({ tone: 0.62, decay: 0.03 }), at, { gain: 0.2 });
  });
  ISSUE_LANDS.forEach((at, i) => {
    const note = (["G4", "B4", "D5", "B4"] as const)[i % 4] ?? "G4";
    mallets.add(S.mallet(note, 0.5, { material: "xylo", bright: 0.3 }), at, {
      gain: 0.3,
      pan: -0.4 + i / 15,
    });
    sfx.add(S.rim({ tone: 0.5, decay: 0.035 }), at, { gain: 0.26 });
  });

  let leaves = 0;
  for (const cue of CUES) {
    const at = cue.t;
    switch (cue.sfx) {
      case "thud":
        knock("D2", 0.95, at);
        break;
      case "turn":
        sfx.add(S.swipe(0.5, { up: true, seed: 73 }), at + 0.1, { gain: 0.16 });
        break;
      case "slide":
        sfx.add(S.swipe(0.32, { up: false, seed: 75 }), at, { gain: 0.16 });
        break;
      case "open":
        sfx.add(
          S.whoosh(0.8, { from: 180, to: 1500, peak: 0.5, pan: 0.4 }),
          at,
          {
            gain: 0.22,
          }
        );
        break;
      case "leaf":
        leaf(at + 0.12, 90 + leaves);
        mallets.add(
          S.mallet(ANSWER[leaves] ?? "D5", 1.2, { material: "kalimba" }),
          at + 0.3,
          { gain: 0.3 }
        );
        leaves += 1;
        break;
      case "mark":
        sfx.add(S.pop("A5", { decay: 0.05 }), at + 0.2, { gain: 0.34 });
        sfx.add(S.click({ tone: 0.8 }), at + 0.2, { gain: 0.3 });
        break;
      case "shut":
        knock("A2", 0.42, at + 0.36);
        break;
      case "knock":
        knock("D3", 0.4, at);
        break;
      case "shelve":
        knock("D3", 0.34, at);
        break;
      case "press":
        sfx.add(S.click({ tone: 0.7 }), at, { gain: 0.5 });
        sfx.add(S.pop("D6", { decay: 0.04 }), at + 0.03, { gain: 0.2 });
        break;
      case "offline":
        sfx.add(S.downlifter(0.9, { from: 1600, to: 110 }), at, { gain: 0.13 });
        break;
      default:
        break;
    }
  }
}
