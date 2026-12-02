// Drawing for Apex Ember GP: world, cars, particles, HUD and menus.
// Everything is painted on canvas — there are no image assets. The still
// parts of a circuit (grass, road, kerbs, stands, trees) get painted once
// onto an offscreen canvas per track and blitted each frame; cars, smoke
// and the HUD are drawn live on top.

import { VIEW_W, VIEW_H, RACE_LAPS, KMH_PER_UNIT } from './config.js';
import { clamp, lerp, formatTime, mulberry32 } from './config.js';
import { racePosition, resultRows } from './race.js'; // positions + table

// A rounded-corner rectangle, stroked or filled by the caller.
function roundRect(c, x, y, w, h, r) {
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}

// Fill a rounded rectangle in one go: colour, path, fill.
function panel(c, x, y, w, h, r, color) {
  c.fillStyle = color;
  roundRect(c, x, y, w, h, r);
  c.fill();
}

// One line of text: font, colour and alignment set, then drawn.
function label(c, str, x, y, font, color, align) {
  c.font = font;
  c.fillStyle = color;
  c.textAlign = align;
  c.fillText(str, x, y);
}

export class Renderer { // canvas painter
  constructor(canvas) { // live + offscreen layers
    this.canvas = canvas; this.ctx = canvas.getContext('2d');
    this.worldCanvas = null; this.worldOffset = { x: 0, y: 0 };
    this.skids = []; this.particles = [];
    this.shake = 0; this.camX = 0; this.camY = 0; this.zoom = 0.8;
  }

  // Paint the full static circuit once, into an offscreen canvas.
  buildWorld(track) { // static layer
    const bounds = track.bounds;
    const w = Math.ceil(bounds.maxX - bounds.minX);
    const h = Math.ceil(bounds.maxY - bounds.minY);
    const sheet = document.createElement('canvas');
    sheet.width = w; sheet.height = h;
    const c = sheet.getContext('2d');
    this.worldOffset = { x: -bounds.minX, y: -bounds.minY };
    const toX = (x) => x - bounds.minX;
    const toY = (y) => y - bounds.minY; const rng = mulberry32(20261202);

    this.paintGrass(c, track, w, h, rng, toX, toY);
    this.paintRoad(c, track, toX, toY);
    this.paintStartLine(c, track, toX, toY);
    this.paintStands(c, track, toX, toY);
    this.paintTrees(c, track, w, h, bounds, rng);
    this.paintTyreStacks(c, track, toX, toY, rng);

    this.worldCanvas = sheet;
  }

  // The grass: mown stripes, speckles, and the infield lake.
  paintGrass(c, track, w, h, rng, toX, toY) {
    c.fillStyle = track.def.grass;
    c.fillRect(0, 0, w, h);
    c.fillStyle = track.def.grassDark;
    for (let row = 0; row < 26; row += 2) c.fillRect(0, (row * h) / 26, w, h / 26);
    for (let k = 0; k < 900; k += 1) {
      const dark = rng() < 0.5;
      c.fillStyle = dark ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.05)';
      const px = rng() * w, py = rng() * h, pw = 3 + rng() * 8, ph = 3 + rng() * 8;
      c.fillRect(px, py, pw, ph);
    }
    // The infield lake near the start straight, with a sandy rim.
    c.fillStyle = '#2b6a8f';
    c.beginPath();
    c.ellipse(toX(1150), toY(950), 190, 120, 0.4, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = '#d8c98f';
    c.lineWidth = 10;
    c.stroke();
  }

  // The road: a wide dark stroke, pale edges, kerb dashes on the corners,
  // and a dashed centre line.
  paintRoad(c, track, toX, toY) {
    const path = new Path2D(); for (let i = 0; i < track.points.length; i += 1) {
      const [px, py] = track.points[i];
      if (i === 0) path.moveTo(toX(px), toY(py));
      else path.lineTo(toX(px), toY(py));
    }
    path.closePath(); c.lineJoin = 'round';
    c.lineCap = 'round';
    c.strokeStyle = track.def.road;
    c.lineWidth = track.halfWidth * 2;
    c.stroke(path);
    c.strokeStyle = track.def.roadEdge;
    c.lineWidth = 4;
    c.stroke(path);
    // Kerbs on the corners: short dashes where the road bends.
    for (let k = 0; k < track.count; k += 6) {
      const curve = track.curvatureAt(track.cum[k], 120);
      if (curve < 0.0009) continue;
      const pt = track.points[k];
      const tx = track.tangent[k * 2], ty = track.tangent[k * 2 + 1];
      const nx = -ty, ny = tx;
      const which = curve > 0 ? 1 : -1;
      c.strokeStyle = (Math.floor(k / 6) % 2 === 0) ? track.def.curbA : track.def.curbB;
      c.lineWidth = 10;
      c.beginPath();
      const kx = toX(pt[0] + nx * which * (track.halfWidth - 4));
      const ky = toY(pt[1] + ny * which * (track.halfWidth - 4));
      c.moveTo(kx - tx * 14, ky - ty * 14);
      c.lineTo(kx + tx * 14, ky + ty * 14);
      c.stroke();
    }
    // The centre dashes.
    c.strokeStyle = 'rgba(240,238,220,0.55)';
    c.lineWidth = 3;
    c.setLineDash([26, 34]);
    c.stroke(path);
    c.setLineDash([]);
  }

  // The checkered band across the road, at distance zero.
  paintStartLine(c, track, toX, toY) {
    const start = track.pointAt(0);
    const ax = -Math.sin(start.heading), ay = Math.cos(start.heading);
    const fx = Math.cos(start.heading), fy = Math.sin(start.heading);
    const rows = 2, cols = 12;
    const cw = (track.halfWidth * 2) / cols;
    for (let row = 0; row < rows; row += 1) {
      for (let ci = 0; ci < cols; ci += 1) {
        c.fillStyle = (row + ci) % 2 === 0 ? '#111111' : '#f5f2e8';
        const bx = start.x + ax * (-track.halfWidth + ci * cw) + fx * (row * 11 - 11);
        const by = start.y + ay * (-track.halfWidth + ci * cw) + fy * (row * 11 - 11);
        c.save();
        c.translate(toX(bx), toY(by));
        c.rotate(start.heading);
        c.fillRect(0, 0, 11, cw + 1);
        c.restore();
      }
    }
  }

  // The grandstand beside the start straight, and a gantry over the line.
  paintStands(c, track, toX, toY) {
    const start = track.pointAt(0);
    const ax = -Math.sin(start.heading), ay = Math.cos(start.heading);
    const fx = Math.cos(start.heading), fy = Math.sin(start.heading);
    c.fillStyle = '#5b4a8a';
    roundRect(c, toX(start.x + ax * 150 - 130), toY(start.y + ay * 150 - 34), 260, 68, 8);
    c.fill();
    c.fillStyle = '#7a68a8';
    for (let k = 0; k < 12; k += 1) {
      c.fillRect(toX(start.x + ax * 150 - 118 + k * 21), toY(start.y + ay * 150 - 26), 12, 12);
    }
    c.fillStyle = '#20242e';
    c.fillRect(toX(start.x - fx * 8 - ax * track.halfWidth), toY(start.y - fy * 8 - ay * track.halfWidth), 16, track.halfWidth * 2);
    c.fillStyle = '#ffd23f';
    c.font = 'bold 15px sans-serif';
    c.save();
    c.translate(toX(start.x - fx * 8), toY(start.y - fy * 8));
    c.rotate(start.heading + Math.PI / 2);
    c.textAlign = 'center';
    c.fillText('APEX EMBER GP', 0, -track.halfWidth - 12);
    c.restore();
  }

  // Trees, scattered anywhere the road is not.
  paintTrees(c, track, w, h, bounds, rng) {
    for (let k = 0; k < 70; k += 1) {
      const px = rng() * w, py = rng() * h;
      const wx = px + bounds.minX, wy = py + bounds.minY;
      const spot = track.locate(wx, wy, 0);
      if (Math.abs(spot.lateral) < track.halfWidth + 90) continue;
      c.fillStyle = '#14522a';
      c.beginPath();
      c.arc(px, py, 16 + rng() * 14, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#1f7a3d';
      c.beginPath();
      c.arc(px - 5, py - 5, 10 + rng() * 8, 0, Math.PI * 2);
      c.fill();
    }
  }

  // The tyre stacks marking the hairpin.
  paintTyreStacks(c, track, toX, toY, rng) {
    const pin = track.pointAt(track.length * 0.42);
    for (let k = 0; k < 5; k += 1) {
      const jx = (rng() - 0.5) * 120, jy = (rng() - 0.5) * 120;
      c.fillStyle = '#15181f';
      c.beginPath();
      c.arc(toX(pin.x + jx), toY(pin.y + jy), 13, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#e8e4d8';
      c.beginPath();
      c.arc(toX(pin.x + jx), toY(pin.y + jy), 5, 0, Math.PI * 2);
      c.fill();
    }
  }

  addSkid(ride) {
    if (this.skids.length > 420) this.skids.splice(0, 60); const behind = 16;
    const ax = -Math.sin(ride.heading), ay = Math.cos(ride.heading);
    for (const s of [-1, 1]) {
      this.skids.push({ x: ride.x - Math.cos(ride.heading) * behind + ax * s * 9, y: ride.y - Math.sin(ride.heading) * behind + ay * s * 9, a: ride.heading, life: 1 });
    }
  }

  addSmoke(ride, n) {
    for (let i = 0; i < n; i += 1) {
      this.particles.push({ x: ride.x - Math.cos(ride.heading) * 16 + (Math.random() - 0.5) * 14, y: ride.y - Math.sin(ride.heading) * 16 + (Math.random() - 0.5) * 14, vx: (Math.random() - 0.5) * 30, vy: (Math.random() - 0.5) * 30, r: 6 + Math.random() * 8, life: 0.9, max: 0.9, color: ride.offRoad ? '139, 110, 62' : '210, 210, 210' });
    }
  }

  addSparks(ride) {
    for (let k = 0; k < 6; k += 1) {
      const ang = Math.random() * Math.PI * 2;
      this.particles.push({ x: ride.x, y: ride.y, vx: Math.cos(ang) * (80 + Math.random() * 160), vy: Math.sin(ang) * (80 + Math.random() * 160), r: 2 + Math.random() * 2, life: 0.35, max: 0.35, color: '255, 200, 60' });
    }
  }

  drawCar(c, ride) {
    c.save();
    c.translate(ride.x, ride.y);
    c.rotate(ride.heading);
    // Drop shadow.
    c.fillStyle = 'rgba(0,0,0,0.35)';
    roundRect(c, -21, -11, 46, 26, 7);
    c.fill();
    // Four wheels.
    c.fillStyle = '#101216';
    for (const [wx, wy] of [[-15, -15], [-15, 9], [9, -15], [9, 9]]) c.fillRect(wx, wy, 12, 6);
    // Body: colour by driver, shape by number plate and spoiler.
    panel(c, -23, -12, 48, 24, 8, ride.dark);
    panel(c, -22, -11, 46, 22, 7, ride.color);
    // Pale nose stripe.
    c.fillStyle = 'rgba(255,255,255,0.85)';
    c.fillRect(8, -3, 13, 6);
    // Windshield, then the roof.
    panel(c, -4, -8, 12, 16, 3, '#101826');
    panel(c, -14, -7, 8, 14, 2, ride.dark);
    // Rear spoiler.
    c.fillStyle = ride.dark;
    c.fillRect(-24, -13, 4, 26);
    // Number disc.
    c.fillStyle = '#f5f2e8';
    c.beginPath();
    c.arc(-8, 0, 6.5, 0, Math.PI * 2);
    c.fill();
    c.textBaseline = 'middle';
    label(c, String(ride.number), -8, 0.5, 'bold 9px sans-serif', '#111', 'center');
    // Headlights up front.
    c.fillStyle = '#fff8c0';
    for (const hy of [-9, 5]) c.fillRect(22, hy, 2, 4);
    c.restore();
  }

  drawWorld(race, me, dt) {
    const ratio = clamp(me.speed / 560, 0, 1);
    const goal = lerp(0.95, 0.62, ratio);
    this.zoom = lerp(this.zoom, goal, 1 - Math.exp(-2.2 * dt));
    const aheadX = me.x + Math.cos(me.heading) * 60 * ratio;
    const aheadY = me.y + Math.sin(me.heading) * 60 * ratio;
    this.camX = lerp(this.camX, aheadX, 1 - Math.exp(-6 * dt));
    this.camY = lerp(this.camY, aheadY, 1 - Math.exp(-6 * dt)); if (this.shake > 0) this.shake = Math.max(0, this.shake - dt * 2.2);

    const c = this.ctx;
    c.save();
    // Top-down view: past the circuit there is more grass, never sky.
    c.fillStyle = race.track.def.grassDark;
    c.fillRect(0, 0, VIEW_W, VIEW_H);
    const jx = (Math.random() - 0.5) * this.shake * 14;
    const jy = (Math.random() - 0.5) * this.shake * 14;
    c.translate(VIEW_W / 2 + jx, VIEW_H / 2 + jy);
    c.scale(this.zoom, this.zoom);
    c.translate(-this.camX, -this.camY);

    // The pre-painted circuit layer.
    c.drawImage(this.worldCanvas, this.worldOffset.x, this.worldOffset.y);

    // Skid marks fade slowly. In screenshot mode they are frozen, so a
    // staged frame keeps its smoke and tyre marks while it is captured.
    c.lineCap = 'round';
    for (const m of this.skids) {
      c.strokeStyle = `rgba(12,12,14,${0.5 * m.life})`;
      c.lineWidth = 5;
      c.beginPath();
      c.moveTo(m.x - Math.cos(m.a) * 7, m.y - Math.sin(m.a) * 7);
      c.lineTo(m.x + Math.cos(m.a) * 7, m.y + Math.sin(m.a) * 7);
      c.stroke();
      if (!this.frozen) m.life -= dt * 0.05;
    }
    this.skids = this.skids.filter((m) => m.life > 0);

    // Smoke and sparks drift and fade — frozen too, for screenshots.
    for (const bit of this.particles) {
      bit.x += bit.vx * dt;
      bit.y += bit.vy * dt;
      if (!this.frozen) bit.life -= dt;
      const fade = clamp(bit.life / bit.max, 0, 1);
      c.fillStyle = `rgba(${bit.color},${fade * 0.55})`;
      c.beginPath();
      c.arc(bit.x, bit.y, bit.r * (1.6 - fade * 0.6), 0, Math.PI * 2);
      c.fill();
    }
    this.particles = this.particles.filter((bit) => bit.life > 0);

    // Streaks of speed whipping past at high speed.
    if (ratio > 0.55) {
      c.strokeStyle = `rgba(255,255,255,${(ratio - 0.55) * 0.5})`;
      c.lineWidth = 2;
      for (let k = 0; k < 10; k += 1) {
        const ang = me.heading + (Math.random() - 0.5) * 2.4;
        const d = 140 + Math.random() * 260;
        const sx = me.x + Math.cos(ang) * d;
        const sy = me.y + Math.sin(ang) * d;
        c.beginPath();
        c.moveTo(sx, sy);
        c.lineTo(sx - Math.cos(me.heading) * 42, sy - Math.sin(me.heading) * 42);
        c.stroke();
      }
    }

    // Rivals first, so the player draws on top.
    const ordered = [...race.cars].sort((u, v) => (u === me ? 1 : 0) - (v === me ? 1 : 0));
    for (const ride of ordered) this.drawCar(c, ride);

    // A position tag floating above every rival.
    c.font = 'bold 13px sans-serif';
    for (const ride of race.cars) {
      if (ride === me) continue;
      const place = racePosition(race, ride);
      panel(c, ride.x - 22, ride.y - 46, 44, 18, 9, 'rgba(0,0,0,0.55)');
      label(c, `${ride.name} · P${place}`, ride.x, ride.y - 33, 'bold 13px sans-serif', '#fff', 'center');
    }
    c.restore();
  }

  drawHud(race, me, pick) {
    const c = this.ctx;
    const place = racePosition(race, me);
    const kmh = Math.round(me.speed * KMH_PER_UNIT);
    c.textBaseline = 'alphabetic';

    // Top-left: the lap and the position.
    panel(c, 16, 14, 250, 84, 12, 'rgba(10,12,20,0.72)');
    label(c, `LAP ${Math.min(me.lap, RACE_LAPS)}/${RACE_LAPS}`, 30, 52, 'bold 34px sans-serif', '#ffd23f', 'left');
    label(c, `P${place} of ${race.cars.length}`, 30, 82, 'bold 20px sans-serif', '#fff', 'left');

    // Top-centre: the race time, the best lap, the last lap.
    panel(c, VIEW_W / 2 - 150, 14, 300, 60, 12, 'rgba(10,12,20,0.72)');
    label(c, formatTime(race.elapsed), VIEW_W / 2, 40, 'bold 26px sans-serif', '#fff', 'center');
    const prevLap = me.lastLap > 0 ? formatTime(me.lastLap) : '--:--.---';
    label(c, `BEST ${formatTime(me.bestLap)}   LAST ${prevLap}`, VIEW_W / 2, 63, '16px sans-serif', '#9fb4d8', 'center');

    // Top-right: the speed and the car state.
    panel(c, VIEW_W - 196, 14, 180, 84, 12, 'rgba(10,12,20,0.72)');
    label(c, String(kmh), VIEW_W - 66, 56, 'bold 40px sans-serif', '#fff', 'right');
    label(c, 'km/h', VIEW_W - 30, 56, 'bold 16px sans-serif', '#ffd23f', 'right');
    const stateText = me.offRoad ? 'OFF TRACK — SLOW!' : me.drifting ? 'DRIFT!' : pick.name;
    label(c, stateText, VIEW_W - 106, 82, '15px sans-serif', me.offRoad ? '#ff7a5c' : '#9fb4d8', 'center');

    // The drift boost meter under the speed.
    panel(c, VIEW_W - 196, 106, 180, 18, 9, 'rgba(10,12,20,0.72)');
    const fill = me.boostTime > 0 ? 1 : me.boost;
    panel(c, VIEW_W - 194, 108, 176 * clamp(fill, 0, 1), 14, 7, me.boostTime > 0 ? '#ff9d2e' : '#38b6ff');
    label(c, me.boostTime > 0 ? 'BOOST!' : 'DRIFT BOOST', VIEW_W - 106, 119, 'bold 11px sans-serif', '#fff', 'center');

    // The minimap, bottom-right.
    const bounds = race.track.bounds;
    const mapW = 210, mapH = 150;
    const mapX = VIEW_W - mapW - 16, mapY = VIEW_H - mapH - 16;
    const scale = Math.min(mapW / (bounds.maxX - bounds.minX), mapH / (bounds.maxY - bounds.minY));
    panel(c, mapX - 8, mapY - 8, mapW + 16, mapH + 16, 12, 'rgba(10,12,20,0.72)');
    const toMapX = (x) => mapX + (x - bounds.minX) * scale;
    const toMapY = (y) => mapY + (y - bounds.minY) * scale;
    c.strokeStyle = '#565b66';
    c.lineWidth = 5;
    c.lineJoin = 'round';
    c.beginPath();
    for (let i = 0; i < race.track.points.length; i += 1) {
      const [px, py] = race.track.points[i];
      if (i === 0) c.moveTo(toMapX(px), toMapY(py));
      else c.lineTo(toMapX(px), toMapY(py));
    }
    c.closePath();
    c.stroke();
    for (const ride of race.cars) {
      c.fillStyle = ride.color;
      c.beginPath();
      c.arc(toMapX(ride.x), toMapY(ride.y), ride === me ? 6 : 4.5, 0, Math.PI * 2);
      c.fill();
      c.strokeStyle = '#fff';
      c.lineWidth = 1.5;
      c.stroke();
    }

    // The lap flash banner, then the countdown lights and the GO message.
    if (race.playerLapFlash > 0 && race.phase === 'racing') { // lap banner
      const flash = me.lap === RACE_LAPS ? 'FINAL LAP!' : `LAP ${me.lap}`;
      label(c, flash, VIEW_W / 2, 116, 'bold 34px sans-serif', `rgba(255,210,63,${clamp(race.playerLapFlash, 0, 1)})`, 'center');
    }
    if (race.phase === 'countdown') { // lights
      const left = 3 - race.phaseT;
      const on = left > 2 ? 0 : left > 1 ? 1 : left > 0 ? 2 : 3;
      for (let k = 0; k < 3; k += 1) {
        const lx = VIEW_W / 2 - 90 + k * 90;
        c.fillStyle = 'rgba(10,12,20,0.8)';
        c.beginPath();
        c.arc(lx, 190, 34, 0, Math.PI * 2);
        c.fill();
        if (k <= on) {
          c.fillStyle = '#ff3b30';
          c.beginPath();
          c.arc(lx, 190, 26, 0, Math.PI * 2);
          c.fill();
        }
      }
      label(c, 'READY', VIEW_W / 2, 250, 'bold 15px sans-serif', '#fff', 'center');
      label(c, left > 0 ? `START IN ${Math.ceil(left)}` : 'GO!', VIEW_W / 2, 300, 'bold 30px sans-serif', '#fff', 'center');
    } else if (race.messageT > 0) label(c, race.message, VIEW_W / 2, 220, 'bold 64px sans-serif', `rgba(255,210,63,${clamp(race.messageT, 0, 1)})`, 'center');

    // The controls reminder, bottom-left.
    panel(c, 16, VIEW_H - 44, 420, 28, 8, 'rgba(10,12,20,0.6)');
    label(c, 'WASD / arrows: drive · SPACE: drift · R: restart · P: pause · M: mute', 26, VIEW_H - 25, '13px sans-serif', '#dfe6f2', 'left');
  }

  drawTitle(game, pointer) {
    const c = this.ctx;
    const { track, carIndex: carPick, trackIndex: trackPick } = game;
    c.fillStyle = track.def.sky;
    c.fillRect(0, 0, VIEW_W, VIEW_H);
    // The track drifts slowly behind the menu, as a backdrop.
    const drift = game.titleT * 0.05;
    const driftX = 1350 + Math.cos(drift) * 500;
    const driftY = 850 + Math.sin(drift * 1.3) * 350;
    c.save();
    c.translate(VIEW_W / 2, VIEW_H / 2);
    c.scale(0.42, 0.42);
    c.translate(-driftX, -driftY);
    c.drawImage(this.worldCanvas, this.worldOffset.x, this.worldOffset.y);
    c.restore();

    c.fillStyle = 'rgba(8,8,18,0.55)';
    c.fillRect(0, 0, VIEW_W, VIEW_H);

    label(c, 'APEX EMBER GP', VIEW_W / 2, 118, 'bold 72px sans-serif', '#ffd23f', 'center');
    label(c, 'Three laps. Four cars. One checkered flag.', VIEW_W / 2, 158, '24px sans-serif', '#fff', 'center');

    // The track picker cards.
    const defs = game.trackDefs;
    defs.forEach((def, i) => {
      const cx = VIEW_W / 2 - 470 + i * 480, cy = 200;
      const isTrack = i === trackPick;
      panel(c, cx, cy, 460, 120, 14, isTrack ? 'rgba(255,210,63,0.95)' : 'rgba(16,20,32,0.85)');
      label(c, def.name, cx + 230, cy + 44, 'bold 28px sans-serif', isTrack ? '#14100a' : '#fff', 'center');
      label(c, def.tagline, cx + 230, cy + 76, '17px sans-serif', isTrack ? '#3a2f10' : '#b9c4d8', 'center');
      label(c, isTrack ? '● SELECTED — click to race here' : 'click to select', cx + 230, cy + 104, 'bold 15px sans-serif', isTrack ? '#7a4d00' : '#ffd23f', 'center');
    });

    // The car picker cards, each with a little top-down silhouette.
    const cars = game.carDefs;
    cars.forEach((car, i) => {
      const cx = VIEW_W / 2 - 470 + i * 320, cy = 350;
      const isCar = i === carPick;
      panel(c, cx, cy, 300, 150, 14, isCar ? 'rgba(255,255,255,0.96)' : 'rgba(16,20,32,0.85)');
      c.save();
      c.translate(cx + 150, cy + 52);
      panel(c, -62, -26, 124, 52, 14, car.dark);
      panel(c, -60, -24, 120, 48, 13, car.color);
      panel(c, -14, -18, 32, 36, 6, '#101826');
      c.fillStyle = '#f5f2e8';
      c.beginPath();
      c.arc(-34, 0, 13, 0, Math.PI * 2);
      c.fill();
      label(c, String(car.number), -34, 6, 'bold 16px sans-serif', '#111', 'center');
      c.restore();
      label(c, car.name, cx + 150, cy + 116, 'bold 22px sans-serif', isCar ? '#14100a' : '#fff', 'center');
      label(c, car.blurb, cx + 150, cy + 140, '15px sans-serif', isCar ? '#4a3d1e' : '#b9c4d8', 'center');
    });

    // The start button.
    const bx = VIEW_W / 2 - 170, by = 540;
    const over = pointer.x > bx && pointer.x < bx + 340 && pointer.y > by && pointer.y < by + 64;
    panel(c, bx, by, 340, 64, 14, over ? '#ffcf3d' : '#ffd23f');
    label(c, 'START RACE  ▶', VIEW_W / 2, by + 42, 'bold 30px sans-serif', '#14100a', 'center');
    label(c, 'Arrows / WASD to drive · SPACE to drift · brake early, the hairpin bites', VIEW_W / 2, 650, '16px sans-serif', '#dfe6f2', 'center');
    label(c, 'Beat Nova, Kip and Rook over 3 laps — the field stays close, so does the finish.', VIEW_W / 2, 676, '16px sans-serif', '#dfe6f2', 'center');
    const areas = {
      startButton: { x: bx, y: by, w: 340, h: 64 },
      trackCards: defs.map((_, i) => ({ x: VIEW_W / 2 - 470 + i * 480, y: 200, w: 460, h: 120, index: i })),
      carCards: cars.map((_, i) => ({ x: VIEW_W / 2 - 470 + i * 320, y: 350, w: 300, h: 150, index: i })),
    };
    return areas;
  }

  drawResults(race, pointer) {
    const c = this.ctx;
    c.fillStyle = 'rgba(8,10,20,0.78)';
    c.fillRect(0, 0, VIEW_W, VIEW_H);
    const table = resultRows(race);
    const mine = table.find((r) => r.isPlayer);
    const first = mine && mine.position === 1;
    label(c, first ? '🏆 YOU WIN!' : `P${mine.position} — RACE OVER`, VIEW_W / 2, 110, 'bold 58px sans-serif', first ? '#ffd23f' : '#fff', 'center');
    label(c, first ? 'You beat Nova, Kip and Rook to the flag.' : 'The flag fell — the pack was right behind you.', VIEW_W / 2, 148, '22px sans-serif', '#dfe6f2', 'center');

    const tx = VIEW_W / 2 - 330, ty = 190;
    panel(c, tx, ty, 660, 70 + table.length * 52, 14, 'rgba(16,20,32,0.9)');
    label(c, 'POS', tx + 24, ty + 34, 'bold 17px sans-serif', '#9fb4d8', 'left');
    label(c, 'DRIVER', tx + 100, ty + 34, 'bold 17px sans-serif', '#9fb4d8', 'left');
    label(c, 'TOTAL', tx + 380, ty + 34, 'bold 17px sans-serif', '#9fb4d8', 'left');
    label(c, 'BEST LAP', tx + 520, ty + 34, 'bold 17px sans-serif', '#9fb4d8', 'left');
    table.forEach((row, i) => {
      const ry = ty + 62 + i * 52;
      if (row.isPlayer) panel(c, tx + 8, ry - 26, 644, 44, 8, 'rgba(255,210,63,0.16)');
      label(c, `P${row.position}`, tx + 24, ry, 'bold 22px sans-serif', row.isPlayer ? '#ffd23f' : '#fff', 'left');
      c.fillStyle = row.color;
      c.beginPath();
      c.arc(tx + 92, ry - 7, 10, 0, Math.PI * 2);
      c.fill();
      label(c, `${row.name}${row.isPlayer ? '  (YOU)' : ''}`, tx + 112, ry, 'bold 20px sans-serif', '#fff', 'left');
      label(c, row.total, tx + 380, ry, '20px sans-serif', '#fff', 'left');
      label(c, row.best, tx + 520, ry, '20px sans-serif', '#fff', 'left');
    });

    const bx = VIEW_W / 2 - 170;
    const by = ty + 96 + table.length * 52;
    const over = pointer.x > bx && pointer.x < bx + 340 && pointer.y > by && pointer.y < by + 64;
    panel(c, bx, by, 340, 64, 14, over ? '#ffcf3d' : '#ffd23f');
    label(c, 'RACE AGAIN  ↻', VIEW_W / 2, by + 42, 'bold 28px sans-serif', '#14100a', 'center');
    label(c, 'or press R', VIEW_W / 2, by + 88, '15px sans-serif', '#b9c4d8', 'center');
    return { againButton: { x: bx, y: by, w: 340, h: 64 } };
  }

  drawPaused() { // paused overlay
    const c = this.ctx;
    c.fillStyle = 'rgba(8,10,20,0.65)';
    c.fillRect(0, 0, VIEW_W, VIEW_H);
    label(c, 'PAUSED', VIEW_W / 2, VIEW_H / 2 - 10, 'bold 52px sans-serif', '#fff', 'center');
    label(c, 'Press P to resume · R to restart', VIEW_W / 2, VIEW_H / 2 + 30, '20px sans-serif', '#dfe6f2', 'center');
  }
}
