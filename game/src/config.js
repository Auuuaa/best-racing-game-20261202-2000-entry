// Apex Ember GP — one module holding every number the game agrees on.
// Playfield dimensions, the fixed tick, how many laps, how the cars feel,
// how the camera behaves, and the little maths helpers the rest of the code
// reaches for. Nothing in here draws or moves; it just settles, the same
// way every time, "how big, how fast, how long".

export const VIEW_W = 1280, VIEW_H = 720;

// The world ticks in sixtyths of a second, whatever the display does.
export const STEP = 1 / 60, RACE_LAPS = 3, RIVAL_COUNT = 3;

// Handling: world units act like pixels while the camera sits at zoom 1.
export const PLAYER_TOP_SPEED = 560, PLAYER_ACCEL = 420, PLAYER_BRAKE = 720;
export const PLAYER_REVERSE = 180, PLAYER_STEER = 2.9;
export const GRASS_TOP_SPEED = 250, GRASS_DRAG = 1.6, DRIFT_BOOST = 190;

// Camera: how far ahead it looks, and how much it zooms out as speed climbs.
export const CAM_ZOOM_MIN = 0.62, CAM_ZOOM_MAX = 0.95;

// The clock, plus the speedometer's flavour conversion.
export const COUNTDOWN_SECONDS = 3, MAX_RACE_SECONDS = 360, KMH_PER_UNIT = 0.55;

// A tiny seeded generator (mulberry32). One seed always yields the same
// stream of numbers, so a staged screenshot scene replays identically.
export function mulberry32(n) {
  let st = n >>> 0;
  return function next() {
    st |= 0;
    st = (st + 0x6d2b79f5) | 0;
    let mix = Math.imul(st ^ (st >>> 15), 1 | st);
    mix = (mix + Math.imul(mix ^ (mix >>> 7), 61 | mix)) ^ mix;
    return ((mix ^ (mix >>> 14)) >>> 0) / 4294967296;
  };
}

export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

// The shortest signed turn between two headings, folded into (-PI, PI].
export function angleDiff(a, b) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d <= -Math.PI) d += Math.PI * 2;
  return d;
}

export function formatTime(totalSeconds) {
  if (!Number.isFinite(totalSeconds)) return '--:--.---';
  const mins = Math.floor(totalSeconds / 60);
  const rem = totalSeconds - mins * 60;
  const secs = Math.floor(rem);
  const ms = Math.floor((rem - secs) * 1000);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
}
