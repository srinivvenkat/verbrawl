/** The one place to change the game's name. */
export const APP_NAME = 'Verbrawl'

export const MIN_WORD = 3
export const START_OPEN = 3
export const SIT_OUT_FLIPS = 2
export const LAST_CALL_SECONDS = 10

/** Hyper space settings that players can change under Controls. */
export interface SpaceRules {
  tiles: number
  /** Seconds between tiles turning over. */
  flip: number
  /** Seconds to finish a word after claiming. */
  build: number
  /** Seconds for a Phase 2 turn. */
  turn: number
  /** Zen: no clocks. Phase 1 is played in turns too, and the game waits for a move or a pass. */
  zen?: boolean
}
/** Flat Earth settings that players can change under Controls. */
export interface FlatRules {
  /** Hexes from the middle of the map to its edge. */
  radius: number
  /** Seconds for a turn in Phase 1, and in Phase 2. */
  explore: number
  turn: number
  /** Zen: turns have no time limit. */
  zen?: boolean
}
export const SPACE: SpaceRules = { tiles: 50, flip: 5, build: 15, turn: 30 }
export const FLAT: FlatRules = { radius: 3, explore: 45, turn: 45 }

/** Phase 1 stops here even if tiles are left: every flip, the last call, and time for some claims. 7:30 with the usual settings. */
export const phase1Seconds = (r: SpaceRules) => Math.round((r.tiles - START_OPEN) * r.flip + LAST_CALL_SECONDS + r.tiles * r.build * (41 / 150))

/** Phase 2 is at most 12 turns in total. */
export const ROUNDS: Record<number, number> = { 2: 6, 3: 4, 4: 3, 5: 2, 6: 2 }

/** 48 letters. A game has one of J, Q, X or Z and a blank on top, and other sizes keep the same mix. */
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
/** Hexes uncovered on every Phase 1 turn, so Phase 1 always ends on time. Phase 2 lasts as long as in Hyper space. */
export const SCOUTS = 2
/** Most players on a map of each radius. */
export const MAP_SEATS: Record<number, number> = { 2: 2, 3: 3, 4: 4 }
export const VOWEL_SHARE = 0.42
