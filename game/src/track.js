// Track definitions and geometry for Apex Ember GP.
// A track is a closed Catmull-Rom loop of control points, sampled into a dense
// centreline. The race asks the track: where am I on it, how wide is the road
// here, which way does it bend next, and did I cross the finish line.

import { clamp } from './config.js';

function catmullRom(points, samplesPerSegment) {
  const out = [];
  const n = points.length;
  for (let i = 0; i < n; i += 1) {
    const p0 = points[(i - 1 + n) % n];
    const p1 = points[i];
    const p2 = points[(i + 1) % n];
    const p3 = points[(i + 2) % n];
    for (let s = 0; s < samplesPerSegment; s += 1) {
      const t = s / samplesPerSegment;
      const t2 = t * t;
      const t3 = t2 * t;
      out.push([
        0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
        0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
      ]);
    }
  }
  return out;
}

export const TRACKS = [
  {
    id: 'ember',
    name: 'EMBER CIRCUIT',
    tagline: 'Hairpin, S-curves and a long back straight',
    sky: '#1b1030',
    grass: '#1d4d2b',
    grassDark: '#173d22',
    road: '#33363e',
    roadEdge: '#e8e4d8',
    curbA: '#e23b3b',
    curbB: '#f5f2e8',
    controlPoints: [
      [420, 1420], [820, 1440], [1240, 1400], [1640, 1440], [2020, 1330],
      [2280, 1080], [2340, 740], [2200, 430], [1880, 280], [1480, 260],
      [1120, 300], [880, 420], [760, 660], [700, 900], [560, 1120], [400, 1300],
    ],
    roadHalfWidth: 62,
    startHeading: 0,
  },
  {
    id: 'crescent',
    name: 'CRESCENT BAY',
    tagline: 'Fast sweepers, a chicane and a seaside straight',
    sky: '#0e1a33',
    grass: '#2a5d3a',
    grassDark: '#21492e',
    road: '#383a41',
    roadEdge: '#efe9d6',
    curbA: '#2f7fe0',
    curbB: '#f5f2e8',
    controlPoints: [
      [380, 1180], [760, 1300], [1220, 1330], [1700, 1260], [2100, 1060],
      [2300, 760], [2220, 460], [1900, 300], [1500, 330], [1300, 560],
      [1080, 760], [860, 640], [640, 520], [420, 760], [330, 980],
    ],
    roadHalfWidth: 66,
    startHeading: 0,
  },
];

export class Track {
  constructor(def) {
    this.def = def;
    this.points = catmullRom(def.controlPoints, 14);
    this.count = this.points.length;
    this.cum = new Float64Array(this.count + 1);
    this.tangent = new Float64Array(this.count * 2);
    for (let i = 0; i < this.count; i += 1) {
      const a = this.points[i];
      const b = this.points[(i + 1) % this.count];
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const len = Math.hypot(dx, dy) || 1;
      this.tangent[i * 2] = dx / len;
      this.tangent[i * 2 + 1] = dy / len;
      this.cum[i + 1] = this.cum[i] + len;
    }
    this.length = this.cum[this.count];
    this.halfWidth = def.roadHalfWidth;
    // Bounds for the camera and the minimap.
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const [x, y] of this.points) {
      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      maxX = Math.max(maxX, x);
      maxY = Math.max(maxY, y);
    }
    this.bounds = { minX: minX - 260, minY: minY - 260, maxX: maxX + 260, maxY: maxY + 260 };
  }

  pointAt(distance) {
    const d = ((distance % this.length) + this.length) % this.length;
    let lo = 0;
    let hi = this.count;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.cum[mid + 1] < d) lo = mid + 1;
      else hi = mid;
    }
    const i = clamp(lo, 0, this.count - 1);
    const segLen = this.cum[i + 1] - this.cum[i] || 1;
    const t = clamp((d - this.cum[i]) / segLen, 0, 1);
    const a = this.points[i];
    const b = this.points[(i + 1) % this.count];
    return { x: a[0] + (b[0] - a[0]) * t, y: a[1] + (b[1] - a[1]) * t, index: i, heading: Math.atan2(this.tangent[i * 2 + 1], this.tangent[i * 2]) };
  }

  // Nearest centreline sample to (x, y), searching a window around a hint index
  // so a car never snaps across the loop. Returns distance along the track and
  // the signed sideways offset (positive = left of the direction of travel).
  locate(x, y, hintIndex) {
    const window = 90;
    let best = -1;
    let bestD2 = Infinity;
    for (let k = -window; k <= window; k += 1) {
      const i = (((hintIndex + k) % this.count) + this.count) % this.count;
      const p = this.points[i];
      const dx = p[0] - x;
      const dy = p[1] - y;
      const d2 = dx * dx + dy * dy;
      if (d2 < bestD2) {
        bestD2 = d2;
        best = i;
      }
    }
    const p = this.points[best];
    const tx = this.tangent[best * 2];
    const ty = this.tangent[best * 2 + 1];
    const along = (x - p[0]) * tx + (y - p[1]) * ty;
    const lateral = (x - p[0]) * -ty + (y - p[1]) * tx;
    let distance = this.cum[best] + along;
    if (distance < 0) distance += this.length;
    if (distance >= this.length) distance -= this.length;
    return { index: best, distance, lateral, offRoad: Math.abs(lateral) > this.halfWidth };
  }

  // How sharply the road bends `ahead` metres from here: 0 = straight.
  curvatureAt(distance, ahead) {
    const a = this.pointAt(distance + ahead * 0.4);
    const b = this.pointAt(distance + ahead);
    return Math.abs(((b.heading - a.heading + Math.PI * 3) % (Math.PI * 2)) - Math.PI) / Math.max(ahead * 0.6, 1);
  }

  startPose(slot) {
    // Grid slots behind the line: slot 0 is pole, the rest fan out two abreast.
    const row = Math.floor(slot / 2);
    const side = slot % 2 === 0 ? -1 : 1;
    const back = 34 + row * 52;
    const p = this.pointAt(-back);
    const nx = -Math.sin(p.heading);
    const ny = Math.cos(p.heading);
    return { x: p.x + nx * side * 30, y: p.y + ny * side * 30, heading: p.heading, distance: this.length - back };
  }
}
