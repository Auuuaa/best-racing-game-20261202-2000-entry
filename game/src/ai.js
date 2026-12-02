// The other drivers, and the autopilot, for Apex Ember GP.
// A rival aims at a point a little way up the centreline, brakes for a
// bend it can see coming, and finds a touch more pace when it falls behind
// the player, so the pack stays bunched for a whole race.

import { angleDiff, clamp } from './config.js';

export const DRIVERS = [ // the three rivals
  { name: 'NOVA', number: 7, color: '#ff5a3c', dark: '#a32a17', skill: 0.97, aggression: 0.9 },
  { name: 'KIP', number: 12, color: '#3fa9ff', dark: '#1d5fa8', skill: 0.93, aggression: 0.7 },
  { name: 'ROOK', number: 23, color: '#ffd23f', dark: '#a8871a', skill: 0.9, aggression: 0.8 }];

export const PLAYER_CARS = [ // pick one on the title screen
  {
    name: 'EMBER COMET', number: 1, color: '#ff4d6d', dark: '#8f1d33',
    topSpeed: 560, accel: 430, grip: 7.2, steer: 1.0, blurb: 'Balanced — quick everywhere',
  },
  {
    name: 'AZURE VORTEX', number: 2, color: '#38b6ff', dark: '#155e8a',
    topSpeed: 600, accel: 380, grip: 6.6, steer: 0.94, blurb: 'Top speed — fastest on straights',
  },
  {
    name: 'JADE DART', number: 3, color: '#3ddc84', dark: '#1c7a45',
    topSpeed: 530, accel: 500, grip: 8.0, steer: 1.08, blurb: 'Grip + launch — owns the corners',
  }];

// A rival borrows the handling of one of the player cars, scaled by skill.
export function rivalSpec(who, i) {
  const donor = PLAYER_CARS[i % PLAYER_CARS.length];
  return { name: who.name, number: who.number, color: who.color, dark: who.dark,
    topSpeed: donor.topSpeed * who.skill, accel: donor.accel * who.skill,
    grip: donor.grip, steer: donor.steer };
}

// Steer at a lookahead point on the centreline, slow for the bend after it.
// The offset is each driver's own racing line, a few units off the centre.
export function driveRival(ride, track, offset, playerProgress, dt) {
  const speed = Math.hypot(ride.vx, ride.vy);
  // A near lookahead keeps the car on the road's curve instead of cutting a
  // straight line across the infield toward a faraway point.
  const ahead = clamp(70 + speed * 0.28, 80, 220);
  let aim = track.pointAt(ride.trackDistance + ahead);
  let line = offset;
  if (ride.offRoad) {
    // Off the road: aim at the centreline just ahead and back off, instead
    // of chasing a distant point across the grass.
    aim = track.pointAt(ride.trackDistance + 50);
    line = 0;
  }
  const nx = -Math.sin(aim.heading), ny = Math.cos(aim.heading);
  const goalX = aim.x + nx * line, goalY = aim.y + ny * line;
  const bearing = Math.atan2(goalY - ride.y, goalX - ride.x);
  const turn = angleDiff(ride.heading, bearing);
  const pad = { up: true, down: false, left: false, right: false, drift: false };

  // Brake when the bend ahead is too sharp for this speed, or when the turn
  // itself is already a tight one.
  const bend = track.curvatureAt(ride.trackDistance, ahead * 1.4);
  const safe = clamp(560 - bend * 300000, 200, 560);
  if (speed > safe || Math.abs(turn) > 0.85) { pad.up = false; pad.down = speed > 60; }
  if (ride.offRoad && speed > 260) { pad.up = false; pad.down = true; }
  if (turn > 0.06) pad.right = true;
  else if (turn < -0.06) pad.left = true;

  // Rubber band: a rival left far behind the player gets its foot down, and
  // one pulling away eases off, so the pack never strings out.
  if (playerProgress - ride.progress > 700) pad.up = true;
  return pad;
}

// The autopilot drives the player's car exactly the way a rival would.
// Screenshot scenes and attract mode use it; a real race never does.
export function autopilotInput(ride, track, aggression, random) {
  const pad = driveRival(ride, track, (random() - 0.5) * 40, ride.progress, 0);
  if (aggression > 0.75 && random() < 0.3) pad.drift = true;
  return pad;
}
