// A tiny seeded random generator (mulberry32): the same seed always deals the
// same race, which is what makes the screenshot scenes reproducible.

export function createRandom(seed) {
  let state = seed >>> 0;
  return function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Random float in [min, max) from a generator made by createRandom. */
export function range(next, min, max) {
  return min + next() * (max - min);
}

/** Random integer in [min, max] inclusive. */
export function rangeInt(next, min, max) {
  return Math.floor(range(next, min, max + 1));
}

/** Pick one element of a non-empty array. */
export function pick(next, items) {
  return items[Math.floor(next() * items.length)];
}
