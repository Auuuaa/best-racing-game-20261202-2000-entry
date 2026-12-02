// Car physics for Apex Ember GP: arcade handling with a real drift model.
// A car has a heading and a velocity vector; grip pulls the velocity toward
// the heading, drifting loosens that pull, and grass drags everything down.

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
  const top = car.topSpeed * (car.boostTime > 0 ? 1.12 : 1);
  const onRoad = !car.offRoad;
  const roadTop = onRoad ? top : Math.min(top, GRASS_TOP_SPEED);

  // Throttle / brake / reverse.
  const fx = Math.cos(car.heading);
  const fy = Math.sin(car.heading);
  const forwardSpeed = car.vx * fx + car.vy * fy;
  if (input.up) {
    const a = car.accel * (forwardSpeed < 0 ? 1.6 : 1);
    car.vx += fx * a * dt;
    car.vy += fy * a * dt;
  }
  if (input.down) {
    if (forwardSpeed > 12) {
      car.vx -= fx * PLAYER_BRAKE * dt;
      car.vy -= fy * PLAYER_BRAKE * dt;
    } else {
      car.vx -= fx * PLAYER_REVERSE * dt;
      car.vy -= fy * PLAYER_REVERSE * dt;
    }
  }
  if (!input.up && !input.down) {
    const drag = 0.55;
    car.vx -= car.vx * drag * dt;
    car.vy -= car.vy * drag * dt;
  }

  // Steering: sharper when slow, gentler at speed; reversing flips it.
  const speed = speedOf(car);
  const steerAuthority = clamp(speed / 130, 0.25, 1) * (forwardSpeed < -5 ? -1 : 1);
  const steerInput = (input.left ? -1 : 0) + (input.right ? 1 : 0);
  const steerRate = PLAYER_STEER * car.steer * steerAuthority * (1 - clamp(speed / (top * 1.6), 0, 0.45));
  car.heading += steerInput * steerRate * dt;

  // Drift: hold Space while steering to slide, build charge, release for boost.
  const wantDrift = input.drift && steerInput !== 0 && speed > 170 && onRoad;
  car.drifting = wantDrift;
  if (wantDrift) {
    car.driftTime += dt;
    car.heading += steerInput * 0.9 * dt;
    car.boost = Math.min(1, car.boost + dt * 0.55);
  } else if (car.driftTime > 0.45 && car.boost > 0.25) {
    car.boostTime = 0.55 + car.boost * 0.5;
    car.boost = 0;
  } else {
    car.boost = Math.max(0, car.boost - dt * 1.4);
  }
  if (car.driftTime > 0 && !wantDrift) car.driftTime = 0;
  if (car.boostTime > 0) {
    car.boostTime -= dt;
    car.vx += fx * DRIFT_BOOST * dt;
    car.vy += fy * DRIFT_BOOST * dt;
  }

  // Grip: velocity eases toward the heading. Drifting loosens it (the slide),
  // grass loosens it more and drags the car down.
  const grip = car.grip * (wantDrift ? 0.45 : 1) * (onRoad ? 1 : 0.55);
  const targetVx = fx * forwardSpeed;
  const targetVy = fy * forwardSpeed;
  const k = 1 - Math.exp(-grip * dt);
  car.vx = lerp(car.vx, targetVx, k);
  car.vy = lerp(car.vy, targetVy, k);

  if (!onRoad) {
    car.vx -= car.vx * GRASS_DRAG * dt;
    car.vy -= car.vy * GRASS_DRAG * dt;
  }

  // Cap speed, integrate, then ask the track where we are.
  const capped = speedOf(car);
  const limit = roadTop + (car.boostTime > 0 ? DRIFT_BOOST * 0.4 : 0);
  if (capped > limit) {
    car.vx *= limit / capped;
    car.vy *= limit / capped;
  }
  car.x += car.vx * dt;
  car.y += car.vy * dt;
  car.speed = speedOf(car);

  const loc = track.locate(car.x, car.y, car.trackIndex);
  car.trackIndex = loc.index;
  const prevDistance = car.trackDistance;
  car.trackDistance = loc.distance;
  car.lateral = loc.lateral;
  const wasOffRoad = car.offRoad;
  car.offRoad = loc.offRoad;
  if (car.offRoad && !wasOffRoad) car.scrape = Math.max(car.scrape, 0.4);
  if (car.offRoad && car.speed > 240) car.smoke = Math.min(1, car.smoke + dt * 2);
  else car.smoke = Math.max(0, car.smoke - dt * 3);
  if (car.drifting) car.smoke = Math.min(1, car.smoke + dt * 2.5);

  // Track progress: forward motion along the centreline, robust at the wrap.
  let delta = loc.distance - prevDistance;
  if (delta > track.length / 2) delta -= track.length;
  if (delta < -track.length / 2) delta += track.length;
  if (delta > -40) car.progress += delta;
  return car;
}

// Soft bumper-car shove between two cars that overlap.
export function collideCars(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dist = Math.hypot(dx, dy);
  const min = 44;
  if (dist >= min || dist < 0.01) return;
  const nx = dx / dist;
  const ny = dy / dist;
  const overlap = (min - dist) / 2;
  a.x -= nx * overlap;
  a.y -= ny * overlap;
  b.x += nx * overlap;
  b.y += ny * overlap;
  const push = 60;
  a.vx -= nx * push;
  a.vy -= ny * push;
  b.vx += nx * push;
  b.vy += ny * push;
}

// The finish-line scrape: a car grinding the outside wall throws sparks.
export function scrapeSparks(car) {
  return car.scrape > 0;
}

export { PLAYER_ACCEL };
