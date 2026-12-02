// Apex Ember GP — one place for every number the game agrees on.
// Viewport, fixed timestep, race rules, handling feel and the little maths
// helpers every other module reaches for. Nothing here draws or moves; it
// just answers "how big, how fast, how long" the same way every time.

export const VIEW_W = 1280;
export const VIEW_H = 720;

// The simulation advances in sixtyths of a second, whatever the display does.
export const STEP = 1 / 60;
export const RACE_LAPS = 3;
export const RIVAL_COUNT = 3;

// Handling feel. World units behave like pixels when the camera is at zoom 1.
export const PLAYER_TOP_SPEED = 560;
export const PLAYER_ACCEL = 420;
export const PLAYER_BRAKE = 720;
export const PLAYER_REVERSE = 180;
export const PLAYER_STEER = 2.9;
export const GRASS_TOP_SPEED = 250;
export const GRASS_DRAG = 1.6;
export const DRIFT_BOOST = 190;

// Camera: how far ahead it peers, and how far it pulls back as speed rises.
export const CAM_ZOOM_MIN = 0.62;
export const CAM_ZOOM_MAX = 0.95;

// Race clock.
export const COUNTDOWN_SECONDS = 3;
export const MAX_RACE_SECONDS = 360;

// The speedometer is flavour: world units become km/h at this rate.
export const KMH_PER_UNIT = 0.55;

// A tiny seeded generator (mulberry32). Same seed, same stream of numbers,
// so a staged screenshot scene replays exactly the same way every run.
export function mulberry32(seed) {
  let state = seed >>> 0;
  return function nextRandom() {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

export function clamp(value, low, high) {
  if (value < low) return low;
  if (value > high) return high;
  return value;
}

export function lerp(from, to, fraction) {
  return from + (to - from) * fraction;
}

// Shortest signed turn from one heading to another, kept inside (-PI, PI].
export function angleDiff(from, to) {
  let delta = to - from;
  while (delta > Math.PI) delta -= Math.PI * 2;
  while (delta <= -Math.PI) delta += Math.PI * 2;
  return delta;
}

export function formatTime(seconds) {
  if (!Number.isFinite(seconds)) return '--:--.---';
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds - minutes * 60;
  const wholeSeconds = Math.floor(remainder);
  const millis = Math.floor((remainder - wholeSeconds) * 1000);
  const pad2 = (n) => String(n).padStart(2, '0');
  const pad3 = (n) => String(n).padStart(3, '0');
  return `${pad2(minutes)}:${pad2(wholeSeconds)}.${pad3(millis)}`;
}
