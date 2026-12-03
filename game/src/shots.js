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

/**
 * A hunter pilot for the cover: the autopilot's line, but braver — it brakes
 * later, and instead of stepping out of a rival's way it tucks in behind the
 * nearest one, so the frame ends up in traffic.
 */
function hunter(world) {
  const car = world.grid.player;
  const segment = findSegment(world.circuit, car.position);
  const ahead = findSegment(world.circuit, car.position + ROAD.segmentLength * 8);
  const bend = Math.max(Math.abs(segment.curve), Math.abs(ahead.curve));
  const speedPercent = car.speed / PLAYER.maxSpeed;

  let wanted = -segment.curve * 0.085;
  let nearest = null;
  for (const rival of world.grid.rivals) {
    const dz = rival.position - car.position;
    if (dz > 0 && (nearest === null || dz < nearest.dz)) nearest = { dz, rival };
  }
  if (nearest && nearest.dz < ROAD.segmentLength * 16) {
    // Shadow the car ahead, half a lane off its bumper: close, not touching.
    wanted = nearest.rival.offset + (car.offset <= nearest.rival.offset ? -0.32 : 0.32);
  }
  wanted = Math.max(-0.85, Math.min(0.85, wanted));
  const steer = Math.max(-1, Math.min(1, (wanted - car.offset) * 2.3));
  const paceForBend = 1 - bend * 0.038;
  let brake = speedPercent > paceForBend + 0.05;
  let throttle = !brake;
  // Keep a photographer's gap to the car ahead: close enough to fill the
  // frame, never close enough to become its bumper.
  if (nearest && nearest.dz < ROAD.segmentLength * 3.0) throttle = false;
  if (nearest && nearest.dz < ROAD.segmentLength * 1.8) brake = true;
  return { steer, throttle, brake, handbrake: false };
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
    // out — captured mid-slide, smoke boiling at the rear wheels.
    drive(world, 21);
    drive(world, 0.35, (w) => ({ steer: -0.8, throttle: true, brake: false, handbrake: true }));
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
  // cover: the final bend on lap one, in traffic — the hunter has closed on
  // the pack's tail, and the last third of a second hangs the tail out so
  // the frame has rivals ahead in the bend and fresh smoke at the wheels.
  drive(world, 11.3, hunter);
  drive(world, 0.25, (w) => ({ steer: 0.7, throttle: true, brake: false, handbrake: true }));
}
