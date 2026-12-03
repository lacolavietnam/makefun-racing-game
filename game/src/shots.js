// The screenshot scenes behind ?shot=cover|start|curve|finish. Each plays the
// real race forward from a fresh world with a steady autopilot at the wheel,
// so every frame is a moment the game itself can produce, and the same seed
// always stages the same frame.
import { PLAYER, ROAD } from './config.js';
import { findSegment } from './track.js';
import { STATE_FINISHED } from './world.js';

const STEP = 1 / 60;

/**
 * A calm club-driver autopilot: hold the racing line, brake for the hard
 * bends, and step out of a rival's way instead of into it.
 */
function autopilot(world) {
  const car = world.grid.player;
  const segment = findSegment(world.circuit, car.position);
  const ahead = findSegment(world.circuit, car.position + ROAD.segmentLength * 8);
  const bend = Math.max(Math.abs(segment.curve), Math.abs(ahead.curve));
  const speedPercent = car.speed / PLAYER.maxSpeed;

  let wanted = -segment.curve * 0.085;
  for (const rival of world.grid.rivals) {
    const dz = rival.position - car.position;
    if (dz > 0 && dz < ROAD.segmentLength * 1.8 && Math.abs(rival.offset - car.offset) < 0.5) {
      wanted = rival.offset + (car.offset <= rival.offset ? -0.75 : 0.75);
    }
  }
  wanted = Math.max(-0.8, Math.min(0.8, wanted));
  const steer = Math.max(-1, Math.min(1, (wanted - car.offset) * 2.4));
  // Brake early, like the game asks a human to: each bend has its own pace.
  const paceForBend = 1 - bend * 0.052;
  const brake = speedPercent > paceForBend + 0.04;
  return { steer, throttle: !brake && speedPercent < paceForBend + 0.12, brake, handbrake: false };
}

function drive(world, seconds, pilot = autopilot) {
  const steps = Math.round(seconds / STEP);
  for (let i = 0; i < steps; i += 1) world.step(STEP, pilot(world));
}

/** Stage the named scene on a fresh world (already reset by the caller). */
export function stageShot(name, world) {
  if (name === 'start') {
    // On the grid, lights lit, the gantry overhead: the start that feels like a start.
    world.beginCountdown();
    drive(world, 0.45, () => ({ steer: 0, throttle: false, brake: false, handbrake: false }));
    return;
  }
  world.startRaceNow();
  if (name === 'curve') {
    // Half a lap in, committed to a bend with the handbrake pulling the tail
    // out — a short, caught slide, smoke at the rear wheels, still on the road.
    drive(world, 21);
    drive(world, 0.3, (w) => ({ steer: -0.8, throttle: true, brake: false, handbrake: true }));
    drive(world, 0.25, (w) => ({ steer: 0.55, throttle: true, brake: false, handbrake: false }));
    return;
  }
  if (name === 'finish') {
    // The whole race, driven out: the results panel over the canyon.
    let guard = 0;
    while (world.state !== STATE_FINISHED && guard < 60 * 240) {
      world.step(STEP, autopilot(world));
      guard += 1;
    }
    drive(world, 0.8, () => ({ steer: 0, throttle: false, brake: true, handbrake: false }));
    return;
  }
  // cover: lap one, in traffic, the field still bunched and the canyon open.
  drive(world, 13.5);
}
