// Circuits for Apex Ember GP — shape, surface and the start grid.
// A circuit is a closed loop of hand-placed control points, smoothed with a
// Catmull-Rom spline and sampled into a dense centreline. Everything the
// race needs comes from that centreline: a point at any distance, the
// nearest point to a car, how hard the road bends ahead, and the grid slots.

import { clamp } from './config.js'; // maths helper

// Turn a closed loop of [x, y] control points into a dense polyline.
function smoothLoop(points, perSegment) {
  const out = [];
  const n = points.length;
  for (let s = 0; s < n; s += 1) {
    const p0 = points[(s - 1 + n) % n];
    const p1 = points[s];
    const p2 = points[(s + 1) % n];
    const p3 = points[(s + 2) % n];
    for (let k = 0; k < perSegment; k += 1) {
      const t = k / perSegment, t2 = t * t, t3 = t2 * t;
      const mix = (a, b, c, d) =>
        0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      out.push([mix(p0[0], p1[0], p2[0], p3[0]), mix(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  return out;
}

export const TRACKS = [{ // two circuits
    id: 'ember', name: 'EMBER CIRCUIT', tagline: 'Hairpin, S-curves and a long back straight',
    sky: '#1b1030', grass: '#1d4d2b', grassDark: '#173d22', road: '#33363e', roadEdge: '#e8e4d8',
    curbA: '#e23b3b', curbB: '#f5f2e8', roadHalfWidth: 62, startHeading: 0, controlPoints: [
      [420, 1420], [820, 1440], [1240, 1400], [1640, 1440], [2020, 1330], [2280, 1080],
      [2340, 740], [2200, 430], [1880, 280], [1480, 260], [1120, 300], [880, 420],
      [760, 660], [700, 900], [560, 1120], [400, 1300]],
  }, {
    id: 'crescent', name: 'CRESCENT BAY', tagline: 'Fast sweepers, a chicane and a seaside straight',
    sky: '#0e1a33', grass: '#2a5d3a', grassDark: '#21492e', road: '#383a41', roadEdge: '#efe9d6',
    curbA: '#2f7fe0', curbB: '#f5f2e8', roadHalfWidth: 66, startHeading: 0, controlPoints: [
      [380, 1180], [760, 1300], [1220, 1330], [1700, 1260], [2100, 1060], [2300, 760],
      [2220, 460], [1900, 300], [1500, 330], [1300, 560], [1080, 760], [860, 640],
      [640, 520], [420, 760], [330, 980]],
  }];

export class Track { // one circuit, sampled
  constructor(def) {
    this.def = def; this.points = smoothLoop(def.controlPoints, 14); this.count = this.points.length;
    // Cumulative distance along the loop, and a unit tangent per sample.
    this.cum = new Float64Array(this.count + 1); this.tangent = new Float64Array(this.count * 2);
    for (let k = 0; k < this.count; k += 1) {
      const here = this.points[k], next = this.points[(k + 1) % this.count];
      const dx = next[0] - here[0], dy = next[1] - here[1], len = Math.hypot(dx, dy) || 1;
      this.tangent[k * 2] = dx / len; this.tangent[k * 2 + 1] = dy / len;
      this.cum[k + 1] = this.cum[k] + len;
    }
    this.length = this.cum[this.count]; this.halfWidth = def.roadHalfWidth;

    // World extents, padded so camera and minimap have some margin.
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const [px, py] of this.points) {
      if (px < minX) minX = px;
      if (py < minY) minY = py;
      if (px > maxX) maxX = px;
      if (py > maxY) maxY = py;
    }
    this.bounds = { minX: minX - 260, minY: minY - 260, maxX: maxX + 260, maxY: maxY + 260 };
  }

  // A centreline point at a distance along the loop (wraps both ways).
  pointAt(d) {
    const w = ((d % this.length) + this.length) % this.length;
    let low = 0, high = this.count;
    while (low < high) {
      const m = (low + high) >> 1;
      if (this.cum[m + 1] < w) low = m + 1;
      else high = m;
    }
    const s = clamp(low, 0, this.count - 1);
    const span = this.cum[s + 1] - this.cum[s] || 1;
    const f = clamp((w - this.cum[s]) / span, 0, 1);
    const p0 = this.points[s], p1 = this.points[(s + 1) % this.count];
    return { x: p0[0] + (p1[0] - p0[0]) * f, y: p0[1] + (p1[1] - p0[1]) * f,
      index: s, heading: Math.atan2(this.tangent[s * 2 + 1], this.tangent[s * 2]) };
  }

  // Closest centreline sample to (px, py). Only a window around the hint is
  // searched, so a car can never jump across the loop to the far side.
  // The sideways offset is signed: positive means left of travel direction.
  locate(px, py, hint) {
    const reach = 90;
    let bi = -1, bd = Infinity;
    for (let k = -reach; k <= reach; k += 1) {
      const i = (((hint + k) % this.count) + this.count) % this.count;
      const pt = this.points[i];
      const dx = pt[0] - px, dy = pt[1] - py, d2 = dx * dx + dy * dy;
      if (d2 < bd) { bd = d2; bi = i; }
    }
    const base = this.points[bi];
    const ux = this.tangent[bi * 2], uy = this.tangent[bi * 2 + 1];
    const fwd = (px - base[0]) * ux + (py - base[1]) * uy;
    const side = (px - base[0]) * -uy + (py - base[1]) * ux;
    let dist = this.cum[bi] + fwd;
    if (dist < 0) dist += this.length;
    if (dist >= this.length) dist -= this.length;
    return { index: bi, distance: dist, lateral: side, offRoad: Math.abs(side) > this.halfWidth };
  }

  // How much the road bends `ahead` units from here, as heading change per unit.
  // Zero on a straight; the AI brakes in proportion to this.
  curvatureAt(at, ahead) {
    const pNear = this.pointAt(at + ahead * 0.4);
    const pFar = this.pointAt(at + ahead);
    const twist = Math.abs(((pFar.heading - pNear.heading + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
    return twist / Math.max(ahead * 0.6, 1);
  }

  // A grid slot behind the line: slot 0 takes pole, the rest line up two
  // abreast, each row a little further back.
  startPose(n) {
    const r = Math.floor(n / 2);
    const s = n % 2 === 0 ? -1 : 1;
    const behind = 34 + r * 52;
    const spot = this.pointAt(-behind);
    const ax = -Math.sin(spot.heading), ay = Math.cos(spot.heading);
    return { x: spot.x + ax * s * 30, y: spot.y + ay * s * 30,
      heading: spot.heading, distance: this.length - behind };
  }
}
