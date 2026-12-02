// Circuits for Apex Ember GP — shape, surface and start grid.
// A circuit is a closed loop of hand-placed control points, smoothed with a
// Catmull-Rom spline and sampled into a dense centreline. Everything the
// race needs comes from that centreline: a point at any distance, the
// nearest point to a car, how hard the road bends ahead, and the grid slots.

import { clamp } from './config.js';

// Smooth a closed loop of [x, y] control points into a dense polyline.
function smoothLoop(control, perSegment) {
  const sampled = [];
  const total = control.length;
  for (let seg = 0; seg < total; seg += 1) {
    const before = control[(seg - 1 + total) % total];
    const start = control[seg];
    const end = control[(seg + 1) % total];
    const after = control[(seg + 2) % total];
    for (let step = 0; step < perSegment; step += 1) {
      const u = step / perSegment;
      const u2 = u * u;
      const u3 = u2 * u;
      const blend = (c0, c1, c2, c3) =>
        0.5 * (2 * c1 + (-c0 + c2) * u + (2 * c0 - 5 * c1 + 4 * c2 - c3) * u2 + (-c0 + 3 * c1 - 3 * c2 + c3) * u3);
      sampled.push([blend(before[0], start[0], end[0], after[0]), blend(before[1], start[1], end[1], after[1])]);
    }
  }
  return sampled;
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
  constructor(definition) {
    this.def = definition;
    this.points = smoothLoop(definition.controlPoints, 14);
    this.count = this.points.length;
    // Cumulative distance along the loop, plus a unit tangent per sample.
    this.cum = new Float64Array(this.count + 1);
    this.tangent = new Float64Array(this.count * 2);
    for (let i = 0; i < this.count; i += 1) {
      const here = this.points[i];
      const next = this.points[(i + 1) % this.count];
      const dx = next[0] - here[0];
      const dy = next[1] - here[1];
      const len = Math.hypot(dx, dy) || 1;
      this.tangent[i * 2] = dx / len;
      this.tangent[i * 2 + 1] = dy / len;
      this.cum[i + 1] = this.cum[i] + len;
    }
    this.length = this.cum[this.count];
    this.halfWidth = definition.roadHalfWidth;

    // World extents, padded so the camera and minimap have some margin.
    let lowX = Infinity;
    let lowY = Infinity;
    let highX = -Infinity;
    let highY = -Infinity;
    for (const [x, y] of this.points) {
      if (x < lowX) lowX = x;
      if (y < lowY) lowY = y;
      if (x > highX) highX = x;
      if (y > highY) highY = y;
    }
    this.bounds = { minX: lowX - 260, minY: lowY - 260, maxX: highX + 260, maxY: highY + 260 };
  }

  // Centreline point at a distance along the loop (wraps both ways).
  pointAt(distance) {
    const wrapped = ((distance % this.length) + this.length) % this.length;
    let lo = 0;
    let hi = this.count;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.cum[mid + 1] < wrapped) lo = mid + 1;
      else hi = mid;
    }
    const seg = clamp(lo, 0, this.count - 1);
    const segLen = this.cum[seg + 1] - this.cum[seg] || 1;
    const frac = clamp((wrapped - this.cum[seg]) / segLen, 0, 1);
    const from = this.points[seg];
    const to = this.points[(seg + 1) % this.count];
    return {
      x: from[0] + (to[0] - from[0]) * frac,
      y: from[1] + (to[1] - from[1]) * frac,
      index: seg,
      heading: Math.atan2(this.tangent[seg * 2 + 1], this.tangent[seg * 2]),
    };
  }

  // Closest centreline sample to (x, y). Only a window around the hint is
  // searched, so a car can never jump across the loop to the far side.
  // Sideways offset is signed: positive means left of travel direction.
  locate(x, y, hintIndex) {
    const span = 90;
    let bestIndex = -1;
    let bestDist2 = Infinity;
    for (let k = -span; k <= span; k += 1) {
      const i = (((hintIndex + k) % this.count) + this.count) % this.count;
      const p = this.points[i];
      const dx = p[0] - x;
      const dy = p[1] - y;
      const d2 = dx * dx + dy * dy;
      if (d2 < bestDist2) {
        bestDist2 = d2;
        bestIndex = i;
      }
    }
    const anchor = this.points[bestIndex];
    const tx = this.tangent[bestIndex * 2];
    const ty = this.tangent[bestIndex * 2 + 1];
    const along = (x - anchor[0]) * tx + (y - anchor[1]) * ty;
    const sideways = (x - anchor[0]) * -ty + (y - anchor[1]) * tx;
    let distance = this.cum[bestIndex] + along;
    if (distance < 0) distance += this.length;
    if (distance >= this.length) distance -= this.length;
    return { index: bestIndex, distance, lateral: sideways, offRoad: Math.abs(sideways) > this.halfWidth };
  }

  // Bend of the road `ahead` units from here, as heading change per unit.
  // Zero on a straight; the AI brakes in proportion to this.
  curvatureAt(distance, ahead) {
    const near = this.pointAt(distance + ahead * 0.4);
    const far = this.pointAt(distance + ahead);
    const turn = Math.abs(((far.heading - near.heading + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
    return turn / Math.max(ahead * 0.6, 1);
  }

  // Grid slot behind the line: slot 0 takes pole, the rest line up two
  // abreast, each row a little further back.
  startPose(slot) {
    const row = Math.floor(slot / 2);
    const side = slot % 2 === 0 ? -1 : 1;
    const back = 34 + row * 52;
    const line = this.pointAt(-back);
    const nx = -Math.sin(line.heading);
    const ny = Math.cos(line.heading);
    return {
      x: line.x + nx * side * 30,
      y: line.y + ny * side * 30,
      heading: line.heading,
      distance: this.length - back,
    };
  }
}
