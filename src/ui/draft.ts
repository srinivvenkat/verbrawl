import type { Dictionary, Verdict } from '../engine/dictionary'
import { checkMove, type GameState, type Move, type Word } from '../engine/game'
import { HUMAN } from '../engine/solo'

/** What the player is putting together in the tray. */
export interface Draft {
  own: number[]
  steal: { from: number; word: number } | null
  /** Words being spelled; the last tapped one is active. */
  rows: number[][]
  active: number
  /** Tiles from the player's or a rival's word that are not placed yet. */
  loose: number[]
  blank: string
}

export const EMPTY: Draft = { own: [], steal: null, rows: [[]], active: 0, loose: [], blank: '' }

const findWord = (s: GameState, player: number, id: number): Word | undefined =>
  s.players[player].words.find((w) => w.id === id)

export const letterOf = (s: GameState, id: number, blank: string) => s.tiles[id].letter || blank

export const isEmpty = (d: Draft) => !d.own.length && !d.steal && d.rows.every((r) => !r.length)

function without(d: Draft, tiles: number[]): Draft {
  const gone = new Set(tiles)
  return { ...d, rows: d.rows.map((r) => r.filter((t) => !gone.has(t))), loose: d.loose.filter((t) => !gone.has(t)) }
}

function place(d: Draft, tile: number): Draft {
  return { ...d, loose: d.loose.filter((t) => t !== tile), rows: d.rows.map((r, i) => (i === d.active ? [...r, tile] : r)) }
}

export const tapOpen = (d: Draft, tile: number): Draft =>
  d.rows.some((r) => r.includes(tile)) ? without(d, [tile]) : place(d, tile)

export const tapLoose = place

export function tapPlaced(s: GameState, d: Draft, tile: number): Draft {
  const next = without(d, [tile])
  return s.open.includes(tile) ? next : { ...next, loose: [...next.loose, tile] }
}

export function tapOwn(s: GameState, d: Draft, word: Word): Draft {
  if (d.own.includes(word.id)) return { ...without(d, word.tiles), own: d.own.filter((id) => id !== word.id) }
  return withBlank(s, { ...d, own: [...d.own, word.id], loose: [...d.loose, ...word.tiles] }, word)
}

export function tapRival(s: GameState, d: Draft, from: number, word: Word): Draft {
  const same = d.steal?.word === word.id
  const old = d.steal && findWord(s, d.steal.from, d.steal.word)
  // A steal cannot use open tiles, so any in the tray go back.
  const next = { ...without(d, [...(old?.tiles ?? []), ...s.open]), steal: null }
  return same ? next : withBlank(s, { ...next, steal: { from, word: word.id }, loose: [...next.loose, ...word.tiles] }, word)
}

/** A blank keeps the letter it had until the player changes it. */
function withBlank(s: GameState, d: Draft, word: Word): Draft {
  const at = word.tiles.findIndex((t) => !s.tiles[t].letter)
  return at < 0 ? d : { ...d, blank: word.text[at] }
}

export function addRow(d: Draft): Draft {
  const empty = d.rows.findIndex((r) => !r.length)
  return empty >= 0 ? { ...d, active: empty } : { ...d, rows: [...d.rows, []], active: d.rows.length }
}

/** Drops whatever other players have taken since the tray was filled. */
export function refresh(s: GameState, d: Draft): Draft {
  const own = d.own.filter((id) => findWord(s, HUMAN, id))
  const target = d.steal && findWord(s, d.steal.from, d.steal.word)
  const steal = target && !target.safe ? d.steal : null
  const valid = new Set([
    ...s.open, ...own.flatMap((id) => findWord(s, HUMAN, id)!.tiles), ...(steal ? target!.tiles : []),
  ])
  const all = [...d.rows.flat(), ...d.loose]
  const gone = all.filter((t) => !valid.has(t))
  if (!gone.length && own.length === d.own.length && steal === d.steal) return d
  return { ...without(d, gone), own, steal }
}

export function toMove(s: GameState, d: Draft): Move {
  const open = d.rows.flat().filter((t) => s.open.includes(t))
  const words = d.rows.filter((r) => r.length).map((tiles) => ({ tiles, text: tiles.map((t) => letterOf(s, t, d.blank) || '?').join('') }))
  return {
    kind: d.steal ? 'steal' : open.length || s.phase === 1 ? 'claim' : 'discard',
    own: d.own, open, words, ...(d.steal ? { steal: d.steal } : {}),
  }
}

export const checkDraft = (s: GameState, dict: Dictionary, d: Draft): Verdict => checkMove(s, dict, HUMAN, toMove(s, d))
