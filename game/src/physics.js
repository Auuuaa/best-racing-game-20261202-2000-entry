// Motion for Apex Ember GP — arcade handling with a working drift.
// Each car carries a heading and a velocity vector. Grip drags the velocity
// back toward the heading; holding a slide loosens that grip; grass drags
// the whole car down and caps its speed.

import {
  PLAYER_ACCEL, PLAYER_BRAKE, PLAYER_REVERSE, PLAYER_STEER,
  GRASS_TOP_SPEED, GRASS_DRAG, DRIFT_BOOST, clamp, angleDiff, lerp,
} from './config.js';

export function makeCar(spec, pose) {
  return {
    name: spec.name,
    color: spec.color,
    dark: spec.dark,
    number: spec.number,
    topSpeed: spec.topSpeed,
    accel: spec.accel,
    grip: spec.grip,
    steer: spec.steer,
    x: pose.x,
    y: pose.y,
    heading: pose.heading,
    vx: 0,
    vy: 0,
    speed: 0,
    trackIndex: 0,
    trackDistance: pose.distance,
    lateral: 0,
    offRoad: false,
    lap: 1,
    lapStart: 0,
    progress: 0,
    checkpoints: 0,
    finished: false,
    finishTime: 0,
    bestLap: Infinity,
    lastLap: 0,
    drifting: false,
    driftTime: 0,
    boost: 0,
    boostTime: 0,
    smoke: 0,
    scrape: 0,
    finishedLapTimes: [],
  };
}

export function speedOf(car) {
  return Math.hypot(car.vx, car.vy);
}

export function stepCar(car, input, track, dt) {
  const boostedTop = car.topSpeed * (car.boostTime > 0 ? 1.12 : 1);
  const onTarmac = !car.offRoad;
  const speedCap = onTarmac ? boostedTop : Math.min(boostedTop, GRASS_TOP_SPEED);

  // Throttle, brake, reverse. Pushing the pedal from a standstill backwards
  // gets a stronger shove, so a spun car recovers quickly.
  const fwdX = Math.cos(car.heading);
  const fwdY = Math.sin(car.heading);
  const forwardSpeed = car.vx * fwdX + car.vy * fwdY;
  if (input.up) {
    const power = car.accel * (forwardSpeed < 0 ? 1.6 : 1);
    car.vx += fwdX * power * dt;
    car.vy += fwdY * power * dt;
  }
  if (input.down) {
    if (forwardSpeed > 12) {
      car.vx -= fwdX * PLAYER_BRAKE * dt;
      car.vy -= fwdY * PLAYER_BRAKE * dt;
    } else {
      car.vx -= fwdX * PLAYER_REVERSE * dt;
      car.vy -= fwdY * PLAYER_REVERSE * dt;
    }
  }
  if (!input.up && !input.down) {
    const coast = 0.55;
    car.vx -= car.vx * coast * dt;
    car.vy -= car.vy * coast * dt;
  }

  // Steering bites harder at low speed and softens near the top end.
  // Reversing flips the steering sense, as it should.
  const speed = speedOf(car);
  const authority = clamp(speed / 130, 0.25, 1) * (forwardSpeed < -5 ? -1 : 1);
  const steerDir = (input.left ? -1 : 0) + (input.right ? 1 : 0);
  const turnRate = PLAYER_STEER * car.steer * authority * (1 - clamp(speed / (boostedTop * 1.6), 0, 0.45));
  car.heading += steerDir * turnRate * dt;

  // Drift: Space plus steering, at speed, on the road. The slide charges a
  // boost meter; letting go with a decent charge fires a short burst.
  const sliding = input.drift && steerDir !== 0 && speed > 170 && onTarmac;
  car.drifting = sliding;
  if (sliding) {
    car.driftTime += dt;
    car.heading += steerDir * 0.9 * dt;
    car.boost = Math.min(1, car.boost + dt * 0.55);
  } else if (car.driftTime > 0.45 && car.boost > 0.25) {
    car.boostTime = 0.55 + car.boost * 0.5;
    car.boost = 0;
  } else {
    car.boost = Math.max(0, car.boost - dt * 1.4);
  }
  if (car.driftTime > 0 && !sliding) car.driftTime = 0;
  if (car.boostTime > 0) {
    car.boostTime -= dt;
    car.vx += fwdX * DRIFT_BOOST * dt;
    car.vy += fwdY * DRIFT_BOOST * dt;
  }

  // Grip eases the velocity vector toward the heading. A slide loosens it,
  // grass loosens it further and scrubs speed on top.
  const gripNow = car.grip * (sliding ? 0.45 : 1) * (onTarmac ? 1 : 0.55);
  const aimVx = fwdX * forwardSpeed;
  const aimVy = fwdY * forwardSpeed;
  const blend = 1 - Math.exp(-gripNow * dt);
  car.vx = lerp(car.vx, aimVx, blend);
  car.vy = lerp(car.vy, aimVy, blend);

  if (!onTarmac) {
    car.vx -= car.vx * GRASS_DRAG * dt;
    car.vy -= car.vy * GRASS_DRAG * dt;
  }

  // Speed ceiling, then move, then re-ask the track where the car ended up.
  const nowSpeed = speedOf(car);
  const ceiling = speedCap + (car.boostTime > 0 ? DRIFT_BOOST * 0.4 : 0);
  if (nowSpeed > ceiling) {
    car.vx *= ceiling / nowSpeed;
    car.vy *= ceiling / nowSpeed;
  }
  car.x += car.vx * dt;
  car.y += car.vy * dt;
  car.speed = speedOf(car);

  const where = track.locate(car.x, car.y, car.trackIndex);
  car.trackIndex = where.index;
  const previousDistance = car.trackDistance;
  car.trackDistance = where.distance;
  car.lateral = where.lateral;
  const wasOff = car.offRoad;
  car.offRoad = where.offRoad;
  if (car.offRoad && !wasOff) car.scrape = Math.max(car.scrape, 0.4);
  if (car.offRoad && car.speed > 240) car.smoke = Math.min(1, car.smoke + dt * 2);
  else car.smoke = Math.max(0, car.smoke - dt * 3);
  if (car.drifting) car.smoke = Math.min(1, car.smoke + dt * 2.5);

  // Forward progress along the centreline, with the lap wrap handled so a
  // car crossing the line does not look like it teleported backwards.
  let moved = where.distance - previousDistance;
  if (moved > track.length / 2) moved -= track.length;
  if (moved < -track.length / 2) moved += track.length;
  if (moved > -40) car.progress += moved;
  return car;
}

// A gentle bumper-car push when two cars overlap, plus a velocity shove.
export function collideCars(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const gap = Math.hypot(dx, dy);
  const minGap = 44;
  if (gap >= minGap || gap < 0.01) return;
  const nx = dx / gap;
  const ny = dy / gap;
  const overlap = (minGap - gap) / 2;
  a.x -= nx * overlap;
  a.y -= ny * overlap;
  b.x += nx * overlap;
  b.y += ny * overlap;
  const shove = 60;
  a.vx -= nx * shove;
  a.vy -= ny * shove;
  b.vx += nx * shove;
  b.vy += ny * shove;
}

// The renderer asks this each frame: is the car scraping the outside wall?
export function scrapeSparks(car) {
  return car.scrape > 0;
}

export { PLAYER_ACCEL };
