// Apex Ember GP — the game itself: title screen (pick a track, pick a car),
// lights, three laps against Nova, Kip and Rook, then the results.
// This module owns the loop: fixed steps, input, sound, rendering,
// and the staged screenshot scenes behind ?shot=.

import { STEP, VIEW_H, VIEW_W, mulberry32 } from './config.js';
import { TRACKS, Track } from './track.js';
import { collideCars, makeCar, stepCar } from './physics.js';
import { makeRace, racePosition, stepRace } from './race.js';
import { DRIVERS, PLAYER_CARS, driveRival, rivalSpec } from './ai.js';
import { Renderer } from './render.js'; // canvas painter
import { Input } from './input.js'; // keys + pointer
import { SoundBank } from './audio.js'; // synth
import { stageShot, stepGame } from './shots.js'; // staged scenes

const canvas = document.getElementById('game'); canvas.width = VIEW_W; canvas.height = VIEW_H;

const query = new URLSearchParams(window.location.search);
const shotName = query.get('shot');
const seed = Number.parseInt(query.get('seed') || '20261202', 10) || 20261202;

const game = { // the whole state
  screen: 'title', titleT: 0, trackIndex: 0, carIndex: 0,
  trackDefs: TRACKS, carDefs: PLAYER_CARS, track: new Track(TRACKS[0]),
  race: null, renderer: new Renderer(canvas), input: new Input(canvas),
  sound: new SoundBank(), seed, paused: false, frozen: false,
  shotReady: false, hitAreas: null, resultsHit: null,
};

game.renderer.buildWorld(game.track); game.renderer.camX = 1350; game.renderer.camY = 850;

// One rival's input for one step: its own racing line, plus an occasional
// show-off slide from the most aggressive drivers.
function rivalInput(ride, idx) {
  const who = DRIVERS[idx - 1];
  const line = ((idx * 37) % 70) - 35;
  const front = game.race.cars[0].progress;
  const out = driveRival(ride, game.track, line, front, STEP);
  if (who.aggression > 0.85 && Math.random() < 0.02) out.drift = true;
  return out;
}
game.rivalInput = rivalInput; // rivals use it too

export function startRace() { // fresh grid
  game.track = new Track(TRACKS[game.trackIndex]); const pick = PLAYER_CARS[game.carIndex];
  const grid = [makeCar(pick, game.track.startPose(0))];
  DRIVERS.forEach((driver, i) => grid.push(makeCar(rivalSpec(driver, i), game.track.startPose(i + 1))));
  game.race = makeRace(game.track, grid);
  game.renderer.buildWorld(game.track); game.renderer.skids = []; game.renderer.particles = [];
  game.renderer.camX = grid[0].x; game.renderer.camY = grid[0].y; game.renderer.zoom = 0.95;
  game.screen = 'race'; game.paused = false;
}
game.startRace = startRace; // shots use it too

// One fixed step of the live race, plus the effects the step leaves behind:
// skid marks, smoke, sparks, camera shake, engine and skid sound.
function stepOnce() { // a single tick
  const r = game.race;
  if (!r) return;
  if (r.phase === 'countdown') {
    const was = r.lastCount;
    stepRace(r, STEP);
    if (r.lastCount !== was) game.sound.beep(r.lastCount <= 0); return;
  }
  if (r.phase !== 'racing') return;
  const ins = r.cars.map((ride, i) => (i === 0 ? game.input.pad() : rivalInput(ride, i)));
  stepGame(game, ins);
  const me = r.cars[0];
  if (me.drifting && me.speed > 150) game.renderer.addSkid(me);
  if (me.smoke > 0.25) game.renderer.addSmoke(me, me.drifting ? 2 : 1);
  if (me.scrape > 0) {
    game.renderer.addSparks(me); game.renderer.shake = Math.max(game.renderer.shake, 0.5);
    me.scrape = Math.max(0, me.scrape - STEP * 2);
  }
  for (const ride of r.cars) {
    if (ride !== me && ride.drifting && ride.speed > 150) game.renderer.addSkid(ride);
  }
  if (r.phase === 'results' && !r.fanfarePlayed) {
    r.fanfarePlayed = true; game.sound.fanfare();
  }
  game.sound.setEngine(Math.min(me.speed / 560, 1), me.drifting);
  game.sound.setSkid(me.drifting || (me.offRoad && me.speed > 240) ? 0.8 : 0);
}

// Clicks on the title screen pick a track, pick a car, or start the race;
// clicks on the results screen start the next race.
function handleClick(tap) {
  if (!tap) return;
  game.sound.unlock(); if (game.screen === 'title' && game.hitAreas) {
    const { startButton: go, trackCards: tracks, carCards: cars } = game.hitAreas;
    const hit = (a) => tap.x >= a.x && tap.x <= a.x + a.w && tap.y >= a.y && tap.y <= a.y + a.h;
    for (const slot of tracks) {
      if (hit(slot)) {
        game.trackIndex = slot.index;
        game.track = new Track(TRACKS[game.trackIndex]); game.renderer.buildWorld(game.track); return;
      }
    }
    for (const slot of cars) {
      if (hit(slot)) { game.carIndex = slot.index; return; }
    }
    if (hit(go)) startRace(); return;
  }
  const onResults = game.screen === 'race' && game.race && game.race.phase === 'results' && game.resultsHit;
  if (onResults) {
    const retry = game.resultsHit.againButton;
    if (tap.x >= retry.x && tap.x <= retry.x + retry.w && tap.y >= retry.y && tap.y <= retry.y + retry.h) startRace();
  }
}

game.input.onKey = (k) => {
  game.sound.unlock(); if (k === 'enter' && game.screen === 'title') startRace();
  if (k === 'r' && game.screen === 'race') startRace();
  if (k === 'p' && game.screen === 'race' && game.race && game.race.phase === 'racing') game.paused = !game.paused;
  if (k === 'm') game.sound.toggleMute();
  if (k === 'escape' && game.screen === 'race' && game.race && game.race.phase === 'results') {
    game.screen = 'title'; game.race = null;
  }
};

let prev = performance.now();
let acc = 0;
function frame(t) {
  const step = Math.min((t - prev) / 1000, 0.1);
  prev = t;
  game.titleT += step; handleClick(game.input.consumeClick());

  const racing = game.screen === 'race' && game.race && !game.paused && !game.frozen;
  if (racing) {
    acc += step;
    let n = 0;
    while (acc >= STEP && n < 5) { stepOnce(); acc -= STEP; n += 1; }
    if (n >= 5) acc = 0;
  }

  const pointer = { x: game.input.mouseX, y: game.input.mouseY };
  if (game.screen === 'title') game.hitAreas = game.renderer.drawTitle(game, pointer);
  else if (game.race) {
    const me = game.race.cars[0];
    game.renderer.drawWorld(game.race, me, step);
    game.renderer.drawHud(game.race, me, PLAYER_CARS[game.carIndex]);
    if (game.race.phase === 'results') game.resultsHit = game.renderer.drawResults(game.race, pointer); if (game.paused) game.renderer.drawPaused();
  }
  if (!game.shotReady) game.shotReady = true; requestAnimationFrame(frame);
}

// Screenshot mode: stage the scene synchronously, then freeze the
// simulation, so the frame Playwright captures is exactly the staged one.
if (shotName) { // staged scene
  game.frozen = true; game.renderer.frozen = true; startRace();
  stageShot(shotName, game); if (shotName === 'start') { game.screen = 'title'; game.race = null; } else game.screen = 'race'; game.shotReady = true;
}

window.__game = game; // debug handle
window.__raceState = () => { // debug probe
  if (!game.race) {
    return { screen: game.screen, phase: 'title' };
  }
  const me = game.race.cars[0];
  return { screen: game.screen, phase: game.race.phase, lap: me.lap, speed: Math.round(me.speed), position: racePosition(game.race, me), elapsed: game.race.elapsed, finished: me.finished, track: TRACKS[game.trackIndex].name, car: PLAYER_CARS[game.carIndex].name };
};

requestAnimationFrame(frame); // start the loop
