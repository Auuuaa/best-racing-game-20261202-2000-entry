// Shared constants for Apex Ember GP: canvas size, timing, race rules and tuning.
// One file, one job: every magic number the rest of the game needs lives here.

export const VIEW_W = 1280;
export const VIEW_H = 720;

export const STEP = 1 / 60;
export const RACE_LAPS = 3;
export const RIVAL_COUNT = 3;

// Physics tuning (world units are roughly pixels at zoom 1).
export const PLAYER_TOP_SPEED = 560;
export const PLAYER_ACCEL = 420;
export const PLAYER_BRAKE = 720;
export const PLAYER_REVERSE = 180;
export const PLAYER_STEER = 2.9;
export const GRASS_TOP_SPEED = 250;
export const GRASS_DRAG = 1.6;
export const DRIFT_BOOST = 190;

// How far ahead the camera looks, and how much it zooms out at speed.
export const CAM_ZOOM_MIN = 0.62;
export const CAM_ZOOM_MAX = 0.95;

// Race timing.
export const COUNTDOWN_SECONDS = 3;
export const MAX_RACE_SECONDS = 360;

// Speed shown to the player: world units map to km/h for flavour.
export const KMH_PER_UNIT = 0.55;

// Deterministic random numbers (mulberry32) so a seed always replays the same race.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function random() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function clamp(value, min, max) {
  return value < min ? min : value > max ? max : value;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

// Smallest signed angle from a to b, in (-PI, PI].
export function angleDiff(a, b) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d <= -Math.PI) d += Math.PI * 2;
  return d;
}

export function formatTime(seconds) {
  if (!Number.isFinite(seconds)) return '--:--.---';
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  const whole = Math.floor(s);
  const ms = Math.floor((s - whole) * 1000);
  return `${String(m).padStart(2, '0')}:${String(whole).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
}
