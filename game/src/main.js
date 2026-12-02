// Apex Ember GP — the game itself. Title screen (pick a track, pick a car),
// lights, three laps against Nova, Kip and Rook, then the results table.
// This file owns the loop: fixed steps, input, sound, rendering, and the
// deterministic screenshot scenes behind ?shot=.

import { VIEW_W, VIEW_H, STEP, mulberry32 } from './config.js';
import { Track, TRACKS } from './track.js';
import { makeCar, stepCar, collideCars } from './physics.js';
import { makeRace, stepRace, racePosition } from './race.js';
import { DRIVERS, PLAYER_CARS, rivalSpec, driveRival } from './ai.js';
import { Renderer } from './render.js';
import { Input } from './input.js';
import { SoundBank } from './audio.js';
import { stageShot, stepGame } from './shots.js';

const canvas = document.getElementById('game');
canvas.width = VIEW_W;
canvas.height = VIEW_H;

const params = new URLSearchParams(window.location.search);
const shotName = params.get('shot');
const seed = Number.parseInt(params.get('seed') || '20261202', 10) || 20261202;

const game = {
  screen: 'title',
  titleT: 0,
  trackIndex: 0,
  carIndex: 0,
  trackDefs: TRACKS,
  carDefs: PLAYER_CARS,
  track: new Track(TRACKS[0]),
  race: null,
  renderer: new Renderer(canvas),
  input: new Input(canvas),
  sound: new SoundBank(),
  seed,
  paused: false,
  frozen: false,
  shotReady: false,
  hitAreas: null,
  resultsHit: null,
};

game.renderer.buildWorld(game.track);
game.renderer.camX = 1350;
game.renderer.camY = 850;

// One rival's input for one step: its own racing line, plus the occasional
// show-off slide from the most aggressive drivers.
function rivalInput(car, idx) {
  const driver = DRIVERS[idx - 1];
  const offset = ((idx * 37) % 70) - 35;
  const playerProgress = game.race.cars[0].progress;
  const input = driveRival(car, game.track, offset, playerProgress, STEP);
  if (driver.aggression > 0.85 && Math.random() < 0.02) input.drift = true;
  return input;
}
game.rivalInput = rivalInput;

export function startRace() {
  game.track = new Track(TRACKS[game.trackIndex]);
  const playerSpec = PLAYER_CARS[game.carIndex];
  const cars = [makeCar(playerSpec, game.track.startPose(0))];
  DRIVERS.forEach((driver, i) => {
    cars.push(makeCar(rivalSpec(driver, i), game.track.startPose(i + 1)));
  });
  game.race = makeRace(game.track, cars);
  game.renderer.buildWorld(game.track);
  game.renderer.skids = [];
  game.renderer.particles = [];
  game.renderer.camX = cars[0].x;
  game.renderer.camY = cars[0].y;
  game.renderer.zoom = 0.95;
  game.screen = 'race';
  game.paused = false;
}
game.startRace = startRace;

// One fixed step of the live race, including the effects the step leaves
// behind: skid marks, smoke, sparks, camera shake, engine and skid sound.
function stepOnce() {
  const race = game.race;
  if (!race) return;
  if (race.phase === 'countdown') {
    const before = race.lastCount;
    stepRace(race, STEP);
    if (race.lastCount !== before) {
      game.sound.beep(race.lastCount <= 0);
    }
    return;
  }
  if (race.phase !== 'racing') return;
  const inputs = race.cars.map((car, i) => (i === 0 ? game.input.pad() : rivalInput(car, i)));
  stepGame(game, inputs);
  const player = race.cars[0];
  if (player.drifting && player.speed > 150) game.renderer.addSkid(player);
  if (player.smoke > 0.25) game.renderer.addSmoke(player, player.drifting ? 2 : 1);
  if (player.scrape > 0) {
    game.renderer.addSparks(player);
    game.renderer.shake = Math.max(game.renderer.shake, 0.5);
    player.scrape = Math.max(0, player.scrape - STEP * 2);
  }
  for (const car of race.cars) {
    if (car !== player && car.drifting && car.speed > 150) game.renderer.addSkid(car);
  }
  if (race.phase === 'results' && !race.fanfarePlayed) {
    race.fanfarePlayed = true;
    game.sound.fanfare();
  }
  game.sound.setEngine(Math.min(player.speed / 560, 1), player.drifting);
  game.sound.setSkid(player.drifting || (player.offRoad && player.speed > 240) ? 0.8 : 0);
}

// Clicks on the title screen pick a track, pick a car, or start the race;
// on the results screen they race again.
function handleClick(click) {
  if (!click) return;
  game.sound.unlock();
  if (game.screen === 'title' && game.hitAreas) {
    const { startButton, trackCards, carCards } = game.hitAreas;
    const inside = (area) => click.x >= area.x && click.x <= area.x + area.w && click.y >= area.y && click.y <= area.y + area.h;
    for (const card of trackCards) {
      if (inside(card)) {
        game.trackIndex = card.index;
        game.track = new Track(TRACKS[game.trackIndex]);
        game.renderer.buildWorld(game.track);
        return;
      }
    }
    for (const card of carCards) {
      if (inside(card)) {
        game.carIndex = card.index;
        return;
      }
    }
    if (inside(startButton)) startRace();
    return;
  }
  if (game.screen === 'race' && game.race && game.race.phase === 'results' && game.resultsHit) {
    const again = game.resultsHit.againButton;
    if (click.x >= again.x && click.x <= again.x + again.w && click.y >= again.y && click.y <= again.y + again.h) {
      startRace();
    }
  }
}

game.input.onKey = (key) => {
  game.sound.unlock();
  if (key === 'enter' && game.screen === 'title') startRace();
  if (key === 'r' && game.screen === 'race') startRace();
  if (key === 'p' && game.screen === 'race' && game.race && game.race.phase === 'racing') game.paused = !game.paused;
  if (key === 'm') game.sound.toggleMute();
  if (key === 'escape' && game.screen === 'race' && game.race && game.race.phase === 'results') {
    game.screen = 'title';
    game.race = null;
  }
};

let last = performance.now();
let accumulator = 0;
function frame(now) {
  const dt = Math.min((now - last) / 1000, 0.1);
  last = now;
  game.titleT += dt;

  handleClick(game.input.consumeClick());

  if (game.screen === 'race' && game.race && !game.paused && !game.frozen) {
    accumulator += dt;
    let guard = 0;
    while (accumulator >= STEP && guard < 5) {
      stepOnce();
      accumulator -= STEP;
      guard += 1;
    }
    if (guard >= 5) accumulator = 0;
  }

  const mouse = { x: game.input.mouseX, y: game.input.mouseY };
  if (game.screen === 'title') {
    game.hitAreas = game.renderer.drawTitle(game, mouse);
  } else if (game.race) {
    const player = game.race.cars[0];
    game.renderer.drawWorld(game.race, player, dt);
    game.renderer.drawHud(game.race, player, PLAYER_CARS[game.carIndex]);
    if (game.race.phase === 'results') {
      game.resultsHit = game.renderer.drawResults(game.race, mouse);
    }
    if (game.paused) game.renderer.drawPaused();
  }
  if (!game.shotReady) game.shotReady = true;
  requestAnimationFrame(frame);
}

// Screenshot mode: stage the scene synchronously, then freeze the
// simulation so the frame Playwright captures is exactly the staged one.
if (shotName) {
  game.frozen = true;
  game.renderer.frozen = true;
  startRace();
  stageShot(shotName, game);
  if (shotName === 'start') {
    game.screen = 'title';
    game.race = null;
  } else {
    game.screen = 'race';
  }
  game.shotReady = true;
}

window.__game = game;
window.__raceState = () => {
  if (!game.race) return { screen: game.screen, phase: 'title' };
  const player = game.race.cars[0];
  return {
    screen: game.screen,
    phase: game.race.phase,
    lap: player.lap,
    speed: Math.round(player.speed),
    position: racePosition(game.race, player),
    elapsed: game.race.elapsed,
    finished: player.finished,
    track: TRACKS[game.trackIndex].name,
    car: PLAYER_CARS[game.carIndex].name,
  };
};

requestAnimationFrame(frame);
