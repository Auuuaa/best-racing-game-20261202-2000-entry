// Drawing for Apex Ember GP: the world, the cars, particles, HUD and menus.
// Everything is drawn on canvas — there are no image assets. The still
// parts of a circuit (grass, road, kerbs, stands, trees) are painted once
// onto an offscreen canvas per track and blitted every frame; cars, smoke
// and the HUD are drawn live on top.

import { VIEW_W, VIEW_H, RACE_LAPS, KMH_PER_UNIT, clamp, lerp, formatTime, mulberry32 } from './config.js';
import { racePosition, resultRows } from './race.js';

// A rectangle with rounded corners, stroked or filled by the caller.
function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.worldCanvas = null;
    this.worldOffset = { x: 0, y: 0 };
    this.skids = [];
    this.particles = [];
    this.shake = 0;
    this.camX = 0;
    this.camY = 0;
    this.zoom = 0.8;
  }

  // Paint the whole static circuit once, into an offscreen canvas.
  buildWorld(track) {
    const b = track.bounds;
    const w = Math.ceil(b.maxX - b.minX);
    const h = Math.ceil(b.maxY - b.minY);
    const layer = document.createElement('canvas');
    layer.width = w;
    layer.height = h;
    const g = layer.getContext('2d');
    this.worldOffset = { x: -b.minX, y: -b.minY };
    const toX = (x) => x - b.minX;
    const toY = (y) => y - b.minY;
    const rng = mulberry32(20261202);

    this.paintGrass(g, track, w, h, rng, toX, toY);
    this.paintRoad(g, track, toX, toY);
    this.paintStartLine(g, track, toX, toY);
    this.paintStands(g, track, toX, toY);
    this.paintTrees(g, track, w, h, b, rng);
    this.paintTyreStacks(g, track, toX, toY, rng);

    this.worldCanvas = layer;
  }

  // Grass with mown stripes, speckles, and the infield lake.
  paintGrass(g, track, w, h, rng, toX, toY) {
    g.fillStyle = track.def.grass;
    g.fillRect(0, 0, w, h);
    g.fillStyle = track.def.grassDark;
    for (let stripe = 0; stripe < 26; stripe += 2) {
      g.fillRect(0, (stripe * h) / 26, w, h / 26);
    }
    for (let i = 0; i < 900; i += 1) {
      g.fillStyle = rng() < 0.5 ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.05)';
      g.fillRect(rng() * w, rng() * h, 3 + rng() * 8, 3 + rng() * 8);
    }
    // Infield lake near the start straight, with a sandy rim.
    g.fillStyle = '#2b6a8f';
    g.beginPath();
    g.ellipse(toX(1150), toY(950), 190, 120, 0.4, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = '#d8c98f';
    g.lineWidth = 10;
    g.stroke();
  }

  // The road itself: a wide dark stroke, pale edges, kerb dashes on the
  // corners, and a dashed centre line.
  paintRoad(g, track, toX, toY) {
    const path = new Path2D();
    track.points.forEach(([x, y], i) => {
      if (i === 0) path.moveTo(toX(x), toY(y));
      else path.lineTo(toX(x), toY(y));
    });
    path.closePath();
    g.lineJoin = 'round';
    g.lineCap = 'round';
    g.strokeStyle = track.def.road;
    g.lineWidth = track.halfWidth * 2;
    g.stroke(path);
    g.strokeStyle = track.def.roadEdge;
    g.lineWidth = 4;
    g.stroke(path);
    // Kerbs on the corners: short red/white dashes where the road bends.
    for (let i = 0; i < track.count; i += 6) {
      const bend = track.curvatureAt(track.cum[i], 120);
      if (bend < 0.0009) continue;
      const p = track.points[i];
      const tx = track.tangent[i * 2];
      const ty = track.tangent[i * 2 + 1];
      const nx = -ty;
      const ny = tx;
      const side = bend > 0 ? 1 : -1;
      g.strokeStyle = (Math.floor(i / 6) % 2 === 0) ? track.def.curbA : track.def.curbB;
      g.lineWidth = 10;
      g.beginPath();
      const cx = toX(p[0] + nx * side * (track.halfWidth - 4));
      const cy = toY(p[1] + ny * side * (track.halfWidth - 4));
      g.moveTo(cx - tx * 14, cy - ty * 14);
      g.lineTo(cx + tx * 14, cy + ty * 14);
      g.stroke();
    }
    // Centre dashes.
    g.strokeStyle = 'rgba(240,238,220,0.55)';
    g.lineWidth = 3;
    g.setLineDash([26, 34]);
    g.stroke(path);
    g.setLineDash([]);
  }

  // The checkered band across the road at distance zero.
  paintStartLine(g, track, toX, toY) {
    const s = track.pointAt(0);
    const nx = -Math.sin(s.heading);
    const ny = Math.cos(s.heading);
    const ux = Math.cos(s.heading);
    const uy = Math.sin(s.heading);
    const rows = 2;
    const cols = 12;
    const cellW = (track.halfWidth * 2) / cols;
    for (let r = 0; r < rows; r += 1) {
      for (let col = 0; col < cols; col += 1) {
        g.fillStyle = (r + col) % 2 === 0 ? '#111111' : '#f5f2e8';
        const bx = s.x + nx * (-track.halfWidth + col * cellW) + ux * (r * 11 - 11);
        const by = s.y + ny * (-track.halfWidth + col * cellW) + uy * (r * 11 - 11);
        g.save();
        g.translate(toX(bx), toY(by));
        g.rotate(s.heading);
        g.fillRect(0, 0, 11, cellW + 1);
        g.restore();
      }
    }
  }

  // Grandstand beside the start straight and a gantry over the line.
  paintStands(g, track, toX, toY) {
    const s = track.pointAt(0);
    const nx = -Math.sin(s.heading);
    const ny = Math.cos(s.heading);
    const ux = Math.cos(s.heading);
    const uy = Math.sin(s.heading);
    g.fillStyle = '#5b4a8a';
    roundRect(g, toX(s.x + nx * 150 - 130), toY(s.y + ny * 150 - 34), 260, 68, 8);
    g.fill();
    g.fillStyle = '#7a68a8';
    for (let i = 0; i < 12; i += 1) {
      g.fillRect(toX(s.x + nx * 150 - 118 + i * 21), toY(s.y + ny * 150 - 26), 12, 12);
    }
    g.fillStyle = '#20242e';
    g.fillRect(toX(s.x - ux * 8 - nx * track.halfWidth), toY(s.y - uy * 8 - ny * track.halfWidth), 16, track.halfWidth * 2);
    g.fillStyle = '#ffd23f';
    g.font = 'bold 15px sans-serif';
    g.save();
    g.translate(toX(s.x - ux * 8), toY(s.y - uy * 8));
    g.rotate(s.heading + Math.PI / 2);
    g.textAlign = 'center';
    g.fillText('APEX EMBER GP', 0, -track.halfWidth - 12);
    g.restore();
  }

  // Trees scattered anywhere the road is not.
  paintTrees(g, track, w, h, bounds, rng) {
    for (let i = 0; i < 70; i += 1) {
      const x = rng() * w;
      const y = rng() * h;
      const wx = x + bounds.minX;
      const wy = y + bounds.minY;
      const loc = track.locate(wx, wy, 0);
      if (Math.abs(loc.lateral) < track.halfWidth + 90) continue;
      g.fillStyle = '#14522a';
      g.beginPath();
      g.arc(x, y, 16 + rng() * 14, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#1f7a3d';
      g.beginPath();
      g.arc(x - 5, y - 5, 10 + rng() * 8, 0, Math.PI * 2);
      g.fill();
    }
  }

  // Tyre stacks marking the hairpin.
  paintTyreStacks(g, track, toX, toY, rng) {
    const hairpin = track.pointAt(track.length * 0.42);
    for (let i = 0; i < 5; i += 1) {
      const ox = (rng() - 0.5) * 120;
      const oy = (rng() - 0.5) * 120;
      g.fillStyle = '#15181f';
      g.beginPath();
      g.arc(toX(hairpin.x + ox), toY(hairpin.y + oy), 13, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#e8e4d8';
      g.beginPath();
      g.arc(toX(hairpin.x + ox), toY(hairpin.y + oy), 5, 0, Math.PI * 2);
      g.fill();
    }
  }

  addSkid(car) {
    if (this.skids.length > 420) this.skids.splice(0, 60);
    const back = 16;
    const nx = -Math.sin(car.heading);
    const ny = Math.cos(car.heading);
    for (const side of [-1, 1]) {
      this.skids.push({
        x: car.x - Math.cos(car.heading) * back + nx * side * 9,
        y: car.y - Math.sin(car.heading) * back + ny * side * 9,
        a: car.heading,
        life: 1,
      });
    }
  }

  addSmoke(car, count) {
    for (let i = 0; i < count; i += 1) {
      this.particles.push({
        x: car.x - Math.cos(car.heading) * 16 + (Math.random() - 0.5) * 14,
        y: car.y - Math.sin(car.heading) * 16 + (Math.random() - 0.5) * 14,
        vx: (Math.random() - 0.5) * 30,
        vy: (Math.random() - 0.5) * 30,
        r: 6 + Math.random() * 8,
        life: 0.9,
        max: 0.9,
        color: car.offRoad ? '139, 110, 62' : '210, 210, 210',
      });
    }
  }

  addSparks(car) {
    for (let i = 0; i < 6; i += 1) {
      const a = Math.random() * Math.PI * 2;
      this.particles.push({
        x: car.x, y: car.y,
        vx: Math.cos(a) * (80 + Math.random() * 160),
        vy: Math.sin(a) * (80 + Math.random() * 160),
        r: 2 + Math.random() * 2,
        life: 0.35,
        max: 0.35,
        color: '255, 200, 60',
      });
    }
  }

  drawCar(g, car) {
    g.save();
    g.translate(car.x, car.y);
    g.rotate(car.heading);
    // Shadow.
    g.fillStyle = 'rgba(0,0,0,0.35)';
    roundRect(g, -21, -11, 46, 26, 7);
    g.fill();
    // Wheels.
    g.fillStyle = '#101216';
    g.fillRect(-15, -15, 12, 6);
    g.fillRect(-15, 9, 12, 6);
    g.fillRect(9, -15, 12, 6);
    g.fillRect(9, 9, 12, 6);
    // Body: silhouette differs by number plate and spoiler, colour by driver.
    g.fillStyle = car.dark;
    roundRect(g, -23, -12, 48, 24, 8);
    g.fill();
    g.fillStyle = car.color;
    roundRect(g, -22, -11, 46, 22, 7);
    g.fill();
    // Nose stripe.
    g.fillStyle = 'rgba(255,255,255,0.85)';
    g.fillRect(8, -3, 13, 6);
    // Windshield and roof.
    g.fillStyle = '#101826';
    roundRect(g, -4, -8, 12, 16, 3);
    g.fill();
    g.fillStyle = car.dark;
    roundRect(g, -14, -7, 8, 14, 2);
    g.fill();
    // Spoiler.
    g.fillStyle = car.dark;
    g.fillRect(-24, -13, 4, 26);
    // Number roundel.
    g.fillStyle = '#f5f2e8';
    g.beginPath();
    g.arc(-8, 0, 6.5, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#111';
    g.font = 'bold 9px sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(String(car.number), -8, 0.5);
    // Headlights.
    g.fillStyle = '#fff8c0';
    g.fillRect(22, -9, 2, 4);
    g.fillRect(22, 5, 2, 4);
    g.restore();
  }

  drawWorld(race, player, dt) {
    const speedRatio = clamp(player.speed / 560, 0, 1);
    const targetZoom = lerp(0.95, 0.62, speedRatio);
    this.zoom = lerp(this.zoom, targetZoom, 1 - Math.exp(-2.2 * dt));
    const lookX = player.x + Math.cos(player.heading) * 60 * speedRatio;
    const lookY = player.y + Math.sin(player.heading) * 60 * speedRatio;
    this.camX = lerp(this.camX, lookX, 1 - Math.exp(-6 * dt));
    this.camY = lerp(this.camY, lookY, 1 - Math.exp(-6 * dt));
    if (this.shake > 0) this.shake = Math.max(0, this.shake - dt * 2.2);

    const ctx = this.ctx;
    ctx.save();
    // Top-down view: beyond the circuit is more grass, never sky.
    ctx.fillStyle = race.track.def.grassDark;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    const shakeX = (Math.random() - 0.5) * this.shake * 14;
    const shakeY = (Math.random() - 0.5) * this.shake * 14;
    ctx.translate(VIEW_W / 2 + shakeX, VIEW_H / 2 + shakeY);
    ctx.scale(this.zoom, this.zoom);
    ctx.translate(-this.camX, -this.camY);

    // The pre-painted circuit.
    ctx.drawImage(this.worldCanvas, this.worldOffset.x, this.worldOffset.y);

    // Skid marks fade slowly. In screenshot mode they are frozen, so the
    // staged frame never loses its smoke and tyre marks while it is captured.
    ctx.lineCap = 'round';
    for (const mark of this.skids) {
      ctx.strokeStyle = `rgba(12,12,14,${0.5 * mark.life})`;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(mark.x - Math.cos(mark.a) * 7, mark.y - Math.sin(mark.a) * 7);
      ctx.lineTo(mark.x + Math.cos(mark.a) * 7, mark.y + Math.sin(mark.a) * 7);
      ctx.stroke();
      if (!this.frozen) mark.life -= dt * 0.05;
    }
    this.skids = this.skids.filter((mark) => mark.life > 0);

    // Smoke and sparks drift and fade (also frozen for screenshots).
    for (const puff of this.particles) {
      puff.x += puff.vx * dt;
      puff.y += puff.vy * dt;
      if (!this.frozen) puff.life -= dt;
      const remaining = clamp(puff.life / puff.max, 0, 1);
      ctx.fillStyle = `rgba(${puff.color},${remaining * 0.55})`;
      ctx.beginPath();
      ctx.arc(puff.x, puff.y, puff.r * (1.6 - remaining * 0.6), 0, Math.PI * 2);
      ctx.fill();
    }
    this.particles = this.particles.filter((puff) => puff.life > 0);

    // Speed lines streaking past at high speed.
    if (speedRatio > 0.55) {
      ctx.strokeStyle = `rgba(255,255,255,${(speedRatio - 0.55) * 0.5})`;
      ctx.lineWidth = 2;
      for (let i = 0; i < 10; i += 1) {
        const angle = player.heading + (Math.random() - 0.5) * 2.4;
        const dist = 140 + Math.random() * 260;
        const x = player.x + Math.cos(angle) * dist;
        const y = player.y + Math.sin(angle) * dist;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x - Math.cos(player.heading) * 42, y - Math.sin(player.heading) * 42);
        ctx.stroke();
      }
    }

    // Cars, rivals first so the player draws on top.
    const ordered = [...race.cars].sort((a, b) => (a === player ? 1 : 0) - (b === player ? 1 : 0));
    for (const car of ordered) this.drawCar(ctx, car);

    // A position tag floating above each rival.
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'center';
    for (const car of race.cars) {
      if (car === player) continue;
      const pos = racePosition(race, car);
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      roundRect(ctx, car.x - 22, car.y - 46, 44, 18, 9);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.fillText(`${car.name} · P${pos}`, car.x, car.y - 33);
    }
    ctx.restore();
  }

  drawHud(race, player, selectedCar) {
    const ctx = this.ctx;
    const pos = racePosition(race, player);
    const speedKmh = Math.round(player.speed * KMH_PER_UNIT);
    ctx.textBaseline = 'alphabetic';

    // Top-left: lap and position.
    ctx.fillStyle = 'rgba(10,12,20,0.72)';
    roundRect(ctx, 16, 14, 250, 84, 12);
    ctx.fill();
    ctx.fillStyle = '#ffd23f';
    ctx.font = 'bold 34px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(`LAP ${Math.min(player.lap, RACE_LAPS)}/${RACE_LAPS}`, 30, 52);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 20px sans-serif';
    ctx.fillText(`P${pos} of ${race.cars.length}`, 30, 82);

    // Top-centre: race time, best lap, last lap.
    ctx.fillStyle = 'rgba(10,12,20,0.72)';
    roundRect(ctx, VIEW_W / 2 - 150, 14, 300, 60, 12);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 26px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(formatTime(race.elapsed), VIEW_W / 2, 40);
    ctx.fillStyle = '#9fb4d8';
    ctx.font = '16px sans-serif';
    const lastLap = player.lastLap > 0 ? formatTime(player.lastLap) : '--:--.---';
    ctx.fillText(`BEST ${formatTime(player.bestLap)}   LAST ${lastLap}`, VIEW_W / 2, 63);

    // Top-right: speed and car state.
    ctx.fillStyle = 'rgba(10,12,20,0.72)';
    roundRect(ctx, VIEW_W - 196, 14, 180, 84, 12);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 40px sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(String(speedKmh), VIEW_W - 66, 56);
    ctx.font = 'bold 16px sans-serif';
    ctx.fillStyle = '#ffd23f';
    ctx.fillText('km/h', VIEW_W - 30, 56);
    ctx.fillStyle = player.offRoad ? '#ff7a5c' : '#9fb4d8';
    ctx.font = '15px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(player.offRoad ? 'OFF TRACK — SLOW!' : player.drifting ? 'DRIFT!' : selectedCar.name, VIEW_W - 106, 82);

    // Drift boost meter under the speed.
    ctx.fillStyle = 'rgba(10,12,20,0.72)';
    roundRect(ctx, VIEW_W - 196, 106, 180, 18, 9);
    ctx.fill();
    ctx.fillStyle = player.boostTime > 0 ? '#ff9d2e' : '#38b6ff';
    const boostFill = player.boostTime > 0 ? 1 : player.boost;
    roundRect(ctx, VIEW_W - 194, 108, 176 * clamp(boostFill, 0, 1), 14, 7);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(player.boostTime > 0 ? 'BOOST!' : 'DRIFT BOOST', VIEW_W - 106, 119);

    // Minimap, bottom-right.
    const b = race.track.bounds;
    const mapW = 210;
    const mapH = 150;
    const mapX = VIEW_W - mapW - 16;
    const mapY = VIEW_H - mapH - 16;
    const mapScale = Math.min(mapW / (b.maxX - b.minX), mapH / (b.maxY - b.minY));
    ctx.fillStyle = 'rgba(10,12,20,0.72)';
    roundRect(ctx, mapX - 8, mapY - 8, mapW + 16, mapH + 16, 12);
    ctx.fill();
    const mapPx = (x) => mapX + (x - b.minX) * mapScale;
    const mapPy = (y) => mapY + (y - b.minY) * mapScale;
    ctx.strokeStyle = '#565b66';
    ctx.lineWidth = 5;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    race.track.points.forEach(([x, y], i) => {
      if (i === 0) ctx.moveTo(mapPx(x), mapPy(y));
      else ctx.lineTo(mapPx(x), mapPy(y));
    });
    ctx.closePath();
    ctx.stroke();
    for (const car of race.cars) {
      ctx.fillStyle = car.color;
      ctx.beginPath();
      ctx.arc(mapPx(car.x), mapPy(car.y), car === player ? 6 : 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    // Lap flash banner, then the countdown lights and the GO message.
    if (race.playerLapFlash > 0 && race.phase === 'racing') {
      ctx.fillStyle = `rgba(255,210,63,${clamp(race.playerLapFlash, 0, 1)})`;
      ctx.font = 'bold 34px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(player.lap === RACE_LAPS ? 'FINAL LAP!' : `LAP ${player.lap}`, VIEW_W / 2, 116);
    }
    if (race.phase === 'countdown') {
      const remaining = 3 - race.phaseT;
      const lit = remaining > 2 ? 0 : remaining > 1 ? 1 : remaining > 0 ? 2 : 3;
      for (let i = 0; i < 3; i += 1) {
        const lightX = VIEW_W / 2 - 90 + i * 90;
        ctx.fillStyle = 'rgba(10,12,20,0.8)';
        ctx.beginPath();
        ctx.arc(lightX, 190, 34, 0, Math.PI * 2);
        ctx.fill();
        if (i <= lit) {
          ctx.fillStyle = '#ff3b30';
          ctx.beginPath();
          ctx.arc(lightX, 190, 26, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 15px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('READY', VIEW_W / 2, 250);
      ctx.font = 'bold 30px sans-serif';
      ctx.fillText(remaining > 0 ? `START IN ${Math.ceil(remaining)}` : 'GO!', VIEW_W / 2, 300);
    } else if (race.messageT > 0) {
      ctx.fillStyle = `rgba(255,210,63,${clamp(race.messageT, 0, 1)})`;
      ctx.font = 'bold 64px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(race.message, VIEW_W / 2, 220);
    }

    // Controls reminder, bottom-left.
    ctx.fillStyle = 'rgba(10,12,20,0.6)';
    roundRect(ctx, 16, VIEW_H - 44, 420, 28, 8);
    ctx.fill();
    ctx.fillStyle = '#dfe6f2';
    ctx.font = '13px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('WASD / arrows: drive · SPACE: drift · R: restart · P: pause · M: mute', 26, VIEW_H - 25);
  }

  drawTitle(game, mouse) {
    const ctx = this.ctx;
    const { track, carIndex, trackIndex } = game;
    ctx.fillStyle = track.def.sky;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    // The track drifts slowly behind the menu as a backdrop.
    const pan = game.titleT * 0.05;
    const panX = 1350 + Math.cos(pan) * 500;
    const panY = 850 + Math.sin(pan * 1.3) * 350;
    ctx.save();
    ctx.translate(VIEW_W / 2, VIEW_H / 2);
    ctx.scale(0.42, 0.42);
    ctx.translate(-panX, -panY);
    ctx.drawImage(this.worldCanvas, this.worldOffset.x, this.worldOffset.y);
    ctx.restore();

    ctx.fillStyle = 'rgba(8,8,18,0.55)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);

    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd23f';
    ctx.font = 'bold 72px sans-serif';
    ctx.fillText('APEX EMBER GP', VIEW_W / 2, 118);
    ctx.fillStyle = '#fff';
    ctx.font = '24px sans-serif';
    ctx.fillText('Three laps. Four cars. One checkered flag.', VIEW_W / 2, 158);

    // Track picker cards.
    const trackDefs = game.trackDefs;
    trackDefs.forEach((def, i) => {
      const x = VIEW_W / 2 - 470 + i * 480;
      const y = 200;
      const chosen = i === trackIndex;
      ctx.fillStyle = chosen ? 'rgba(255,210,63,0.95)' : 'rgba(16,20,32,0.85)';
      roundRect(ctx, x, y, 460, 120, 14);
      ctx.fill();
      ctx.fillStyle = chosen ? '#14100a' : '#fff';
      ctx.font = 'bold 28px sans-serif';
      ctx.fillText(def.name, x + 230, y + 44);
      ctx.font = '17px sans-serif';
      ctx.fillStyle = chosen ? '#3a2f10' : '#b9c4d8';
      ctx.fillText(def.tagline, x + 230, y + 76);
      ctx.font = 'bold 15px sans-serif';
      ctx.fillStyle = chosen ? '#7a4d00' : '#ffd23f';
      ctx.fillText(chosen ? '● SELECTED — click to race here' : 'click to select', x + 230, y + 104);
    });

    // Car picker cards, each with a little top-down silhouette.
    const carDefs = game.carDefs;
    carDefs.forEach((car, i) => {
      const x = VIEW_W / 2 - 470 + i * 320;
      const y = 350;
      const chosen = i === carIndex;
      ctx.fillStyle = chosen ? 'rgba(255,255,255,0.96)' : 'rgba(16,20,32,0.85)';
      roundRect(ctx, x, y, 300, 150, 14);
      ctx.fill();
      ctx.save();
      ctx.translate(x + 150, y + 52);
      ctx.fillStyle = car.dark;
      roundRect(ctx, -62, -26, 124, 52, 14);
      ctx.fill();
      ctx.fillStyle = car.color;
      roundRect(ctx, -60, -24, 120, 48, 13);
      ctx.fill();
      ctx.fillStyle = '#101826';
      roundRect(ctx, -14, -18, 32, 36, 6);
      ctx.fill();
      ctx.fillStyle = '#f5f2e8';
      ctx.beginPath();
      ctx.arc(-34, 0, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#111';
      ctx.font = 'bold 16px sans-serif';
      ctx.fillText(String(car.number), -34, 6);
      ctx.restore();
      ctx.fillStyle = chosen ? '#14100a' : '#fff';
      ctx.font = 'bold 22px sans-serif';
      ctx.fillText(car.name, x + 150, y + 116);
      ctx.font = '15px sans-serif';
      ctx.fillStyle = chosen ? '#4a3d1e' : '#b9c4d8';
      ctx.fillText(car.blurb, x + 150, y + 140);
    });

    // Start button.
    const btnX = VIEW_W / 2 - 170;
    const btnY = 540;
    const hovering = mouse.x > btnX && mouse.x < btnX + 340 && mouse.y > btnY && mouse.y < btnY + 64;
    ctx.fillStyle = hovering ? '#ffcf3d' : '#ffd23f';
    roundRect(ctx, btnX, btnY, 340, 64, 14);
    ctx.fill();
    ctx.fillStyle = '#14100a';
    ctx.font = 'bold 30px sans-serif';
    ctx.fillText('START RACE  ▶', VIEW_W / 2, btnY + 42);
    ctx.fillStyle = '#dfe6f2';
    ctx.font = '16px sans-serif';
    ctx.fillText('Arrows / WASD to drive · SPACE to drift · brake early, the hairpin bites', VIEW_W / 2, 650);
    ctx.fillText('Beat Nova, Kip and Rook over 3 laps — the field stays close, so does the finish.', VIEW_W / 2, 676);
    return {
      startButton: { x: btnX, y: btnY, w: 340, h: 64 },
      trackCards: trackDefs.map((_, i) => ({ x: VIEW_W / 2 - 470 + i * 480, y: 200, w: 460, h: 120, index: i })),
      carCards: carDefs.map((_, i) => ({ x: VIEW_W / 2 - 470 + i * 320, y: 350, w: 300, h: 150, index: i })),
    };
  }

  drawResults(race, mouse) {
    const ctx = this.ctx;
    ctx.fillStyle = 'rgba(8,10,20,0.78)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    const rows = resultRows(race);
    const playerRow = rows.find((r) => r.isPlayer);
    const won = playerRow && playerRow.position === 1;
    ctx.textAlign = 'center';
    ctx.fillStyle = won ? '#ffd23f' : '#fff';
    ctx.font = 'bold 58px sans-serif';
    ctx.fillText(won ? '🏆 YOU WIN!' : `P${playerRow.position} — RACE OVER`, VIEW_W / 2, 110);
    ctx.fillStyle = '#dfe6f2';
    ctx.font = '22px sans-serif';
    ctx.fillText(won ? 'You beat Nova, Kip and Rook to the flag.' : 'The flag fell — the pack was right behind you.', VIEW_W / 2, 148);

    const tableX = VIEW_W / 2 - 330;
    const tableY = 190;
    ctx.fillStyle = 'rgba(16,20,32,0.9)';
    roundRect(ctx, tableX, tableY, 660, 70 + rows.length * 52, 14);
    ctx.fill();
    ctx.font = 'bold 17px sans-serif';
    ctx.fillStyle = '#9fb4d8';
    ctx.textAlign = 'left';
    ctx.fillText('POS', tableX + 24, tableY + 34);
    ctx.fillText('DRIVER', tableX + 100, tableY + 34);
    ctx.fillText('TOTAL', tableX + 380, tableY + 34);
    ctx.fillText('BEST LAP', tableX + 520, tableY + 34);
    rows.forEach((row, i) => {
      const y = tableY + 62 + i * 52;
      if (row.isPlayer) {
        ctx.fillStyle = 'rgba(255,210,63,0.16)';
        roundRect(ctx, tableX + 8, y - 26, 644, 44, 8);
        ctx.fill();
      }
      ctx.fillStyle = row.isPlayer ? '#ffd23f' : '#fff';
      ctx.font = 'bold 22px sans-serif';
      ctx.fillText(`P${row.position}`, tableX + 24, y);
      ctx.fillStyle = row.color;
      ctx.beginPath();
      ctx.arc(tableX + 92, y - 7, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 20px sans-serif';
      ctx.fillText(`${row.name}${row.isPlayer ? '  (YOU)' : ''}`, tableX + 112, y);
      ctx.font = '20px sans-serif';
      ctx.fillText(row.total, tableX + 380, y);
      ctx.fillText(row.best, tableX + 520, y);
    });

    const btnX = VIEW_W / 2 - 170;
    const btnY = tableY + 96 + rows.length * 52;
    const hovering = mouse.x > btnX && mouse.x < btnX + 340 && mouse.y > btnY && mouse.y < btnY + 64;
    ctx.fillStyle = hovering ? '#ffcf3d' : '#ffd23f';
    roundRect(ctx, btnX, btnY, 340, 64, 14);
    ctx.fill();
    ctx.fillStyle = '#14100a';
    ctx.font = 'bold 28px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('RACE AGAIN  ↻', VIEW_W / 2, btnY + 42);
    ctx.fillStyle = '#b9c4d8';
    ctx.font = '15px sans-serif';
    ctx.fillText('or press R', VIEW_W / 2, btnY + 88);
    return { againButton: { x: btnX, y: btnY, w: 340, h: 64 } };
  }

  drawPaused() {
    const ctx = this.ctx;
    ctx.fillStyle = 'rgba(8,10,20,0.65)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 52px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('PAUSED', VIEW_W / 2, VIEW_H / 2 - 10);
    ctx.font = '20px sans-serif';
    ctx.fillStyle = '#dfe6f2';
    ctx.fillText('Press P to resume · R to restart', VIEW_W / 2, VIEW_H / 2 + 30);
  }
}
