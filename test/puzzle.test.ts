import { describe, expect, it } from 'vitest'
import { layOut } from '../src/engine/ai'
import { playerScore, type GameState } from '../src/engine/game'
import { Lexicon } from '../src/engine/lexicon'
import { dayNumber, newPuzzle, packPuzzle, playPuzzle, puzzleFor, PUZZLE_COUNT, PUZZLE_MOVES, replayPuzzle, shareText, starsFor, type Step } from '../src/engine/puzzle'
import { dealPuzzle, solvePuzzle } from '../src/engine/puzzlemaker'
import { PUZZLES } from '../src/engine/puzzles.data'
import { dict } from './helpers'

function toMove(s: GameState, step: Step) {
  const find = (player: number, text: string) => s.players[player].words.find((w) => w.text === text)!
  return layOut(s, {
    kind: step.stolen ? 'steal' : 'claim', own: step.used.map((w) => find(0, w)), words: step.made, gain: 0,
    ...(step.stolen ? { steal: { from: 1, word: find(1, step.stolen) } } : {}),
  })!
}

describe('the daily puzzle', () => {
  it('has a legal best answer, worth what it says, for every day', () => {
    expect(PUZZLE_COUNT).toBe(730)
    for (let day = 1; day <= PUZZLE_COUNT; day++) {
      const p = puzzleFor(day)
      const s = newPuzzle(p)
      for (const w of [...p.mine, ...p.rival]) expect(dict.check(w).ok, w).toBe(true)
      for (const step of p.steps) expect(playPuzzle(s, dict, toMove(s, step)), `day ${day}`).toEqual({ ok: true })
      expect(s.phase).toBe('over')
      expect(playerScore(s, 0), `day ${day}`).toBe(p.best)
    }
  })

  it('never repeats a board, and starts over after the last', () => {
    const lines = PUZZLES.split('\n')
    expect(new Set(lines.map((l) => l.split('|').slice(0, 3).join('|'))).size).toBe(lines.length)
    expect(puzzleFor(PUZZLE_COUNT + 1)).toEqual(puzzleFor(1))
    expect(puzzleFor(0)).toEqual(puzzleFor(PUZZLE_COUNT))
    expect(packPuzzle(puzzleFor(7))).toBe(lines[6])
  })

  it('changes at midnight on the player\'s own clock', () => {
    expect(dayNumber(new Date(2026, 11, 27, 0, 0))).toBe(1)
    expect(dayNumber(new Date(2026, 11, 27, 23, 59))).toBe(1)
    expect(dayNumber(new Date(2026, 11, 28, 0, 0))).toBe(2)
    // Across both clock changes.
    expect(dayNumber(new Date(2027, 11, 27, 0, 0))).toBe(366)
  })

  it('stops after five moves, and a wrong move costs nothing', () => {
    const p = puzzleFor(1)
    const s = newPuzzle(p)
    const first = toMove(s, p.steps[0])
    expect(playPuzzle(s, dict, { ...first, words: [{ ...first.words[0], text: 'zzz' }] }).ok).toBe(false)
    expect(s.turnsTaken).toBe(0)
    for (const step of p.steps) playPuzzle(s, dict, toMove(s, step))
    expect(s.turnsTaken).toBe(PUZZLE_MOVES)
    expect(playPuzzle(s, dict, first).ok).toBe(false)
  })

  it('picks up from saved moves, and refuses ones that do not fit', () => {
    const p = puzzleFor(3)
    const s = newPuzzle(p)
    const moves = p.steps.slice(0, 2).map((step) => {
      const move = toMove(s, step)
      playPuzzle(s, dict, move)
      return move
    })
    expect(replayPuzzle(p, dict, JSON.parse(JSON.stringify(moves)))).toEqual(s)
    expect(replayPuzzle(puzzleFor(4), dict, moves)).toBeNull()
  })

  it('shares a result without its words', () => {
    const p = puzzleFor(1)
    const s = newPuzzle(p)
    playPuzzle(s, dict, toMove(s, p.steps[0]))
    const text = shareText('Verbrawl', 1, s, 200, 400)
    expect(text).toBe('Verbrawl daily puzzle 1\n⭐⭐ 200 points, 50% of the best\n🟥⬜⬜⬜⬜')
    expect([starsFor(44), starsFor(45), starsFor(65)]).toEqual([1, 2, 3])
  })

  it('is dealt and solved the same way every time', () => {
    const lex = new Lexicon(dict)
    const board = dealPuzzle(5, lex)
    expect(dealPuzzle(5, lex)).toEqual(board)
    expect(solvePuzzle(board, dict, lex, 5)).toEqual(solvePuzzle(board, dict, lex, 5))
  })
})
