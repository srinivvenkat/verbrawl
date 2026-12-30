import { LETTER_COUNTS, LETTER_VALUES, RARE_LETTERS, ROUNDS, SIT_OUT_FLIPS, SPACE, START_OPEN } from './config'
import type { Dictionary, Verdict } from './dictionary'
import { makeRng, shuffle, type Rng } from './rng'

export interface Tile {
  id: number
  /** Lower-case letter, or '' for the blank. */
  letter: string
}

/** A word laid out in tiles. `text` gives the letter each tile stands for. */
export interface Spelling {
  tiles: number[]
  text: string
}

export interface Word extends Spelling {
  id: number
  /** A word made by stealing is safe until its owner has had another turn. */
  safe?: boolean
}

export interface Player {
  id: number
  name: string
  words: Word[]
  /** Flips left to sit out after a failed claim. */
  sitOut: number
  resigned: boolean
}

export type MoveKind = 'discard' | 'claim' | 'steal'

export interface Move {
  kind: MoveKind
  /** The player's own words that go into the move. */
  own: number[]
  /** Open tiles taken from the no man's zone. */
  open: number[]
  steal?: { from: number; word: number }
  /** The words laid down in their place. */
  words: Spelling[]
}

export interface GameEvent {
  kind: MoveKind | 'fail' | 'pass' | 'resign' | 'phase2' | 'over'
  player: number
  made?: string[]
  used?: string[]
  stolen?: string
  from?: number
  dropped?: number
}

export interface GameState {
  tiles: Tile[]
  closed: number[]
  open: number[]
  players: Player[]
  phase: 1 | 2 | 'over'
  turn: number
  turnsTaken: number
  maxTurns: number
  passes: number
  nextWordId: number
  winners: number[]
  log: GameEvent[]
}

const no = (reason: string): Verdict => ({ ok: false, reason })
const YES: Verdict = { ok: true }

/** `count` letters in the usual mix of vowels and consonants. */
function drawLetters(count: number, rng: Rng): string[] {
  const all = Object.entries(LETTER_COUNTS).flatMap(([l, n]) => Array<string>(n).fill(l))
  if (count === all.length) return all
  const bag = shuffle(Array<string[]>(Math.ceil(count / all.length)).fill(all).flat(), rng)
  const vowel = (l: string) => 'aeiou'.includes(l)
  const vowels = Math.round((count * all.filter(vowel).length) / all.length)
  return [...bag.filter(vowel).slice(0, vowels), ...bag.filter((l) => !vowel(l)).slice(0, count - vowels)]
}

export function createGame(seed: number, names: string[], count = SPACE.tiles): GameState {
  const rng = makeRng(seed)
  const letters = drawLetters(count - 2, rng)
  letters.push(RARE_LETTERS[Math.floor(rng() * RARE_LETTERS.length)], '')
  const tiles = shuffle(letters, rng).map((letter, id) => ({ id, letter }))
  const closed = tiles.map((t) => t.id)
  const open = closed.splice(-START_OPEN)
  return {
    tiles, closed, open,
    players: names.map((name, id) => ({ id, name, words: [], sitOut: 0, resigned: false })),
    phase: 1, turn: 0, turnsTaken: 0, maxTurns: ROUNDS[names.length] * names.length,
    passes: 0, nextWordId: 1, winners: [], log: [],
  }
}

export const tileValue = (t: Tile) => (t.letter ? LETTER_VALUES[t.letter] : 0)

export const wordScore = (s: GameState, w: Spelling) =>
  w.tiles.reduce((sum, id) => sum + tileValue(s.tiles[id]), 0) * w.tiles.length

export const playerScore = (s: GameState, p: number) =>
  s.players[p].words.reduce((sum, w) => sum + wordScore(s, w), 0)

const sorted = (text: string) => [...text].sort().join('')

/** True if some of the new words use exactly the stolen letters, so nothing was combined. */
export function stolenStandsAlone(stolen: Spelling, words: Spelling[]): boolean {
  const letters = sorted(stolen.text)
  const ids = new Set(stolen.tiles)
  for (let pick = 1; pick < 1 << words.length; pick++) {
    const chosen = words.filter((_, i) => pick & (1 << i))
    if (sorted(chosen.map((w) => w.text).join('')) === letters) return true
    const tiles = chosen.flatMap((w) => w.tiles)
    if (tiles.length === ids.size && tiles.every((t) => ids.has(t))) return true
  }
  return false
}

/** Every word must match its tiles and be in the dictionary. */
export function checkSpelling(s: GameState, dict: Dictionary, words: Spelling[]): Verdict {
  for (const w of words) {
    const fits = w.text.length === w.tiles.length &&
      w.tiles.every((id, i) => (s.tiles[id].letter ? s.tiles[id].letter === w.text[i] : /[a-z]/.test(w.text[i])))
    if (!fits) return no('Choose a letter for the blank')
    const verdict = dict.check(w.text)
    if (!verdict.ok) return verdict
  }
  return YES
}

/** Checks a move against every rule except whose turn it is. */
export function checkMove(s: GameState, dict: Dictionary, player: number, move: Move): Verdict {
  const me = s.players[player]
  if (s.phase === 'over' || me.resigned) return no('The game is over')
  if (s.phase === 1 && move.kind !== 'claim') return no('Only claims are allowed in this phase')

  const own = move.own.map((id) => me.words.find((w) => w.id === id))
  if (own.some((w) => !w) || new Set(move.own).size !== move.own.length) return no('That word is no longer yours')
  if (move.open.some((id) => !s.open.includes(id))) return no('One of those tiles has been taken')

  const pool = [...own.flatMap((w) => w!.tiles), ...move.open]
  let stolen: Word | undefined
  if (move.steal) {
    if (move.steal.from === player) return no('You cannot steal from yourself')
    stolen = s.players[move.steal.from]?.words.find((w) => w.id === move.steal!.word)
    if (!stolen) return no('That word is gone')
    if (stolen.safe) return no(`${stolen.text.toUpperCase()} is protected until its owner has had a turn`)
    pool.push(...stolen.tiles)
  }

  if (move.kind === 'steal' && !stolen) return no('Pick a word to steal')
  if (move.kind !== 'steal' && stolen) return no('Stealing is a move of its own')
  if (move.kind === 'claim' && !move.open.length) return no('Use at least one open tile')
  if (move.kind !== 'claim' && move.open.length) return no('Open tiles can only be used in a claim')

  const placed = move.words.flatMap((w) => w.tiles)
  const poolSet = new Set(pool)
  if (new Set(placed).size !== placed.length || poolSet.size !== pool.length || placed.some((id) => !poolSet.has(id)))
    return no('Those tiles do not match the move')
  const left = pool.length - placed.length
  if (move.kind === 'discard' && !left) return no('Leave out at least one tile to discard')
  if (move.kind !== 'discard' && left) return no(left === 1 ? 'One tile is left over' : `${left} tiles are left over`)

  const spelled = checkSpelling(s, dict, move.words)
  if (!spelled.ok) return spelled
  if (stolen && (!own.length || stolenStandsAlone(stolen, move.words)))
    return no(`Combine ${stolen.text.toUpperCase()} with your own tiles. An anagram is not enough`)
  return YES
}

/** Applies a move that checkMove has accepted. */
export function applyMove(s: GameState, player: number, move: Move): void {
  const me = s.players[player]
  const used = me.words.filter((w) => move.own.includes(w.id))
  const placed = new Set(move.words.flatMap((w) => w.tiles))
  const dropped = move.kind === 'discard' ? used.flatMap((w) => w.tiles).filter((id) => !placed.has(id)) : []
  let stolen: Word | undefined
  if (move.steal) {
    const rival = s.players[move.steal.from]
    stolen = rival.words.find((w) => w.id === move.steal!.word)
    rival.words = rival.words.filter((w) => w !== stolen)
  }
  me.words = me.words.filter((w) => !used.includes(w))
  for (const w of move.words)
    me.words.push({ id: s.nextWordId++, tiles: [...w.tiles], text: w.text, ...(stolen ? { safe: true } : {}) })
  s.open = s.open.filter((id) => !placed.has(id)).concat(dropped)
  s.passes = 0
  s.log.push({
    kind: move.kind, player, made: move.words.map((w) => w.text), used: used.map((w) => w.text),
    stolen: stolen?.text, from: move.steal?.from, dropped: dropped.length,
  })
  if (s.phase === 2 && me.words.reduce((n, w) => n + w.tiles.length, 0) === s.tiles.length) finish(s, [player])
}

export function flipTile(s: GameState): void {
  const id = s.closed.pop()
  if (id === undefined) return
  s.open.push(id)
  for (const p of s.players) if (p.sitOut) p.sitOut--
}

export function failClaim(s: GameState, player: number): void {
  s.players[player].sitOut = SIT_OUT_FLIPS
  s.log.push({ kind: 'fail', player })
}

/** Fewest words starts, then fewest tiles, then a random pick. */
export function startPhase2(s: GameState, random: number): void {
  s.phase = 2
  s.passes = 0
  const rank = (p: Player) => p.words.length * 1000 + p.words.reduce((n, w) => n + w.tiles.length, 0)
  const active = s.players.filter((p) => !p.resigned)
  const least = Math.min(...active.map(rank))
  const first = active.filter((p) => rank(p) === least)
  s.turn = first[Math.floor(random * first.length)].id
  s.players.forEach((p) => (p.sitOut = 0))
  s.log.push({ kind: 'phase2', player: s.turn })
  beginTurn(s)
}

/** Zen Phase 1 is over once every tile is open and nobody wants the ones that are left. */
export const claimsDone = (s: GameState) =>
  !s.closed.length && (!s.open.length || s.passes >= s.players.filter((p) => !p.resigned).length)

/** Moves on from anyone who has left. Protection lasts until the owner's next turn is over, so it ends in endTurn. */
export function beginTurn(s: GameState): void {
  while (s.players[s.turn].resigned) s.turn = (s.turn + 1) % s.players.length
}

export function passTurn(s: GameState): void {
  s.passes++
  s.log.push({ kind: 'pass', player: s.turn })
}

/** Ends the current turn. `before` holds the words that were already safe when it began. */
export function endTurn(s: GameState, before: number[]): void {
  if (s.phase !== 2) return
  for (const w of s.players[s.turn].words) if (before.includes(w.id)) delete w.safe
  s.turnsTaken++
  const active = s.players.filter((p) => !p.resigned)
  if (active.length === 1) return finish(s, [active[0].id])
  if (s.turnsTaken >= s.maxTurns || s.passes >= active.length) return finish(s)
  s.turn = (s.turn + 1) % s.players.length
  beginTurn(s)
}

export const safeWords = (s: GameState, p: number) => s.players[p].words.filter((w) => w.safe).map((w) => w.id)

export function finish(s: GameState, winners?: number[]): void {
  if (!winners) {
    const active = s.players.filter((p) => !p.resigned).map((p) => p.id)
    const longest = (p: number) => Math.max(0, ...s.players[p].words.map((w) => w.tiles.length))
    const top = Math.max(...active.map((p) => playerScore(s, p)))
    const tied = active.filter((p) => playerScore(s, p) === top)
    const best = Math.max(...tied.map(longest))
    winners = tied.filter((p) => longest(p) === best)
  }
  s.phase = 'over'
  s.winners = winners
  s.log.push({ kind: 'over', player: winners[0] })
}
