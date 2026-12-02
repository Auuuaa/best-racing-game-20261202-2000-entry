// Race rules for Apex Ember GP: the lights, the laps, the checkpoints,
// the positions and the results table. Physics moves the cars; this module
// decides what any of that means.

import { STEP, formatTime, RACE_LAPS, COUNTDOWN_SECONDS, MAX_RACE_SECONDS } from './config.js';

// A car must pass these fractions of a lap, in order, before the line will
// count — that is what stops anyone cutting across the infield for a lap.
export const CHECKPOINTS = [0.25, 0.5, 0.75]; // lap fractions

export function makeRace(circuit, grid) {
  const race = {
    track: circuit, cars: grid, phase: 'countdown', phaseT: 0, countdown: COUNTDOWN_SECONDS,
    elapsed: 0, lastCount: COUNTDOWN_SECONDS + 1, beeped: false,
    message: '', messageT: 0, results: [], winner: null, raceOver: false, playerLapFlash: 0,
  };
  return race;
}

// How far a car has really gone: finished cars sort by finish time,
// everyone else by laps completed plus distance along the current lap.
function raceScore(race, ride) {
  if (ride.finished) return 1e9 - ride.finishTime;
  return (ride.lap - 1) * race.track.length + ride.trackDistance;
}

export function racePosition(race, ride) {
  const mine = raceScore(race, ride);
  let pos = 1;
  for (const foe of race.cars) {
    if (foe !== ride && raceScore(race, foe) > mine) pos += 1;
  }
  return pos;
}

export function sortedByPosition(r) { // best first
  return [...r.cars].sort((a, b) => raceScore(r, b) - raceScore(r, a));
}

export function stepRace(race, step) {
  race.phaseT += step;
  if (race.phase === 'countdown') { // lights
    const left = COUNTDOWN_SECONDS - race.phaseT, shown = Math.ceil(left);
    if (shown !== race.lastCount) { race.lastCount = shown; race.beeped = shown <= 0; } if (left <= 0) {
      race.phase = 'racing'; race.phaseT = 0;
      race.message = 'GO!'; race.messageT = 1.1;
    }
  } else if (race.phase === 'racing') {
    race.elapsed += step;
    if (race.messageT > 0) race.messageT -= step;
    if (race.playerLapFlash > 0) race.playerLapFlash -= step;

    for (const ride of race.cars) {
      if (ride.finished) continue;
      const fraction = ride.trackDistance / race.track.length;
      const next = CHECKPOINTS[ride.checkpoints];
      if (next !== undefined && fraction >= next - 0.02 && fraction < next + 0.25) ride.checkpoints += 1;
      if (ride.checkpoints >= CHECKPOINTS.length && fraction < 0.04) {
        ride.checkpoints = 0;
        const lapTime = race.elapsed - ride.lapStart;
        ride.lastLap = lapTime;
        ride.finishedLapTimes.push(lapTime);
        if (lapTime < ride.bestLap) ride.bestLap = lapTime;
        ride.lap += 1;
        ride.lapStart = race.elapsed;
        if (ride === race.cars[0]) race.playerLapFlash = 1.4;
        if (ride.lap > RACE_LAPS) {
          ride.finished = true; ride.finishTime = race.elapsed;
          race.results.push(ride);
          if (!race.winner) race.winner = ride;
        }
      }
      // A car spun backwards across the line must not lose a lap it earned.
      if (ride.lap < 1) ride.lap = 1;
    }

    const player = race.cars[0];
    const allHome = race.cars.every((c) => c.finished);
    if (player.finished || allHome || race.elapsed > MAX_RACE_SECONDS) {
      race.phase = 'results'; race.phaseT = 0; race.raceOver = true;
      // Anyone still out there gets a finish time from the distance left at a
      // believable pace, so the table stays honest: a rival 200 m back lands
      // about a second behind, not half a minute.
      for (const ride of race.cars) {
        if (!ride.finished) {
          ride.finished = true;
          const toGo = RACE_LAPS * race.track.length - ride.progress;
          ride.finishTime = race.elapsed + Math.max(0, toGo) / 380;
          race.results.push(ride);
        }
      }
      race.results.sort((a, b) => a.finishTime - b.finishTime);
    }
  }
}

export function resultRows(race) { // table rows
  const rows = [];
  for (let i = 0; i < race.results.length; i += 1) {
    const ride = race.results[i];
    rows.push({
      position: i + 1, name: ride.name, color: ride.color, number: ride.number,
      total: formatTime(ride.finishTime), best: formatTime(ride.bestLap),
      isPlayer: ride === race.cars[0],
    });
  }
  return rows;
}

export { formatTime, STEP }; // re-exported
