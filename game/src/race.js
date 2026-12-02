// The rules of a race for Apex Ember GP: lights, laps, checkpoints,
// positions and the results table. Physics moves the cars; this file decides
// what any of it means.

import { RACE_LAPS, COUNTDOWN_SECONDS, MAX_RACE_SECONDS, STEP, formatTime } from './config.js';

// Fractions of a lap a car must pass, in order, before the line will count.
// That is what stops anyone cutting across the infield for a cheap lap.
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

// How far a car has really gone: finished cars sort by their finish time,
// everyone else by laps completed plus distance along the current lap.
function raceScore(race, car) {
  if (car.finished) return 1e9 - car.finishTime;
  return (car.lap - 1) * race.track.length + car.trackDistance;
}

export function racePosition(race, car) {
  const mine = raceScore(race, car);
  let place = 1;
  for (const other of race.cars) {
    if (other !== car && raceScore(race, other) > mine) place += 1;
  }
  return place;
}

export function sortedByPosition(race) {
  return [...race.cars].sort((a, b) => raceScore(race, b) - raceScore(race, a));
}

export function stepRace(race, dt) {
  race.phaseT += dt;
  if (race.phase === 'countdown') {
    const left = COUNTDOWN_SECONDS - race.phaseT;
    const shown = Math.ceil(left);
    if (shown !== race.lastCount) {
      race.lastCount = shown;
      race.beeped = shown <= 0;
    }
    if (left <= 0) {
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
    const fraction = car.trackDistance / race.track.length;
    const nextCheckpoint = CHECKPOINTS[car.checkpoints];
    if (nextCheckpoint !== undefined && fraction >= nextCheckpoint - 0.02 && fraction < nextCheckpoint + 0.25) {
      car.checkpoints += 1;
    }
    if (car.checkpoints >= CHECKPOINTS.length && fraction < 0.04) {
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
    // A car spun backwards across the line must not lose a lap it earned.
    if (car.lap < 1) car.lap = 1;
  }

  const player = race.cars[0];
  const everyoneHome = race.cars.every((c) => c.finished);
  if (player.finished || everyoneHome || race.elapsed > MAX_RACE_SECONDS) {
    race.phase = 'results';
    race.phaseT = 0;
    race.raceOver = true;
    // Anyone still out there gets a finish time from the distance left at a
    // believable pace, so the table stays honest: a rival 200 m back lands
    // about a second behind, not half a minute.
    for (const car of race.cars) {
      if (!car.finished) {
        car.finished = true;
        const stillToGo = RACE_LAPS * race.track.length - car.progress;
        car.finishTime = race.elapsed + Math.max(0, stillToGo) / 380;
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
