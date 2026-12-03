// Dustline GP — shared constants: the track dimensions, the race format and
// the golden-hour palette every other file draws from.

export const VIEW = { width: 1280, height: 800 };

/** Fixed simulation step (seconds); the world never advances by wall-clock chunks. */
export const STEP = 1 / 60;

/** Road geometry, in the road's own units (the renderer projects these). */
export const ROAD = {
  segmentLength: 200, // length of one road segment
  rumbleLength: 3, // segments per red/white rumble band
  lanes: 3,
  width: 2100, // half-width of the asphalt
  cameraHeight: 1050,
  fieldOfView: 100,
  drawDistance: 300, // segments drawn ahead of the camera
  fogDensity: 5,
};

/** Player car performance. */
export const PLAYER = {
  maxSpeed: 12000, // == one segment per step at full pace
  offroadSpeed: 3000,
  accel: 2400,
  braking: -9000,
  decel: -1200,
  centrifugal: 0.26,
};

/** The race: a closed canyon circuit, three laps, six cars on the grid. */
export const RACE = {
  laps: 3,
  rivals: 5,
  countdownSeconds: 3,
  trackName: 'DUSTLINE GP',
  circuitName: 'Ember Canyon Circuit',
};

/** Golden-hour palette: violet sky, ember horizon, dark asphalt. */
export const PALETTE = {
  skyTop: '#2b1b4d',
  skyMid: '#7a2e63',
  skyLow: '#e2603f',
  sunCore: '#ffd98a',
  sunGlow: 'rgba(255, 150, 70, 0.48)',
  ridgeFar: '#4a2358',
  ridgeNear: '#33183f',
  groundA: '#8a5a33',
  groundB: '#7c4f2c',
  roadA: '#3d3a42',
  roadB: '#37343d',
  rumbleA: '#e8e3d8',
  rumbleB: '#c8352c',
  laneMarker: '#f5c542',
  startLine: '#f2f0eb',
  dust: 'rgba(214, 164, 110, 0.5)',
};

/**
 * The six liveries on the grid: the player's teal car and five rivals told
 * apart by colour, trim and a paint pattern, so a car reads as itself at
 * dossier size, across the track, without its name tag.
 */
export const CAR_ROSTER = [
  { name: 'YOU', body: '#12b5a5', trim: '#0a7c74', cabin: '#123a4d', skill: 1.0, livery: 'stripe' },
  { name: 'VEX', body: '#e23b3b', trim: '#8f1f1f', cabin: '#2b2b33', skill: 0.985, livery: 'twin' },
  { name: 'MIRA', body: '#f5c542', trim: '#a87e14', cabin: '#33302a', skill: 0.965, livery: 'check' },
  { name: 'ORO', body: '#f07f1e', trim: '#9c4f0c', cabin: '#2e2620', skill: 0.945, livery: 'slash' },
  { name: 'SABLE', body: '#8f6fe8', trim: '#5a3fb0', cabin: '#241f38', skill: 0.925, livery: 'pods' },
  { name: 'JUNIPER', body: '#7ec850', trim: '#4a7d2a', cabin: '#22301c', skill: 0.9, livery: 'hoops' },
];
