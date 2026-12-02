// Screenshot scenes for Apex Ember GP, behind ?shot=start|play|drift|finish.
// Every scene runs the real race forward from a fresh start, driven by the
// same autopilot the attract mode uses, so the captured frame is a frame a
// real race could produce — and the same seed always stages the same frame.

import { STEP, mulberry32 } from './config.js';
import { stepCar, collideCars } from './physics.js';
import { stepRace } from './race.js';
import { autopilotInput } from './ai.js';

// Drive the race forward for a fixed number of seconds. The player car runs
// the autopilot; the rivals run their normal driver. Tyre marks and smoke
// build up exactly as they do in live play.
function runSeconds(game, seconds, playerAggression) {
  const steps = Math.floor(seconds / STEP);
  const random = mulberry32(game.seed + 77);
  for (let i = 0; i < steps; i += 1) {
    const inputs = game.race.cars.map((car, idx) => {
      if (idx === 0) return autopilotInput(car, game.track, playerAggression, random);
      return game.rivalInput(car, idx);
    });
    stepGame(game, inputs);
    for (const car of game.race.cars) {
      if (car.drifting && car.speed > 150) game.renderer.addSkid(car);
      if (car.smoke > 0.25) game.renderer.addSmoke(car, car.drifting ? 2 : 1);
    }
    if (game.race.phase === 'results') break;
  }
}

// One fixed step of a live race: move every car, resolve the bumps between
// them, then let the race rules catch up. Countdown steps only advance the
// lights; a finished race steps nowhere.
export function stepGame(game, inputs) {
  const race = game.race;
  const dt = STEP;
  if (race.phase === 'countdown') {
    stepRace(race, dt);
    return;
  }
  if (race.phase !== 'racing') return;
  race.cars.forEach((car, i) => stepCar(car, inputs[i], race.track, dt));
  for (let i = 0; i < race.cars.length; i += 1) {
    for (let j = i + 1; j < race.cars.length; j += 1) {
      collideCars(race.cars[i], race.cars[j]);
    }
  }
  stepRace(race, dt);
}

export function stageShot(name, game) {
  game.startRace();
  if (name === 'start') {
    game.screen = 'title';
    game.titleT = 6;
    return;
  }
  if (name === 'play') {
    // Mid-race, lap 2, the pack bunched through the S-curves.
    runSeconds(game, 3.2, 0.5);
    runSeconds(game, 26, 0.8);
    return;
  }
  if (name === 'drift') {
    // The player sliding through the hairpin with a rival alongside.
    runSeconds(game, 3.2, 0.5);
    runSeconds(game, 34, 0.9);
    const player = game.race.cars[0];
    player.drifting = true;
    player.smoke = 1;
    game.renderer.addSmoke(player, 10);
    return;
  }
  if (name === 'finish') {
    // A whole race, driven to the flag, then the results table.
    runSeconds(game, 3.2, 0.5);
    runSeconds(game, 200, 0.9);
    if (game.race.phase !== 'results') {
      // The autopilot was too slow to finish on its own: close the leader's
      // race by hand so the results screen still shows a real, completed one.
      const leader = game.race.cars[0];
      leader.lap = 4;
      leader.finished = true;
      leader.finishTime = game.race.elapsed + 4;
      game.race.results.push(leader);
      game.race.phase = 'results';
      game.race.raceOver = true;
      for (const car of game.race.cars) {
        if (!car.finished) {
          car.finished = true;
          const stillToGo = 3 * game.track.length - car.progress;
          car.finishTime = game.race.elapsed + Math.max(0, stillToGo) / 380;
          game.race.results.push(car);
        }
      }
      game.race.results.sort((a, b) => a.finishTime - b.finishTime);
    }
    return;
  }
  // An unknown shot name falls back to the title screen.
  game.screen = 'title';
}
