import { layOut, Opponent, SKILLS } from './ai'
import type { Dictionary } from './dictionary'
import { LETTER_COUNTS, RARE_LETTERS } from './config'
import { playerScore, type GameState, type Move } from './game'
import type { Lexicon } from './lexicon'
import { newPuzzle, playPuzzle, PUZZLE_MOVES, type Board, type Puzzle, type Step } from './puzzle'
import { makeRng, shuffle } from './rng'

/** Makes and solves daily puzzles. Used by scripts/build-puzzles.mjs and the tests, never by the page. */

/** Word lengths on a board, as often as they are listed. */
const LENGTHS = [3, 3, 4, 4, 4, 5, 5, 6]

/** Common words only, of any length, and it never misses one. */
class Solver extends Opponent {
  get skill() {
    return { ...SKILLS.hard, tier: 2 }
  }
  moves(s: GameState): Move[] {
    return [...this.claims(s, 0, 1, true), ...this.steals(s, 0, 1)].map((o) => layOut(s, o)).filter((m) => m !== null)
  }
}

/** A finished Phase 1: very common words and a few open letters, all drawn from one bag of tiles without the blank. */
export function dealPuzzle(seed: number, lex: Lexicon): Board {
  const rng = makeRng(seed)
  const pick = <T>(from: T[]) => from[Math.floor(rng() * from.length)]
  const bag = Object.entries({ ...LETTER_COUNTS, [pick(RARE_LETTERS)]: 1 }).flatMap(([l, n]) => Array<string>(n).fill(l))
  const draw = (letters: string) => {
    const rest = [...bag]
    for (const l of letters) {
      const at = rest.indexOf(l)
      if (at < 0) return false
      rest.splice(at, 1)
    }
    bag.splice(0, bag.length, ...rest)
    return true
  }
  const common = lex.words.slice(0, lex.ends[1])
  const used = new Set<string>()
  const word = (): string => {
    const length = pick(LENGTHS)
    const text = pick(common.filter((w) => w.length === length))
    if (used.has(text) || !draw(text)) return word()
    used.add(text)
    return text
  }
  const mine = Array.from({ length: pick([2, 3]) }, word)
  const rival = Array.from({ length: pick([3, 4]) }, word)
  const open = shuffle(bag, rng).slice(0, pick([4, 5, 6])).join('')
  return { mine, rival, open }
}

interface Line { s: GameState; score: number }

/** Moves replace words and lists rather than changing them, so a shallow copy is enough and far faster. */
const copy = (s: GameState): GameState => ({ ...s, players: s.players.map((p) => ({ ...p, words: [...p.words] })), log: [...s.log] })

const keyOf = (s: GameState) =>
  s.players.map((p) => p.words.map((w) => w.text).sort().join()).join('|') + '|' + s.open.map((id) => s.tiles[id].letter).sort().join('')

/** Looks ahead from the `width` best positions after each move. Strong, but not proven to be the very best. */
export function solvePuzzle(board: Board, dict: Dictionary, lex: Lexicon, width: number): { best: number; steps: Step[] } {
  const solver = new Solver(lex, dict, 'hard', () => 0)
  const start = newPuzzle(board)
  let lines: Line[] = [{ s: start, score: playerScore(start, 0) }]
  let best = lines[0]
  for (let n = 0; n < PUZZLE_MOVES; n++) {
    const next = new Map<string, Line>()
    for (const line of lines) {
      if (line.s.phase === 'over') continue
      for (const move of solver.moves(line.s)) {
        const s = copy(line.s)
        if (!playPuzzle(s, dict, move).ok) continue
        const key = keyOf(s)
        if (!next.has(key)) next.set(key, { s, score: playerScore(s, 0) })
      }
    }
    lines = [...next.values()].sort((a, b) => b.score - a.score).slice(0, width)
    if (lines.length && lines[0].score > best.score) best = lines[0]
  }
  const steps = best.s.log.filter((e) => e.made).map((e): Step => ({ used: e.used!, stolen: e.stolen ?? '', made: e.made! }))
  return { best: best.score, steps }
}

/** The puzzle for a seed, or null if its best answer makes too little of stealing. */
export function makePuzzle(seed: number, dict: Dictionary, lex: Lexicon, width = 100): Puzzle | null {
  const board = dealPuzzle(seed, lex)
  const answer = solvePuzzle(board, dict, lex, width)
  const steals = answer.steps.filter((s) => s.stolen).length
  return answer.steps.length === PUZZLE_MOVES && steals >= 3 && answer.best >= 300 ? { ...board, ...answer } : null
}
