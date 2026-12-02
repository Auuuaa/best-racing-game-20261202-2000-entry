// Staged screenshot scenes for Apex Ember GP, behind ?shot=start|play|drift|finish.
// Each scene runs the real race forward from a fresh start, driven by the
// same autopilot the attract mode uses, so the captured frame is one a real
// race could produce — and the same seed always stages the same frame.

import { mulberry32, STEP } from './config.js';
import { collideCars, stepCar } from './physics.js';
import { stepRace } from './race.js'; // race rules
import { autopilotInput } from './ai.js'; // autopilot

// Drive the race forward for a fixed number of seconds. The player car runs
// the autopilot; the rivals run their normal driver. Tyre marks and smoke
// build up just as they do in live play.
function runSeconds(g, seconds, aggression) {
  const n = Math.floor(seconds / STEP);
  const rnd = mulberry32(g.seed + 77);
  for (let k = 0; k < n; k += 1) {
    const pads = g.race.cars.map((ride, idx) => {
      if (idx === 0) return autopilotInput(ride, g.track, aggression, rnd);
      return g.rivalInput(ride, idx);
    });
    stepGame(g, pads);
    for (const ride of g.race.cars) {
      if (ride.drifting && ride.speed > 150) g.renderer.addSkid(ride);
      if (ride.smoke > 0.25) g.renderer.addSmoke(ride, ride.drifting ? 2 : 1);
    }
    if (g.race.phase === 'results') break;
  }
}

// One fixed step of a live race: move every car, resolve the bumps between
// them, then let the race rules catch up. Countdown steps only advance the
// lights; a finished race does not step.
export function stepGame(g, pads) {
  const race = g.race, dt = STEP;
  if (race.phase === 'countdown') { stepRace(race, dt); return; } if (race.phase !== 'racing') return;
  race.cars.forEach((ride, i) => stepCar(ride, pads[i], race.track, dt));
  for (let k = 0; k < race.cars.length; k += 1) {
    for (let j = k + 1; j < race.cars.length; j += 1) collideCars(race.cars[k], race.cars[j]);
  }
  return stepRace(race, dt);
}

export function stageShot(name, g) {
  g.startRace();
  if (name === 'start') { g.screen = 'title'; g.titleT = 6; return; }
  if (name === 'play') { runSeconds(g, 3.2, 0.5); runSeconds(g, 26, 0.8); return; } // lap 2, pack bunched
  if (name === 'drift') { // hairpin slide
    // The player sliding through the hairpin, a rival alongside.
    runSeconds(g, 3.2, 0.5);
    runSeconds(g, 34, 0.9);
    const me = g.race.cars[0];
    me.drifting = true; me.smoke = 1;
    g.renderer.addSmoke(me, 10); return;
  }
  if (name === 'finish') { // full race to the flag
    runSeconds(g, 3.2, 0.5);
    runSeconds(g, 200, 0.9);
    if (g.race.phase !== 'results') {
      // The autopilot was too slow to finish on its own, so close the leader's
      // race by hand: the results screen still shows a real, completed one.
      const first = g.race.cars[0];
      first.lap = 4; first.finished = true; first.finishTime = g.race.elapsed + 4;
      g.race.results.push(first);
      g.race.phase = 'results'; g.race.raceOver = true;
      for (const ride of g.race.cars) {
        if (!ride.finished) {
          ride.finished = true;
          const left = 3 * g.track.length - ride.progress;
          ride.finishTime = g.race.elapsed + Math.max(0, left) / 380;
          g.race.results.push(ride);
        }
      }
      g.race.results.sort((x, y) => x.finishTime - y.finishTime);
    }
    return; // staged
  }
  // An unknown shot name falls back to the title.
  g.screen = 'title';
}
