// Pure, time-driven helpers for render(t): no state, no timers, no Math.random().
// Each maps (t, parameters) to a value, so any frame renders alone, in any
// order. A cut-down copy of the motion-showreel skill's motion.js, keeping only
// what this film uses.

export const clamp = (x, low = 0, high = 1) => Math.min(high, Math.max(low, x));
export const lerp = (a, b, k) => a + (b - a) * k;

/** 0 to 1 progress of t through [a, b], clamped; an empty window is a step. */
export const seg = (t, a, b) => {
  const length = b - a;
  if (length > 0 && Number.isFinite(length)) {
    return clamp((t - a) / length);
  }
  return t >= a ? 1 : 0;
};

/** Easing: input and output on 0–1. */
export const ease = {
  inCubic: (x) => x ** 3,
  inOutCubic: (x) => (x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2),
  inOutSine: (x) => -(Math.cos(Math.PI * x) - 1) / 2,
  inQuad: (x) => x * x,
  outCubic: (x) => 1 - (1 - x) ** 3,
};

const FLAT = 0.000_001;

/** CSS-style cubic-bezier(x1, y1, x2, y2) as an easing function. */
function bezier(x1, y1, x2, y2) {
  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;
  const along = (u) => ((ax * u + bx) * u + cx) * u;
  const up = (u) => ((ay * u + by) * u + cy) * u;
  const slope = (u) => (3 * ax * u + 2 * bx) * u + cx;
  return (x) => {
    if (x <= 0) {
      return 0;
    }
    if (x >= 1) {
      return 1;
    }
    let u = x;
    for (let step = 0; step < 6; step += 1) {
      const d = slope(u);
      if (Math.abs(d) < FLAT) {
        break;
      }
      u -= (along(u) - x) / d;
    }
    return up(clamp(u));
  };
}

/** Hard start, long glide: wipes and anything that snaps into a layout. */
export const snap = bezier(0.7, 0, 0.2, 1);
/** Close to an exponential ease-out: arrivals and settles. */
export const glide = bezier(0.16, 1, 0.3, 1);

/**
 * Keyframe tween over arrays of numbers: keys = [[t, values, ease?], ...].
 * The ease on a key shapes the segment that arrives at it.
 */
export function tween(t, keys, fallback = ease.inOutCubic) {
  if (t <= keys[0][0]) {
    return keys[0][1];
  }
  for (let i = 1; i < keys.length; i += 1) {
    const [t1, to, curve] = keys[i];
    if (t <= t1) {
      const [t0, from] = keys[i - 1];
      const k = (curve ?? fallback)((t - t0) / (t1 - t0));
      return from.map((value, j) => lerp(value, to[j], k));
    }
  }
  return keys.at(-1)[1];
}

/** A pulse that decays after each hit time: for presses, knocks and shake. */
export function pulse(t, times, decay = 0.18, attack = 0.012) {
  let total = 0;
  for (const hit of [times].flat()) {
    const since = t - hit;
    if (since >= -attack && since < decay * 6) {
      total += since < 0 ? 1 + since / attack : Math.exp(-since / decay);
    }
  }
  return total;
}

/** A small camera shake [dx, dy] that dies away after each hit. */
export function shake(t, times, amount = 12, decay = 0.25) {
  const strength = pulse(t, times, decay, 0.001) * amount;
  return [
    Math.sin(t * 173) * 0.6 + Math.sin(t * 97 + 1.3) * 0.4,
    Math.sin(t * 151 + 2.1) * 0.6 + Math.sin(t * 83 + 0.7) * 0.4,
  ].map((wobble) => wobble * strength);
}

const MODULUS = 2_147_483_647;
const MULTIPLIER = 48_271;

/** Seeded generator of numbers in [0, 1): the Park–Miller sequence. */
export function random(seed = 1) {
  let state = (Math.abs(Math.trunc(seed)) % (MODULUS - 1)) + 1;
  return () => {
    state = (state * MULTIPLIER) % MODULUS;
    return (state - 1) / (MODULUS - 1);
  };
}

/** The render size the tool asked for (?w=&h=), or else the window's. */
export function stageSize() {
  const query = new URLSearchParams(window.location.search);
  return {
    H: Number(query.get("h")) || window.innerHeight,
    W: Number(query.get("w")) || window.innerWidth,
  };
}

/** Wait for the named fonts, so the first frame is set in the right faces. */
export async function loadFonts(specs = []) {
  await Promise.all(specs.map((spec) => document.fonts.load(spec)));
  await document.fonts.ready;
}
