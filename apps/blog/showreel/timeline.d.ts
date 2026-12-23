// Types for timeline.js, which stays plain JavaScript because the film's page
// loads it in the browser as it is.

interface Shot {
  id: string;
  t0: number;
  t1: number;
}

interface Cue {
  /** Which of a run of landings this is, when the cue belongs to a run. */
  i?: number;
  sfx: string;
  /** Seconds from the start of the film. */
  t: number;
}

export const BPM: number;
export const BEAT: number;
export const BAR: number;
/** Beat number to seconds; fractions allowed. */
export function b(n: number): number;
export const DUR: number;
export const SHOTS: Shot[];
export const DOMAIN_LANDS: number[];
export const ISSUE_LANDS: number[];
export const T: {
  close: number;
  heroLand: number;
  heroReturn: number;
  heroTurn: number;
  home: number;
  leaves: number[];
  mark: number;
  offline: number;
  open: number;
  picks: number[];
  pull: number;
  save: number;
  shelved: number[];
  title: number;
};
export const CUES: Cue[];
export const HOLDS: [number, number][];
export const DROPS: number[];
