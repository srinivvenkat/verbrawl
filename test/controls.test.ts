import { describe, expect, it } from 'vitest'
import { FLAT, phase1Seconds, SPACE } from '../src/engine/config'
import { createGame } from '../src/engine/game'
import { longestFlat, longestSpace } from '../src/engine/length'
import { Lexicon } from '../src/engine/lexicon'
import { MapMatch } from '../src/engine/mapmatch'
import { Match } from '../src/engine/match'
import { dict } from './helpers'

const lex = new Lexicon(dict)
const seats = (rivals: number) => [{ name: 'You', bot: false }, ...Array.from({ length: rivals }, (_, i) => ({ name: 'B' + i, bot: true }))]
function time(g: Match | MapMatch) {
  let t = 0
  while (g.d.mode !== 'over' && t < 5000) {
    g.tick(0.1)
    t += 0.1
  }
  return t
}

describe('controls', () => {
  it('keeps the standard games under 15 minutes', () => {
    expect(phase1Seconds(SPACE)).toBe(450)
    for (const rivals of [1, 2, 3]) expect(longestSpace(SPACE, 1, rivals)).toBeLessThan(900)
    for (const rivals of [1, 2]) expect(longestFlat(FLAT, 1, rivals)).toBeLessThan(900)
  })

  it('deals the number of tiles asked for, in the usual mix', () => {
    for (const n of [30, 50, 80]) {
      const { tiles } = createGame(7, ['a', 'b'], n)
      expect(tiles.length).toBe(n)
      expect(tiles.filter((t) => !t.letter).length).toBe(1)
      expect(Math.abs(tiles.filter((t) => 'aeiou'.includes(t.letter || '-')).length / n - 0.42)).toBeLessThan(0.03)
    }
  })

  // The person never touches the screen, so every timer runs out.
  for (const rules of [{ tiles: 30, flip: 3, build: 10, turn: 15 }, SPACE, { tiles: 80, flip: 12, build: 30, turn: 60 }])
    for (const rivals of [1, 3])
      it(`Hyper space with ${rules.tiles} tiles and ${rivals} rivals never outlasts the time shown`, () => {
        const limit = longestSpace(rules, 1, rivals)
        for (const seed of [1, 2, 3]) {
          const g = new Match(dict, lex, { seed, level: 'hard', seats: seats(rivals), rules })
          expect(g.s.tiles.length).toBe(rules.tiles)
          expect(time(g)).toBeLessThan(limit + 1)
        }
      }, 60000)
  for (const [radius, rivals] of [[2, 1], [3, 1], [3, 2], [4, 1], [4, 3]])
    for (const turn of [20, 60])
      it(`Flat Earth of radius ${radius}, ${rivals} rivals, ${turn} s turns: the time shown is close and never too short`, () => {
        const rules = { radius, explore: turn, turn }
        const limit = longestFlat(rules, 1, rivals)
        for (const seed of [1, 2, 3]) {
          const g = new MapMatch(dict, lex, { seed, level: 'hard', seats: seats(rivals), rules })
          const t = time(g)
          expect(t).toBeLessThan(limit + 1)
          // A full round of passes ends a game early.
          if (g.s.turnsTaken === g.s.maxTurns) expect(t).toBeGreaterThan(limit * 0.7)
        }
      }, 60000)
})
