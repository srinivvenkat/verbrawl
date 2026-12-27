import type { Move, MoveKind } from '../engine/game'
import type { MatchSave } from '../engine/match'

export const MAX_PLAYERS = 6
export const NAME_LENGTH = 14

/** What each phone is shown. Face-down letters are blanked out before this leaves the host. */
export interface Shown extends Pick<MatchSave, 'state' | 'mode' | 'left' | 'flipLeft' | 'builder' | 'rules'> {
  away: boolean[]
  paused: boolean
}

export interface LobbyPlayer {
  name: string
  bot: boolean
  here: boolean
}

export type ToGuest =
  | { t: 'lobby'; players: LobbyPlayer[]; you: number }
  | { t: 'game'; id: number; shown: Shown; you: number }
  | { t: 'refused'; reason: string }
  | { t: 'no'; reason: string }
  | { t: 'ping'; n: number }
  | { t: 'closed' }

export type ToHost =
  | { t: 'hello'; token: string; name: string }
  | { t: 'claim' | 'pass' | 'giveUp' | 'leave' }
  | { t: 'submit'; move: Move }
  | { t: 'pong'; n: number }

/** One open connection between two phones. */
export interface Wire {
  send(message: ToGuest | ToHost): void
  close(): void
  onMessage: (message: unknown) => void
  onClose: () => void
}

export const cleanName = (name: unknown) =>
  (typeof name === 'string' ? name : '').replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, '').trim().slice(0, NAME_LENGTH)

const ids = (v: unknown): v is number[] => Array.isArray(v) && v.length <= 60 && v.every((n) => Number.isInteger(n) && n >= 0)
const KINDS: MoveKind[] = ['claim', 'steal', 'discard']

/** Never trust the shape of what arrives: rebuilds a move from its parts, or returns null. */
export function readMove(v: unknown): Move | null {
  const m = v as Move
  if (!m || typeof m !== 'object' || !KINDS.includes(m.kind) || !ids(m.own) || !ids(m.open)) return null
  if (!Array.isArray(m.words) || m.words.length > 20) return null
  for (const w of m.words) if (!w || !ids(w.tiles) || typeof w.text !== 'string' || w.text.length > 60) return null
  if (m.steal && (!Number.isInteger(m.steal.from) || !Number.isInteger(m.steal.word))) return null
  return {
    kind: m.kind, own: [...m.own], open: [...m.open],
    words: m.words.map((w) => ({ tiles: [...w.tiles], text: w.text })),
    ...(m.steal ? { steal: { from: m.steal.from, word: m.steal.word } } : {}),
  }
}

/** Hides what the host knows and nobody else should: letters still face down, and their order. */
export function redact(d: MatchSave, paused: boolean): Shown {
  const down = new Set(d.state.closed)
  return {
    state: {
      ...d.state,
      closed: d.state.closed.map(() => -1),
      tiles: d.state.tiles.map((t) => (down.has(t.id) ? { id: t.id, letter: '?' } : t)),
      log: d.state.log.slice(-8),
    },
    mode: d.mode, left: d.left, flipLeft: d.flipLeft, builder: d.builder, rules: d.rules, away: d.away ?? [], paused,
  }
}
