// Dustline GP — the loop: fixed-step simulation, canvas rendering, sound, and
// the screenshot mode (?shot=<scene>&seed=<n>) the entry's images are taken with.
import { STEP, VIEW } from './config.js';
import { RaceWorld, EVENT_LAP, STATE_FINISHED, STATE_RACING, STATE_TITLE } from './world.js';
import { render } from './render.js';
import { Input } from './input.js';
import { RaceAudio } from './audio.js';
import { stageShot } from './shots.js';

const canvas = document.getElementById('game');
canvas.width = VIEW.width;
canvas.height = VIEW.height;
const ctx = canvas.getContext('2d');
const status = document.getElementById('status');

const params = new URLSearchParams(location.search);
let seed = Number(params.get('seed') ?? 7) || 7;
const world = new RaceWorld(seed);
const input = new Input(canvas);
const audio = new RaceAudio();
const view = { steer: 0, throttle: false, banner: '', bannerTime: 0 };

function announce() {
  if (!status) return;
  if (world.state === STATE_TITLE) status.textContent = 'Dustline GP. Press Enter to race.';
  else if (world.state === STATE_FINISHED) status.textContent = `Finished. You placed ${world.playerPlace()} of 6.`;
  else status.textContent = `Lap ${world.playerLap()} of 3, position ${world.playerPlace()} of 6, ${world.speedKmh()} kilometres per hour.`;
}

function handlePresses() {
  for (const press of input.takePresses()) {
    audio.unlock();
    if (press === 'mute') audio.toggleMute();
    if (press === 'restart') {
      seed = (seed * 31 + 17) % 100000;
      world.reset(seed); // same canyon, fresh grid order and fresh luck
      world.beginCountdown();
    }
    if (press === 'start') {
      if (world.state === STATE_TITLE) world.beginCountdown();
      else if (world.state === STATE_FINISHED) {
        world.reset(seed);
        world.beginCountdown();
      }
    }
  }
}

function showLapBanner(events) {
  if (!events.includes(EVENT_LAP) || world.state !== STATE_RACING) return;
  view.banner = world.playerLap() >= 3 ? 'FINAL LAP' : `LAP ${world.playerLap()}`;
  view.bannerTime = 1.6;
}

// Screenshot mode: stage one deterministic scene, draw it, and say so.
if (params.has('shot')) {
  stageShot(params.get('shot'), world);
  view.steer = world.grid.player.offset * 0.4;
  render(ctx, world, view);
  requestAnimationFrame(() => {
    render(ctx, world, view);
    window.__shotReady = true;
  });
} else {
  let last = performance.now();
  let accumulator = 0;
  let statusClock = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    let dt = (now - last) / 1000;
    last = now;
    if (dt > 0.1) dt = 0.1;
    accumulator += dt;
    handlePresses();
    const snapshot = input.snapshot();
    view.steer = snapshot.steer;
    view.throttle = snapshot.throttle;
    while (accumulator >= STEP) {
      world.step(STEP, snapshot);
      accumulator -= STEP;
    }
    const events = world.takeEvents();
    audio.playEvents(events);
    audio.update(world, snapshot.throttle);
    showLapBanner(events);
    if (view.bannerTime > 0) {
      view.bannerTime -= dt;
      view.bannerAlpha = Math.min(1, view.bannerTime);
      if (view.bannerTime <= 0) view.banner = '';
    }
    statusClock += dt;
    if (statusClock > 0.5) {
      statusClock = 0;
      announce();
    }
    render(ctx, world, view);
  }
  requestAnimationFrame(frame);
}
