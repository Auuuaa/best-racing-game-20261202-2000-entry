// Rival drivers and the autopilot for Apex Ember GP.
// Rivals chase a point ahead on the centreline, brake for bends they can see
// coming, and run a little faster when they fall behind the player (rubber
// banding) so the field stays close for a whole race.

import { clamp, angleDiff } from './config.js';

export const DRIVERS = [
  { name: 'NOVA', color: '#ff5a3c', dark: '#a32a17', number: 7, skill: 0.97, aggression: 0.9 },
  { name: 'KIP', color: '#3fa9ff', dark: '#1d5fa8', number: 12, skill: 0.93, aggression: 0.7 },
  { name: 'ROOK', color: '#ffd23f', dark: '#a8871a', number: 23, skill: 0.9, aggression: 0.8 },
];

export const PLAYER_CARS = [
  { name: 'EMBER COMET', color: '#ff4d6d', dark: '#8f1d33', number: 1, topSpeed: 560, accel: 430, grip: 7.2, steer: 1.0, blurb: 'Balanced — quick everywhere' },
  { name: 'AZURE VORTEX', color: '#38b6ff', dark: '#155e8a', number: 2, topSpeed: 600, accel: 380, grip: 6.6, steer: 0.94, blurb: 'Top speed — fastest on straights' },
  { name: 'JADE DART', color: '#3ddc84', dark: '#1c7a45', number: 3, topSpeed: 530, accel: 500, grip: 8.0, steer: 1.08, blurb: 'Grip + launch — owns the corners' },
];

export function rivalSpec(driver, index) {
  const base = PLAYER_CARS[index % PLAYER_CARS.length];
  return {
    name: driver.name,
    color: driver.color,
    dark: driver.dark,
    number: driver.number,
    topSpeed: base.topSpeed * driver.skill,
    accel: base.accel * driver.skill,
    grip: base.grip,
    steer: base.steer,
  };
}

// Steer toward a lookahead point on the centreline and brake for the bend
// after it. `offset` gives each driver their own racing line.
export function driveRival(car, track, offset, playerProgress, dt) {
  const speed = Math.hypot(car.vx, car.vy);
  // Short lookahead: the car follows the road's curve instead of beelining
  // for a distant point across the infield.
  const lookahead = clamp(70 + speed * 0.28, 80, 220);
  let target = track.pointAt(car.trackDistance + lookahead);
  let aimOffset = offset;
  if (car.offRoad) {
    // Recovery: aim at the centreline just ahead and ease off, instead of
    // chasing a far point across the grass.
    target = track.pointAt(car.trackDistance + 50);
    aimOffset = 0;
  }
  const nx = -Math.sin(target.heading);
  const ny = Math.cos(target.heading);
  const tx = target.x + nx * aimOffset;
  const ty = target.y + ny * aimOffset;
  const desired = Math.atan2(ty - car.y, tx - car.x);
  const diff = angleDiff(car.heading, desired);
  const input = { up: true, down: false, left: false, right: false, drift: false };

  // Brake when the bend ahead is sharp for our speed, or the turn is tight.
  const bend = track.curvatureAt(car.trackDistance, lookahead * 1.4);
  const cornerSpeed = clamp(560 - bend * 300000, 200, 560);
  if (speed > cornerSpeed || Math.abs(diff) > 0.85) {
    input.up = false;
    input.down = speed > 60;
  }
  if (car.offRoad && speed > 260) {
    input.up = false;
    input.down = true;
  }
  if (diff > 0.06) input.right = true;
  else if (diff < -0.06) input.left = true;

  // Rubber band: a rival adrift behind the player finds a little extra pace,
  // one pulling away eases off, so the pack never strings out.
  const gap = playerProgress - car.progress;
  if (gap > 700) input.up = true;
  return input;
}

// The autopilot drives the player's car the same way a rival would; the
// screenshot scenes and the attract mode use it, never the race itself.
export function autopilotInput(car, track, aggression, random) {
  const input = driveRival(car, track, (random() - 0.5) * 40, car.progress, 0);
  if (aggression > 0.75 && random() < 0.3) input.drift = true;
  return input;
}
