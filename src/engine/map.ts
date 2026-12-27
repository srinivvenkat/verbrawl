import { LETTER_COUNTS, MAP_RADIUS, RARE_LETTERS, ROUNDS, SCOUTS, VOWEL_SHARE } from './config'
import type { Dictionary, Verdict } from './dictionary'
import { applyMove, checkSpelling, stolenStandsAlone, type GameState, type Move, type Spelling } from './game'
import { makeRng, shuffle } from './rng'

/** Flat Earth: every tile stays on its own hex, so a tile's id is also its place on the map. */
export interface MapState extends GameState {
  radius: number
  /** Each player's starting letters that are not in a word yet. Nobody can steal them. */
  home: number[][]
  /** The corner each player starts from. It counts as their land for good. */
  corners: number[]
  /** Hexes the current player still has to uncover. Only in Phase 1. */
  scouts: number
}

export interface MapMove extends Move {
  /** Starting letters used in the move. */
  home: number[]
}

export interface Hex { q: number; r: number }
interface Grid { hexes: Hex[]; near: number[][]; centre: number }

const SIDES = [[1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1]]
/** Which corners are used, by number of players. Player 0 is at the bottom left. */
const CORNERS: Record<number, number[]> = { 2: [2, 5], 3: [2, 4, 0], 4: [2, 4, 5, 1] }

const grids = new Map<number, Grid>()
export function grid(radius: number): Grid {
  let g = grids.get(radius)
  if (!g) {
    const hexes: Hex[] = []
    for (let r = -radius; r <= radius; r++)
      for (let q = -radius; q <= radius; q++) if (Math.abs(q + r) <= radius) hexes.push({ q, r })
    const at = new Map(hexes.map((h, i) => [`${h.q},${h.r}`, i]))
    const near = hexes.map((h) => SIDES.flatMap(([q, r]) => at.get(`${h.q + q},${h.r + r}`) ?? []))
    grids.set(radius, (g = { hexes, near, centre: at.get('0,0')! }))
  }
  return g
}

export const isVowel = (letter: string) => 'aeiou'.includes(letter)

export function createMapGame(seed: number, names: string[]): MapState {
  const rng = makeRng(seed)
  const radius = MAP_RADIUS[names.length]
  const { hexes, near, centre } = grid(radius)
  const bag = shuffle(Object.entries(LETTER_COUNTS).flatMap(([l, n]) => Array<string>(n * 2).fill(l)), rng)
  const vowels = bag.filter(isVowel)
  const consonants = bag.filter((l) => !isVowel(l))

  // Everyone starts with two vowels and two consonants. The wild tile lies open at the North Pole.
  const letters = Array<string>(hexes.length).fill('')
  const corners = CORNERS[names.length].map((side) =>
    hexes.findIndex((h) => h.q === SIDES[side][0] * radius && h.r === SIDES[side][1] * radius))
  const home = corners.map((c) => [c, ...near[c]])
  for (const land of home) shuffle([...land], rng).forEach((id, i) => (letters[id] = (i < 2 ? vowels : consonants).pop()!))
  const taken = new Set([centre, ...home.flat()])
  const rest = shuffle(hexes.map((_, id) => id).filter((id) => !taken.has(id)), rng)
  const vowelsLeft = Math.round((hexes.length - 1) * VOWEL_SHARE) - 2 * names.length
  consonants.push(...RARE_LETTERS)
  shuffle(consonants, rng)
  rest.forEach((id, i) => (letters[id] = (i < vowelsLeft ? vowels : consonants).pop()!))

  return {
    tiles: letters.map((letter, id) => ({ id, letter })),
    closed: rest, open: [centre], radius, home, corners, scouts: SCOUTS,
    players: names.map((name, id) => ({ id, name, words: [], sitOut: 0, resigned: false })),
    phase: 1, turn: Math.floor(rng() * names.length), turnsTaken: 0, maxTurns: ROUNDS[names.length] * names.length,
    passes: 0, nextWordId: 1, winners: [], log: [],
  }
}

/** Every hex the player holds, plus their corner. */
export const landOf = (s: MapState, player: number) =>
  new Set([s.corners[player], ...s.home[player], ...s.players[player].words.flatMap((w) => w.tiles)])

/** Every hex next to the player's land. */
export function borderOf(s: MapState, player: number): Set<number> {
  const land = landOf(s, player)
  const { near } = grid(s.radius)
  return new Set([...land].flatMap((id) => near[id]).filter((id) => !land.has(id)))
}

/** The word holding a player's corner letter is their capital. It cannot be stolen, so nobody is ever wiped out. */
export const isCapital = (s: MapState, player: number, w: Spelling) => w.tiles.includes(s.corners[player])

export function checkMapMove(s: MapState, dict: Dictionary, player: number, move: MapMove): Verdict {
  const no = (reason: string): Verdict => ({ ok: false, reason })
  const me = s.players[player]
  if (s.phase === 'over' || me.resigned) return no('The game is over')
  if (s.phase === 1 && move.steal) return no('Stealing starts in Phase 2, once every hex is uncovered')
  if (s.phase === 1 && move.kind === 'discard') return no('You can only let go of letters in Phase 2')
  const own = move.own.map((id) => me.words.find((w) => w.id === id))
  if (own.some((w) => !w) || new Set(move.own).size !== own.length) return no('That word is no longer yours')
  if (move.home.some((id) => !s.home[player].includes(id))) return no('That letter is not one of your starting letters')
  const border = borderOf(s, player)
  if (move.open.some((id) => !s.open.includes(id))) return no('One of those letters has been taken')
  if (move.open.some((id) => !border.has(id))) return no('You can only use letters that touch your land')

  const pool = [...own.flatMap((w) => w!.tiles), ...move.home, ...move.open]
  const stolen = move.steal && s.players[move.steal.from]?.words.find((w) => w.id === move.steal!.word)
  if ((move.kind === 'steal') !== !!move.steal) return no('Pick a word to steal')
  if (move.steal) {
    if (move.steal.from === player) return no('You cannot steal from yourself')
    if (!stolen) return no('That word is gone')
    const shown = stolen.text.toUpperCase()
    if (stolen.safe) return no(`${shown} is protected until its owner has had a turn`)
    if (!stolen.tiles.some((id) => border.has(id) || id === s.corners[player])) return no(`${shown} does not touch your land`)
    if (isCapital(s, move.steal.from, stolen)) return no(`${shown} is a capital, so it cannot be stolen`)
    if (move.open.length) return no('Open letters cannot be used in a steal')
    pool.push(...stolen.tiles)
  }
  if (move.kind === 'claim' && !move.open.length && !move.home.length) return no('Add at least one new letter')
  if (move.kind === 'discard' && move.open.length) return no('Take letters or give them up, not both')

  const placed = move.words.flatMap((w) => w.tiles)
  const poolSet = new Set(pool)
  if (new Set(placed).size !== placed.length || poolSet.size !== pool.length || placed.some((id) => !poolSet.has(id)) ||
    [...move.home, ...move.open].some((id) => !placed.includes(id)))
    return no('Those letters do not match the move')
  const left = pool.length - placed.length
  if (move.kind === 'discard' && !left) return no('Leave out at least one letter to give up')
  if (move.kind !== 'discard' && left) return no(left === 1 ? 'One letter is left over' : `${left} letters are left over`)

  const spelled = checkSpelling(s, dict, move.words)
  if (!spelled.ok) return spelled
  if (stolen && (!(own.length || move.home.length) || stolenStandsAlone(stolen, move.words)))
    return no(`Combine ${stolen.text.toUpperCase()} with your own letters. An anagram is not enough`)
  return { ok: true }
}

export function applyMapMove(s: MapState, player: number, move: MapMove): void {
  s.home[player] = s.home[player].filter((id) => !move.home.includes(id))
  applyMove(s, player, move)
}

/** The hidden hexes a player may uncover: those next to their land or, when there are none, any at all. */
export function scoutable(s: MapState, player: number): number[] {
  if (s.phase !== 1 || s.turn !== player || !s.scouts) return []
  const border = borderOf(s, player)
  const near = s.closed.filter((id) => border.has(id))
  return near.length ? near : s.closed
}

export function scout(s: MapState, id: number): void {
  s.closed = s.closed.filter((t) => t !== id)
  s.open.push(id)
  s.scouts--
}
