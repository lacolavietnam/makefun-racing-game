// The cars: the player's physics (steering, braking, off-road drag, bumps) and
// the five rival drivers, each with its own pace, curve caution and lane habits.
import { CAR_ROSTER, PLAYER, ROAD } from './config.js';
import { findSegment } from './track.js';
import { createRandom, range } from './random.js';

/** How far ahead (in z) a rival looks when deciding to brake or change lane. */
const LOOKAHEAD = ROAD.segmentLength * 6;
/** Lateral half-width of a car, in road half-width units, for bump tests. */
const CAR_HALF_WIDTH = 0.32;

/** One car on the grid. Position is absolute road distance, never wrapped. */
function makeCar(rosterIndex, gridSlot, circuitLength) {
  const roster = CAR_ROSTER[rosterIndex];
  return {
    roster,
    isPlayer: rosterIndex === 0,
    position: circuitLength - (gridSlot + 1) * ROAD.segmentLength * 2.5,
    offset: gridSlot % 2 === 0 ? -0.45 : 0.45,
    targetOffset: 0,
    speed: 0,
    topSpeed: PLAYER.maxSpeed * roster.skill,
    curveCaution: 0.55 + (rosterIndex % 3) * 0.12,
    laneBias: (rosterIndex % 3 - 1) * 0.3,
    finished: false,
    finishTime: 0,
    bumpCooldown: 0,
  };
}

/** The full grid: the player at the back, five rivals staggered ahead. */
export function createGrid(circuitLength) {
  const cars = [];
  for (let i = 0; i < CAR_ROSTER.length; i += 1) {
    cars.push(makeCar(i, CAR_ROSTER.length - 1 - i, circuitLength));
  }
  return { player: cars[0], rivals: cars.slice(1), all: cars };
}

/** Current lap number for a car (1-based, capped at the race distance). */
export function lapOf(position, circuitLength, laps) {
  return Math.max(1, Math.min(laps, Math.floor(position / circuitLength)));
}

/** True once a car has covered the whole race distance. */
export function hasFinished(car, circuitLength, laps) {
  return car.position >= circuitLength * (laps + 1);
}

/** Standings, best first: finished cars by finish time, the rest by distance covered. */
export function standings(cars) {
  return [...cars].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.position - a.position;
  });
}

/** The player's 1-based place in the standings. */
export function playerPlace(grid) {
  return standings(grid.all).indexOf(grid.player) + 1;
}

/**
 * Advance the player's car one step. `input` is {steer: -1..1, throttle, brake}.
 * Returns what happened, for sound and particles: {offroad, bump, drift}.
 */
export function updatePlayer(world, dt, input) {
  const car = world.grid.player;
  const segment = findSegment(world.circuit, car.position);
  const speedPercent = car.speed / PLAYER.maxSpeed;
  const steerAuthority = dt * 2.2 * (0.35 + speedPercent);
  const events = { offroad: false, bump: false, drift: false };

  car.offset += steerAuthority * input.steer * (input.handbrake ? 1.35 : 1);
  // The road throws the car outward in a bend; the faster, the harder.
  car.offset -= steerAuthority * speedPercent * segment.curve * PLAYER.centrifugal;
  if (Math.abs(input.steer) > 0.7 && speedPercent > 0.72) events.drift = true;
  if (input.handbrake && Math.abs(input.steer) > 0.3 && speedPercent > 0.4) events.drift = true;

  if (input.throttle) car.speed += PLAYER.accel * dt * (1 - speedPercent * 0.4);
  else if (input.brake) car.speed += PLAYER.braking * dt;
  else if (input.handbrake) car.speed += PLAYER.braking * 0.55 * dt;
  else car.speed += PLAYER.decel * dt;

  if (Math.abs(car.offset) > 1) {
    events.offroad = true;
    if (car.speed > PLAYER.offroadSpeed) car.speed += PLAYER.braking * 1.4 * dt;
    car.offset = Math.max(-2.2, Math.min(2.2, car.offset));
  }

  // Bumps: only true contact — a rival's rear bumper just ahead, overlapping
  // sideways — checks the speed, and only to a touch under the rival's pace.
  for (const rival of world.grid.rivals) {
    const dz = rival.position - car.position;
    if (dz > -ROAD.segmentLength * 0.3 && dz < ROAD.segmentLength * 0.55 && Math.abs(rival.offset - car.offset) < CAR_HALF_WIDTH * 2) {
      if (car.speed > rival.speed) {
        car.speed = rival.speed * 0.97;
        events.bump = true;
        car.offset += car.offset < rival.offset ? -0.06 : 0.06;
      }
    }
  }

  car.speed = Math.max(0, Math.min(PLAYER.maxSpeed, car.speed));
  car.position += car.speed * dt;
  return events;
}

/** The speed a rival allows itself: its pace, trimmed for the bend ahead and traffic. */
function rivalTargetSpeed(world, car) {
  let target = car.topSpeed;
  const here = findSegment(world.circuit, car.position);
  const ahead = findSegment(world.circuit, car.position + LOOKAHEAD);
  const bend = Math.max(Math.abs(here.curve), Math.abs(ahead.curve));
  target *= 1 - car.curveCaution * (bend / 6) * 0.46;
  // Traffic: a car just ahead in the same lane caps the speed.
  for (const other of world.grid.all) {
    if (other === car) continue;
    const dz = other.position - car.position;
    if (dz > 0 && dz < ROAD.segmentLength * 2.2 && Math.abs(other.offset - car.offset) < CAR_HALF_WIDTH * 1.8) {
      target = Math.min(target, other.speed * 1.02 + 40);
    }
  }
  // Rubber band, kept subtle: the field stays a field, never a parade.
  const gap = car.position - world.grid.player.position;
  if (gap < -4500) target *= 1.045;
  else if (gap > 6500) target *= 0.965;
  return target;
}

/** Advance one rival: ease toward its target speed and its racing line. */
export function updateRival(world, dt, car) {
  const target = rivalTargetSpeed(world, car);
  const rate = target > car.speed ? PLAYER.accel * 0.62 : PLAYER.braking * 0.8;
  car.speed += Math.max(-Math.abs(rate) * dt, Math.min(Math.abs(rate) * dt, target - car.speed));
  car.speed = Math.max(0, car.speed);
  car.position += car.speed * dt;

  const segment = findSegment(world.circuit, car.position);
  // Racing line: lean into the bend's inside, plus the driver's own lane habit.
  let wanted = -segment.curve * 0.09 + car.laneBias;
  // Step aside when a car is right behind and faster — the field stays close.
  for (const other of world.grid.all) {
    if (other === car) continue;
    const dz = car.position - other.position;
    if (dz > 0 && dz < ROAD.segmentLength * 1.6 && Math.abs(other.offset - car.offset) < CAR_HALF_WIDTH && other.speed > car.speed) {
      wanted += car.offset < other.offset ? -0.3 : 0.3;
    }
  }
  car.targetOffset = Math.max(-0.82, Math.min(0.82, wanted));
  car.offset += (car.targetOffset - car.offset) * Math.min(1, dt * 1.6);
}

/** Seed the grid's small per-race variation so no two races run identically. */
export function jitterGrid(grid, seed) {
  const next = createRandom(seed);
  for (const rival of grid.rivals) {
    rival.topSpeed *= range(next, 0.98, 1.0);
    rival.laneBias += range(next, -0.12, 0.12);
  }
}
