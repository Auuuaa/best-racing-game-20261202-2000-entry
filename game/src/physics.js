// Motion for Apex Ember GP — arcade handling, with a working drift.
// Each car carries a heading and a velocity vector. Grip drags velocity
// back toward the heading; holding a slide loosens that grip; grass drags
// the whole car down and caps its speed.

import { DRIFT_BOOST, GRASS_DRAG, GRASS_TOP_SPEED, PLAYER_ACCEL, PLAYER_BRAKE, PLAYER_REVERSE, PLAYER_STEER, angleDiff, clamp, lerp } from './config.js';

export function makeCar(def, spot) {
  const ride = {
    x: spot.x, y: spot.y, heading: spot.heading, vx: 0, vy: 0, speed: 0,
    name: def.name, color: def.color, dark: def.dark, number: def.number,
    topSpeed: def.topSpeed, accel: def.accel, grip: def.grip, steer: def.steer,
    trackIndex: 0, trackDistance: spot.distance, lateral: 0, offRoad: false,
    lap: 1, lapStart: 0, progress: 0, checkpoints: 0,
    finished: false, finishTime: 0, bestLap: Infinity, lastLap: 0,
    drifting: false, driftTime: 0, boost: 0, boostTime: 0, smoke: 0, scrape: 0, finishedLapTimes: [],
  };
  return ride;
}

export function speedOf(ride) {
  return Math.hypot(ride.vx, ride.vy);
}

export function stepCar(ride, pad, track, dt) {
  const top = ride.topSpeed * (ride.boostTime > 0 ? 1.12 : 1);
  const tarmac = !ride.offRoad;
  const cap = tarmac ? top : Math.min(top, GRASS_TOP_SPEED);

  // Throttle, brake, reverse. Pushing the pedal while rolling backwards
  // gets a stronger shove, so a spun car recovers quickly.
  const fx = Math.cos(ride.heading), fy = Math.sin(ride.heading);
  const along = ride.vx * fx + ride.vy * fy;
  if (pad.up) {
    const power = ride.accel * (along < 0 ? 1.6 : 1);
    ride.vx += fx * power * dt; ride.vy += fy * power * dt;
  }
  if (pad.down) {
    if (along > 12) { ride.vx -= fx * PLAYER_BRAKE * dt; ride.vy -= fy * PLAYER_BRAKE * dt; }
    else { ride.vx -= fx * PLAYER_REVERSE * dt; ride.vy -= fy * PLAYER_REVERSE * dt; }
  }
  if (!pad.up && !pad.down) { const coast = 0.55; ride.vx -= ride.vx * coast * dt; ride.vy -= ride.vy * coast * dt; }

  // Steering bites harder at low speed and softens near the top end;
  // reversing flips the steering sense, as it should.
  const speed = speedOf(ride);
  const bite = clamp(speed / 130, 0.25, 1) * (along < -5 ? -1 : 1);
  const dir = (pad.left ? -1 : 0) + (pad.right ? 1 : 0);
  const rate = PLAYER_STEER * ride.steer * bite * (1 - clamp(speed / (top * 1.6), 0, 0.45));
  ride.heading += dir * rate * dt;

  // Drift: Space plus steering, at speed, on the road. The slide charges
  // a boost meter; letting go with a decent charge fires a short burst.
  const sliding = pad.drift && dir !== 0 && speed > 170 && tarmac;
  ride.drifting = sliding;
  if (sliding) { // charging
    ride.driftTime += dt;
    ride.heading += dir * 0.9 * dt;
    ride.boost = Math.min(1, ride.boost + dt * 0.55);
  } else if (ride.driftTime > 0.45 && ride.boost > 0.25) {
    ride.boostTime = 0.55 + ride.boost * 0.5;
    ride.boost = 0;
  } else { ride.boost = Math.max(0, ride.boost - dt * 1.4); }
  if (ride.driftTime > 0 && !sliding) ride.driftTime = 0;
  if (ride.boostTime > 0) {
    ride.boostTime -= dt;
    ride.vx += fx * DRIFT_BOOST * dt; ride.vy += fy * DRIFT_BOOST * dt;
  }

  // Grip eases the velocity vector toward the heading. A slide loosens it;
  // grass loosens it further and scrubs speed on top.
  const grip = ride.grip * (sliding ? 0.45 : 1) * (tarmac ? 1 : 0.55);
  const wantVx = fx * along, wantVy = fy * along;
  const mix = 1 - Math.exp(-grip * dt);
  ride.vx = lerp(ride.vx, wantVx, mix);
  ride.vy = lerp(ride.vy, wantVy, mix);

  if (!tarmac) {
    ride.vx -= ride.vx * GRASS_DRAG * dt; ride.vy -= ride.vy * GRASS_DRAG * dt;
  }

  // Speed ceiling, then move, then ask the track where the car ended up.
  const now = speedOf(ride);
  const ceiling = cap + (ride.boostTime > 0 ? DRIFT_BOOST * 0.4 : 0);
  if (now > ceiling) { ride.vx *= ceiling / now; ride.vy *= ceiling / now; }
  ride.x += ride.vx * dt; ride.y += ride.vy * dt;
  ride.speed = speedOf(ride);

  const where = track.locate(ride.x, ride.y, ride.trackIndex);
  ride.trackIndex = where.index;
  const prevDist = ride.trackDistance;
  ride.trackDistance = where.distance;
  ride.lateral = where.lateral;
  const wasOff = ride.offRoad;
  ride.offRoad = where.offRoad;
  if (ride.offRoad && !wasOff) ride.scrape = Math.max(ride.scrape, 0.4);
  if (ride.offRoad && ride.speed > 240) ride.smoke = Math.min(1, ride.smoke + dt * 2);
  else ride.smoke = Math.max(0, ride.smoke - dt * 3);
  if (ride.drifting) ride.smoke = Math.min(1, ride.smoke + dt * 2.5);

  // Forward progress along the centreline, with the lap wrap handled so
  // a car crossing the line does not look like it teleported backwards.
  let delta = where.distance - prevDist;
  if (delta > track.length / 2) delta -= track.length;
  if (delta < -track.length / 2) delta += track.length;
  if (delta > -40) ride.progress += delta;
  return ride;
}

// A gentle bumper-car push when two cars overlap, plus a shove to velocity.
export function collideCars(first, second) {
  const dx = second.x - first.x, dy = second.y - first.y, gap = Math.hypot(dx, dy);
  const minGap = 44; if (gap >= minGap || gap < 0.01) return;
  const nx = dx / gap, ny = dy / gap, overlap = (minGap - gap) / 2;
  first.x -= nx * overlap; first.y -= ny * overlap;
  second.x += nx * overlap; second.y += ny * overlap;
  const shove = 60; first.vx -= nx * shove; first.vy -= ny * shove;
  second.vx += nx * shove; second.vy += ny * shove;
}

// The renderer asks this every frame: is the car scraping the outside wall?
export function scrapeSparks(ride) {
  return ride.scrape > 0;
}

export { PLAYER_ACCEL }; // re-exported
