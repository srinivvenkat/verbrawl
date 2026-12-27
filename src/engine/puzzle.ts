import type { Dictionary, Verdict } from './dictionary'
import { applyMove, checkMove, finish, type GameState, type Move, type MoveKind, type Word } from './game'
import { PUZZLES } from './puzzles.data'

/** The daily puzzle: five Phase 2 moves of Hyper space, against a rival who never moves. */
export const PUZZLE_MOVES = 5

export interface Board {
  mine: string[]
  rival: string[]
  /** Open letters. */
  open: string
}
/** One move of the best answer, in words. */
export interface Step { used: string[]; stolen: string; made: string[] }
export interface Puzzle extends Board {
  /** The best score the solver found, and how. */
  best: number
  steps: Step[]
}

export const PUZZLE_COUNT = PUZZLES.split('\n').length
const list = (text: string) => (text ? text.split(',') : [])

/** Everyone's day changes at their own midnight. Day 1 is 27 December 2026. */
export const dayNumber = (now = new Date()) =>
  Math.round((Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) - Date.UTC(2026, 11, 26)) / 864e5)

/** The boards were made in advance, so every phone has the same ones. They start over once all have been used. */
export function puzzleFor(day: number): Puzzle {
  const at = (((day - 1) % PUZZLE_COUNT) + PUZZLE_COUNT) % PUZZLE_COUNT
  const [mine, rival, open, best, ...steps] = PUZZLES.split('\n')[at].split('|')
  return {
    mine: list(mine), rival: list(rival), open, best: Number(best),
    steps: steps.map((step) => {
      const [used, stolen, made] = step.split('>')
      return { used: list(used), stolen, made: list(made) }
    }),
  }
}

export const packPuzzle = (p: Puzzle) =>
  [p.mine, p.rival, p.open, p.best, ...p.steps.map((s) => [s.used, s.stolen, s.made].join('>'))].join('|')

export function newPuzzle(p: Board): GameState {
  const s: GameState = {
    tiles: [], closed: [], open: [], players: [], phase: 2, turn: 0, turnsTaken: 0, maxTurns: PUZZLE_MOVES,
    passes: 0, nextWordId: 1, winners: [], log: [],
  }
  const lay = (text: string) => [...text].map((letter) => s.tiles.push({ id: s.tiles.length, letter }) - 1)
  const words = (all: string[]) => all.map((text): Word => ({ id: s.nextWordId++, tiles: lay(text), text }))
  s.players = [p.mine, p.rival].map((all, id) => ({ id, name: id ? 'Rival' : 'You', words: words(all), sitOut: 0, resigned: false }))
  s.open = lay(p.open)
  return s
}

/** Plays one move if the rules allow it. The puzzle ends after the last one, or once you own every tile. */
export function playPuzzle(s: GameState, dict: Dictionary, move: Move): Verdict {
  const verdict = checkMove(s, dict, 0, move)
  if (!verdict.ok) return verdict
  applyMove(s, 0, move)
  // Nobody can steal back, so nothing needs protecting.
  for (const w of s.players[0].words) delete w.safe
  if (++s.turnsTaken >= s.maxTurns && s.phase === 2) finish(s, [0])
  return verdict
}

/** A puzzle picked up again from the moves played so far. Null if they no longer fit the board. */
export function replayPuzzle(p: Board, dict: Dictionary, moves: Move[]): GameState | null {
  const s = newPuzzle(p)
  return moves.every((m) => playPuzzle(s, dict, m).ok) ? s : null
}

export const percentOf = (score: number, best: number) => Math.floor((score / best) * 100)
/** One to three stars, by share of the best score. A Medium computer player gets about 62%, and an Easy one 45%. */
export const starsFor = (percent: number) => (percent >= 65 ? 3 : percent >= 45 ? 2 : 1)

const SQUARES: Partial<Record<MoveKind, string>> = { steal: '🟥', claim: '🟦', discard: '🟨' }
/** A result to show friends, without giving any word away. */
export function shareText(name: string, day: number, s: GameState, score: number, best: number): string {
  const moves = s.log.flatMap((e) => SQUARES[e.kind as MoveKind] ?? [])
  const percent = percentOf(score, best)
  return `${name} daily puzzle ${day}\n${'⭐'.repeat(starsFor(percent))} ${score} points, ${percent}% of the best\n${moves.join('')}${'⬜'.repeat(PUZZLE_MOVES - moves.length)}`
}
