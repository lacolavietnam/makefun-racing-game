// The Ember Canyon Circuit: builds the closed loop as a list of road segments,
// each with a curve, a height at both ends, a colour band and the roadside
// dressing (cacti, rocks, billboards, the start gantry) that sells the place.
import { ROAD } from './config.js';
import { createRandom, rangeInt } from './random.js';

export const SPRITE_CACTUS = 'cactus';
export const SPRITE_ROCK = 'rock';
export const SPRITE_BILLBOARD = 'billboard';
export const SPRITE_GANTRY = 'gantry';
export const SPRITE_CROWDS = 'crowds';
export const SPRITE_CHEVRON = 'chevron';

/** Curve strengths, in the road's own steering units. */
export const CURVE = { none: 0, easy: 2, medium: 4, hard: 6 };

/** One stretch of road to append: how long, how hard it bends, how high it ends. */
function section(length, curve, hill) {
  return { length, curve, hill };
}

/**
 * The circuit's shape, in order: a fast opening straight past the grandstand,
 * a climbing right-hander, the cactus esses, a dropping hairpin, the long
 * billboard back straight and a sweeping final bend onto the finish.
 */
const CIRCUIT_PLAN = [
  section(50, CURVE.none, 0),
  section(40, CURVE.easy, 20),
  section(40, CURVE.medium, 30),
  section(30, CURVE.none, 10),
  section(30, -CURVE.medium, -20),
  section(30, CURVE.medium, 0),
  section(40, -CURVE.easy, -30),
  section(25, -CURVE.hard, -10),
  section(25, CURVE.none, -20),
  section(60, CURVE.easy, 10),
  section(40, -CURVE.medium, 20),
  section(40, CURVE.none, 0),
  section(35, CURVE.hard, 10),
  section(35, -CURVE.easy, -10),
  section(50, CURVE.none, 0),
];

function easeIn(a, b, t) {
  return a + (b - a) * t * t;
}
function easeInOut(a, b, t) {
  return a + (b - a) * (-Math.cos(t * Math.PI) / 2 + 0.5);
}

/** Append one plan section to the segment list, easing curve and height in and out. */
function addSection(segments, plan, startY) {
  const startIndex = segments.length;
  const endY = startY + plan.hill * ROAD.segmentLength * 0.06;
  const total = plan.length;
  for (let n = 0; n < total; n += 1) {
    const t = n / total;
    const curve = easeInOut(segments.length === 0 ? 0 : segments[segments.length - 1].curve, plan.curve, Math.min(1, (n + 1) / Math.min(total, 25)));
    const y = easeIn(startY, endY, t);
    const nextY = easeIn(startY, endY, (n + 1) / total);
    segments.push({
      index: startIndex + n,
      curve,
      p1: { world: { y, z: (startIndex + n) * ROAD.segmentLength }, camera: {}, screen: {} },
      p2: { world: { y: nextY, z: (startIndex + n + 1) * ROAD.segmentLength }, camera: {}, screen: {} },
      band: Math.floor((startIndex + n) / ROAD.rumbleLength) % 2,
      sprites: [],
      cars: [],
      startLine: false,
    });
  }
  return endY;
}

/** Dress the roadside: cacti and rocks in the desert, billboards and crowds near the start. */
function dressRoadside(segments, seed) {
  const next = createRandom(seed);
  for (let n = 0; n < segments.length; n += 1) {
    const segment = segments[n];
    if (n % 5 === 0) {
      segment.sprites.push({ kind: SPRITE_CACTUS, offset: rangeInt(next, 2, 4) * (next() < 0.5 ? -1 : 1), variant: rangeInt(next, 0, 2) });
    }
    if (n % 8 === 0) {
      segment.sprites.push({ kind: SPRITE_ROCK, offset: rangeInt(next, 2, 3) * (next() < 0.5 ? -1 : 1), variant: rangeInt(next, 0, 2) });
    }
    if (n % 90 === 45) {
      segment.sprites.push({ kind: SPRITE_BILLBOARD, offset: -3.2, variant: rangeInt(next, 0, 2) });
    }
    if (n % 90 === 12) {
      segment.sprites.push({ kind: SPRITE_BILLBOARD, offset: 3.2, variant: rangeInt(next, 0, 2) });
    }
    // Corner boards on the hard bends: three in a row on the outside, arrows
    // pointing the way the road is about to go (variant 0 = left, 1 = right).
    // A positive curve bends right on screen, so its outside is the left.
    if (Math.abs(segment.curve) >= 5 && n % 4 === 0) {
      const bendsRight = segment.curve > 0;
      segment.sprites.push({ kind: SPRITE_CHEVRON, offset: bendsRight ? -2.5 : 2.5, variant: bendsRight ? 1 : 0 });
    }
  }
  // The start/finish straight: gantry over the line, crowd banks on both sides.
  segments[2].sprites.push({ kind: SPRITE_GANTRY, offset: 0, variant: 0 });
  for (const n of [0, 1, 2, 3, 4]) {
    segments[n].sprites.push({ kind: SPRITE_CROWDS, offset: -2.6, variant: 0 });
    segments[n].sprites.push({ kind: SPRITE_CROWDS, offset: 2.6, variant: 1 });
  }
  // Spectators gather at the hairpin and the final bend too.
  for (const n of [264, 265, 266, 267]) {
    segments[n].sprites.push({ kind: SPRITE_CROWDS, offset: -2.7, variant: 1 });
  }
  for (const n of [452, 453, 454]) {
    segments[n].sprites.push({ kind: SPRITE_CROWDS, offset: 2.7, variant: 0 });
  }
  // Two more boards out in the country, far from the start and the final
  // bend: one on the drop past the esses, one on the back straight.
  segments[205].sprites.push({ kind: SPRITE_BILLBOARD, offset: -3.4, variant: 2 });
  segments[340].sprites.push({ kind: SPRITE_BILLBOARD, offset: 3.4, variant: 1 });
  segments[0].startLine = true;
}

/**
 * Build the whole circuit. Returns the segments, the full lap length and the
 * segment the finish line is painted on.
 */
export function buildCircuit(seed = 7) {
  const segments = [];
  let y = 0;
  for (const plan of CIRCUIT_PLAN) y = addSection(segments, plan, y);
  // Close the loop smoothly: ease the last section's height back to the start's.
  const last = segments[segments.length - 1];
  const fixFrom = segments.length - 25;
  for (let n = fixFrom; n < segments.length; n += 1) {
    const t = (n - fixFrom) / 25;
    segments[n].p1.world.y *= 1 - t;
    segments[n].p2.world.y *= 1 - (n + 1 - fixFrom) / 25;
  }
  last.p2.world.y = 0;
  dressRoadside(segments, seed);
  return {
    segments,
    length: segments.length * ROAD.segmentLength,
    startSegment: segments[0],
  };
}

/** The segment holding road position z (wraps around the loop). */
export function findSegment(circuit, z) {
  const count = circuit.segments.length;
  const index = Math.floor(z / ROAD.segmentLength) % count;
  return circuit.segments[(index + count) % count];
}

/** Percent of one lap covered by road position z, in [0, 1). */
export function lapProgress(circuit, z) {
  const wrapped = ((z % circuit.length) + circuit.length) % circuit.length;
  return wrapped / circuit.length;
}
