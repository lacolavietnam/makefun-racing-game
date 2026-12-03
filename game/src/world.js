// The race itself: the state machine (title, countdown, racing, finished),
// the clock, the player's lap bookkeeping and the dust, smoke and sparks the
// renderer draws. No DOM in here — the world can be stepped headlessly.
import { PLAYER, RACE, ROAD } from './config.js';
import { createRandom } from './random.js';
import { buildCircuit } from './track.js';
import { createGrid, hasFinished, jitterGrid, lapOf, playerPlace, standings, updatePlayer, updateRival } from './cars.js';

export const STATE_TITLE = 'title';
export const STATE_COUNTDOWN = 'countdown';
export const STATE_RACING = 'racing';
export const STATE_FINISHED = 'finished';

export const EVENT_BEEP = 'beep';
export const EVENT_GO = 'go';
export const EVENT_LAP = 'lap';
export const EVENT_BUMP = 'bump';
export const EVENT_FINISH = 'finish';

const MAX_PARTICLES = 240;

export class RaceWorld {
  constructor(seed = 7) {
    this.circuit = buildCircuit(seed);
    this.reset(seed);
  }

  /** Back to the grid: fresh cars, clock zeroed, title screen up. */
  reset(seed = 7) {
    this.seed = seed;
    this.grid = createGrid(this.circuit.length);
    jitterGrid(this.grid, seed * 31 + 5);
    this.state = STATE_TITLE;
    this.stateTime = 0;
    this.raceTime = 0;
    this.countdownLeft = RACE.countdownSeconds;
    this.lastCountdownMark = RACE.countdownSeconds;
    this.lapStartTime = 0;
    this.lapTimes = [];
    this.bestLap = 0;
    this.lastLap = 0;
    this.particles = [];
    this.nextRandom = createRandom(seed * 97 + 13);
    this.events = [];
    this.playerEvents = { offroad: false, bump: false, drift: false };
    this.finishOrder = [];
  }

  /** Title → countdown (the player pressed start). */
  beginCountdown() {
    if (this.state !== STATE_TITLE) return;
    this.state = STATE_COUNTDOWN;
    this.stateTime = 0;
    this.countdownLeft = RACE.countdownSeconds;
    this.lastCountdownMark = RACE.countdownSeconds;
  }

  /** Skip the ceremony (screenshot scenes, tests): straight to racing. */
  startRaceNow() {
    this.state = STATE_RACING;
    this.stateTime = 0;
    this.raceTime = 0;
    this.lapStartTime = 0;
  }

  /** The player's current lap, 1-based. */
  playerLap() {
    return lapOf(this.grid.player.position, this.circuit.length, RACE.laps);
  }

  /** The player's place, 1-based. */
  playerPlace() {
    return playerPlace(this.grid);
  }

  /** Final standings once the player is home; live standings before that. */
  results() {
    return standings(this.grid.all);
  }

  /** Drain the sound-and-feel events gathered since the last call. */
  takeEvents() {
    const out = this.events;
    this.events = [];
    return out;
  }

  spawnParticle(kind, position, offset, spread) {
    if (this.particles.length >= MAX_PARTICLES) this.particles.shift();
    this.particles.push({
      kind,
      position,
      offset,
      age: 0,
      life: kind === 'spark' ? 0.35 : 0.8,
      size: kind === 'spark' ? 3 : 10 + this.nextRandom() * 14,
      drift: (this.nextRandom() - 0.5) * spread,
    });
  }

  /** Particles rise, spread and fade; dead ones are dropped. */
  updateParticles(dt) {
    for (const p of this.particles) {
      p.age += dt;
      p.offset += p.drift * dt;
    }
    this.particles = this.particles.filter((p) => p.age < p.life);
  }

  /**
   * Advance the whole race one fixed step. `input` steers the player's car;
   * on the title and finish screens the field idles and the camera car coasts.
   */
  step(dt, input) {
    this.stateTime += dt;
    const player = this.grid.player;

    if (this.state === STATE_COUNTDOWN) {
      this.countdownLeft -= dt;
      const mark = Math.ceil(this.countdownLeft);
      if (mark < this.lastCountdownMark && mark > 0) {
        this.lastCountdownMark = mark;
        this.events.push(EVENT_BEEP);
      }
      if (this.countdownLeft <= 0) {
        this.state = STATE_RACING;
        this.stateTime = 0;
        this.events.push(EVENT_GO);
      }
      return;
    }

    if (this.state !== STATE_RACING && this.state !== STATE_FINISHED) return;

    if (this.state === STATE_RACING) this.raceTime += dt;

    // The player drives (or coasts home after the flag); rivals always race.
    const driving = this.state === STATE_RACING
      ? input
      : { steer: 0, throttle: false, brake: true };
    const lapBefore = Math.floor(player.position / this.circuit.length);
    this.playerEvents = updatePlayer(this, dt, driving);
    for (const rival of this.grid.rivals) updateRival(this, dt, rival);

    if (this.playerEvents.offroad) this.spawnParticle('dust', player.position - ROAD.segmentLength * 0.4, player.offset * 1.05, 0.4);
    if (this.playerEvents.drift) this.spawnParticle('smoke', player.position - ROAD.segmentLength * 0.3, player.offset, 0.2);
    if (this.playerEvents.bump) {
      this.events.push(EVENT_BUMP);
      for (let i = 0; i < 5; i += 1) this.spawnParticle('spark', player.position + ROAD.segmentLength * 0.4, player.offset, 1.4);
    }
    this.updateParticles(dt);

    // Lap bookkeeping for every car; the player's laps are timed.
    for (const car of this.grid.all) {
      if (!car.finished && hasFinished(car, this.circuit.length, RACE.laps)) {
        car.finished = true;
        car.finishTime = this.raceTime;
        this.finishOrder.push(car);
        if (car.isPlayer) {
          this.state = STATE_FINISHED;
          this.stateTime = 0;
          this.events.push(EVENT_FINISH);
        }
      }
    }
    const lapAfter = Math.floor(player.position / this.circuit.length);
    if (lapAfter > lapBefore) {
      if (lapAfter === 1) {
        // The short run from the grid to the line starts lap 1; it is not a lap time.
        this.lapStartTime = this.raceTime;
      } else if (lapAfter <= RACE.laps + 1) {
        const lapTime = this.raceTime - this.lapStartTime;
        this.lapStartTime = this.raceTime;
        this.lastLap = lapTime;
        this.lapTimes.push(lapTime);
        if (this.bestLap === 0 || lapTime < this.bestLap) this.bestLap = lapTime;
        this.events.push(EVENT_LAP);
      }
    }
  }

  /** Player speed as a fraction of the car's top speed, for the HUD and camera. */
  speedPercent() {
    return this.grid.player.speed / PLAYER.maxSpeed;
  }

  /** Player speed in km/h, as the dashboard shows it. */
  speedKmh() {
    return Math.round(this.speedPercent() * 287);
  }
}
