/** The one place to change the game's name. */
export const APP_NAME = 'Verbrawl'

export const MIN_WORD = 3
export const START_OPEN = 3
export const FLIP_SECONDS = 5
export const BUILD_SECONDS = 15
export const SIT_OUT_FLIPS = 2
export const LAST_CALL_SECONDS = 10
export const PHASE1_SECONDS = 7.5 * 60
export const TURN_SECONDS = 30

/** Phase 2 is at most 12 turns in total. */
export const ROUNDS: Record<number, number> = { 2: 6, 3: 4, 4: 3, 5: 2, 6: 2 }

/** 48 fixed letters, plus one of J, Q, X or Z, plus a blank. */
export const LETTER_COUNTS: Record<string, number> = {
  a: 5, b: 1, c: 1, d: 2, e: 6, f: 1, g: 2, h: 1, i: 4, k: 1, l: 2, m: 1, n: 3,
  o: 4, p: 1, r: 3, s: 2, t: 3, u: 2, v: 1, w: 1, y: 1,
}
export const RARE_LETTERS = ['j', 'q', 'x', 'z']

export const LETTER_VALUES: Record<string, number> = {
  a: 1, b: 3, c: 3, d: 2, e: 1, f: 4, g: 2, h: 4, i: 1, j: 8, k: 5, l: 1, m: 3, n: 1, o: 1,
  p: 3, q: 10, r: 1, s: 1, t: 1, u: 1, v: 4, w: 4, x: 8, y: 4, z: 10,
}

/** Flat Earth, the map mode. */
export const MAP_TURN_SECONDS = 45
/** Hexes uncovered on every Phase 1 turn, so Phase 1 always ends on time. Phase 2 lasts as long as in Hyper space. */
export const SCOUTS = 2
/** Hexes from the middle of the map to its edge, by number of players. */
export const MAP_RADIUS: Record<number, number> = { 2: 3, 3: 3, 4: 4 }
export const VOWEL_SHARE = 0.42
