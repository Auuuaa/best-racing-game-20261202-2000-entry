// Rival drivers, plus the autopilot, for Apex Ember GP.
// A rival steers toward a point a little way up the centreline, brakes for
// bends it can see coming, and finds a touch more pace when it falls behind
// the player (rubber banding), so the pack stays bunched for a whole race.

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

// A rival inherits the handling of one of the player cars, scaled by skill.
export function rivalSpec(driver, index) {
  const donor = PLAYER_CARS[index % PLAYER_CARS.length];
  return {
    name: driver.name,
    color: driver.color,
    dark: driver.dark,
    number: driver.number,
    topSpeed: donor.topSpeed * driver.skill,
    accel: donor.accel * driver.skill,
    grip: donor.grip,
    steer: donor.steer,
  };
}

// Aim at a lookahead point on the centreline and slow for the bend after it.
// `offset` is each driver's own racing line, a few units off the centre.
export function driveRival(car, track, offset, playerProgress, dt) {
  const speed = Math.hypot(car.vx, car.vy);
  // Near lookahead: the car follows the road's curve instead of cutting a
  // straight line across the infield toward a distant point.
  const lookahead = clamp(70 + speed * 0.28, 80, 220);
  let target = track.pointAt(car.trackDistance + lookahead);
  let lineOffset = offset;
  if (car.offRoad) {
    // Recovery: point at the centreline just ahead and back off, instead of
    // chasing a far point across the grass.
    target = track.pointAt(car.trackDistance + 50);
    lineOffset = 0;
  }
  const nx = -Math.sin(target.heading);
  const ny = Math.cos(target.heading);
  const aimX = target.x + nx * lineOffset;
  const aimY = target.y + ny * lineOffset;
  const wanted = Math.atan2(aimY - car.y, aimX - car.x);
  const turn = angleDiff(car.heading, wanted);
  const input = { up: true, down: false, left: false, right: false, drift: false };

  // Brake when the bend ahead is too sharp for this speed, or the turn is
  // already a tight one.
  const bend = track.curvatureAt(car.trackDistance, lookahead * 1.4);
  const safeSpeed = clamp(560 - bend * 300000, 200, 560);
  if (speed > safeSpeed || Math.abs(turn) > 0.85) {
    input.up = false;
    input.down = speed > 60;
  }
  if (car.offRoad && speed > 260) {
    input.up = false;
    input.down = true;
  }
  if (turn > 0.06) input.right = true;
  else if (turn < -0.06) input.left = true;

  // Rubber band: a rival left far behind the player gets its foot down,
  // one pulling away eases off, so the field never strings out.
  const gap = playerProgress - car.progress;
  if (gap > 700) input.up = true;
  return input;
}

// The autopilot drives the player's car exactly the way a rival would.
// Screenshot scenes and the attract mode use it; a real race never does.
export function autopilotInput(car, track, aggression, random) {
  const input = driveRival(car, track, (random() - 0.5) * 40, car.progress, 0);
  if (aggression > 0.75 && random() < 0.3) input.drift = true;
  return input;
}
