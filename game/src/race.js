// Race state for Apex Ember GP: countdown, laps, checkpoints, positions and
// the results table. One file owns the rules of a race; physics owns motion.

import { RACE_LAPS, COUNTDOWN_SECONDS, MAX_RACE_SECONDS, STEP, formatTime } from './config.js';

export const CHECKPOINTS = [0.25, 0.5, 0.75];

export function makeRace(track, cars) {
  return {
    track,
    cars,
    phase: 'countdown',
    phaseT: 0,
    countdown: COUNTDOWN_SECONDS,
    elapsed: 0,
    lastCount: COUNTDOWN_SECONDS + 1,
    beeped: false,
    message: '',
    messageT: 0,
    results: [],
    winner: null,
    raceOver: false,
    playerLapFlash: 0,
  };
}

export function racePosition(race, car) {
  const score = (c) => (c.finished ? 1e9 - c.finishTime : (c.lap - 1) * race.track.length + c.trackDistance);
  const mine = score(car);
  let pos = 1;
  for (const other of race.cars) {
    if (other !== car && score(other) > mine) pos += 1;
  }
  return pos;
}

export function sortedByPosition(race) {
  const score = (c) => (c.finished ? 1e9 - c.finishTime : (c.lap - 1) * race.track.length + c.trackDistance);
  return [...race.cars].sort((a, b) => score(b) - score(a));
}

export function stepRace(race, dt) {
  race.phaseT += dt;
  if (race.phase === 'countdown') {
    const remaining = COUNTDOWN_SECONDS - race.phaseT;
    const count = Math.ceil(remaining);
    if (count !== race.lastCount) {
      race.lastCount = count;
      race.beeped = count <= 0;
    }
    if (remaining <= 0) {
      race.phase = 'racing';
      race.phaseT = 0;
      race.message = 'GO!';
      race.messageT = 1.1;
    }
    return;
  }
  if (race.phase !== 'racing') return;

  race.elapsed += dt;
  if (race.messageT > 0) race.messageT -= dt;
  if (race.playerLapFlash > 0) race.playerLapFlash -= dt;

  for (const car of race.cars) {
    if (car.finished) continue;
    // Checkpoints in order, then the line: a lap only counts if the whole
    // circuit was driven, so cutting across the infield never pays.
    const frac = car.trackDistance / race.track.length;
    const nextCp = CHECKPOINTS[car.checkpoints];
    if (nextCp !== undefined && frac >= nextCp - 0.02 && frac < nextCp + 0.25) {
      car.checkpoints += 1;
    }
    if (car.checkpoints >= CHECKPOINTS.length && frac < 0.04) {
      car.checkpoints = 0;
      const lapTime = race.elapsed - car.lapStart;
      car.lastLap = lapTime;
      car.finishedLapTimes.push(lapTime);
      if (lapTime < car.bestLap) car.bestLap = lapTime;
      car.lap += 1;
      car.lapStart = race.elapsed;
      if (car === race.cars[0]) race.playerLapFlash = 1.4;
      if (car.lap > RACE_LAPS) {
        car.finished = true;
        car.finishTime = race.elapsed;
        race.results.push(car);
        if (!race.winner) race.winner = car;
      }
    }
    // Safety: a car spun backwards past the line does not un-lap itself.
    if (car.lap < 1) car.lap = 1;
  }

  const player = race.cars[0];
  const allDone = race.cars.every((c) => c.finished);
  if (player.finished || allDone || race.elapsed > MAX_RACE_SECONDS) {
    race.phase = 'results';
    race.phaseT = 0;
    race.raceOver = true;
    // Stragglers get a finish time from the distance they still had to cover
    // at a plausible pace, so the table stays honest: a rival 200 m back
    // finishes about a second behind, not half a minute.
    for (const car of race.cars) {
      if (!car.finished) {
        car.finished = true;
        const remaining = RACE_LAPS * race.track.length - car.progress;
        car.finishTime = race.elapsed + Math.max(0, remaining) / 380;
        race.results.push(car);
      }
    }
    race.results.sort((a, b) => a.finishTime - b.finishTime);
  }
}

export function resultRows(race) {
  return race.results.map((car, i) => ({
    position: i + 1,
    name: car.name,
    color: car.color,
    number: car.number,
    total: formatTime(car.finishTime),
    best: formatTime(car.bestLap),
    isPlayer: car === race.cars[0],
  }));
}

export { formatTime, STEP };
