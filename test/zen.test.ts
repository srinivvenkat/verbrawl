import { describe, expect, it } from 'vitest'
import type { Level } from '../src/engine/ai'
import { FLAT, SPACE, START_OPEN } from '../src/engine/config'
import { Lexicon } from '../src/engine/lexicon'
import { MapMatch } from '../src/engine/mapmatch'
import { isTurn, Match, type MatchSave } from '../src/engine/match'
import { Room } from '../src/net/room'
import { dict, spell } from './helpers'

const lex = new Lexicon(dict)
const rules = { ...SPACE, zen: true }
const seats = (people: number, bots: number) =>
  Array.from({ length: people + bots }, (_, i) => ({ name: 'P' + i, bot: i >= people }))
const start = (people: number, bots: number, seed = 1, level: Level = 'medium') =>
  new Match(dict, lex, { seed, level, seats: seats(people, bots), rules })
const wait = (g: Match | MapMatch, seconds: number) => {
  for (let i = 0; i < seconds * 10; i++) g.tick(0.1)
}
/** Lets the pause after a move run out. */
const settle = (g: Match | MapMatch) => {
  while (g.d.mode === 'show') g.tick(0.1)
}
const count = (g: Match) => g.s.closed.length + g.s.open.length + g.s.players.flatMap((p) => p.words.flatMap((w) => w.tiles)).length

describe('zen in Hyper space', () => {
  it('waits for the person for as long as it takes, in both phases', () => {
    const g = start(1, 2)
    expect(g.d.mode).toBe('turn')
    const seen = JSON.stringify(g.s)
    wait(g, 3600)
    expect(isTurn(g.d, 0)).toBe(true)
    expect(JSON.stringify(g.s)).toBe(seen)
    while (g.d.mode !== 'break') {
      if (isTurn(g.d, 0)) g.pass(0)
      g.tick(0.1)
    }
    wait(g, 3600)
    expect(g.d.mode).toBe('break')
    g.continueToPhase2()
    while (!isTurn(g.d, 0)) g.tick(0.1)
    wait(g, 3600)
    expect(isTurn(g.d, 0)).toBe(true)
  })

  it('turns one tile over at the start of each turn, and nobody can claim out of turn', () => {
    const g = start(2, 0)
    expect(g.s.open.length).toBe(START_OPEN + 1)
    expect(g.claim(1)).toBe(false)
    expect(g.submit(1, { kind: 'claim', own: [], open: g.s.open.slice(0, 3), words: [] })).toMatchObject({ ok: false, reason: 'It is not your turn' })
    g.pass(1)
    expect(isTurn(g.d, 0)).toBe(true)
    g.pass(0)
    settle(g)
    expect(isTurn(g.d, 1)).toBe(true)
    expect(g.s.open.length).toBe(START_OPEN + 2)
  })

  it('ends a turn with a claim, and lets a bad one be fixed', () => {
    const g = start(2, 0)
    let text = ''
    while (!text) {
      const letters = g.s.open.map((id) => g.s.tiles[id].letter)
      text = ['tea', 'eat', 'ran', 'tin', 'one', 'toe', 'rat', 'net', 'ten', 'sit', 'not', 'ear', 'oar', 'air'].find((w) => {
        const left = [...letters]
        return [...w].every((l) => left.includes(l) && left.splice(left.indexOf(l), 1))
      }) ?? ''
      if (!text) {
        g.pass(g.s.turn)
        settle(g)
      }
    }
    const who = g.s.turn
    const words = spell(g.s, g.s.open, text)
    const back = [{ tiles: [...words[0].tiles].reverse(), text: 'zzz' }]
    expect(g.submit(who, { kind: 'claim', own: [], open: words[0].tiles, words: back }).ok).toBe(false)
    expect(isTurn(g.d, who)).toBe(true)
    expect(g.submit(who, { kind: 'claim', own: [], open: words[0].tiles, words }).ok).toBe(true)
    settle(g)
    expect(g.s.players[who].words.map((w) => w.text)).toEqual([text])
    expect(isTurn(g.d, 1 - who)).toBe(true)
  })

  it('gives everyone a turn after the last tile opens, then starts Phase 2', () => {
    const g = start(3, 0)
    let after = 0
    while (g.d.mode !== 'break') {
      if (!g.s.closed.length) after++
      g.pass(g.s.turn)
      settle(g)
    }
    expect(after).toBe(3)
    g.continueToPhase2()
    expect(g.s.phase).toBe(2)
    // The passes that ended Phase 1 do not count towards ending Phase 2.
    g.pass(g.s.turn)
    settle(g)
    expect(g.d.mode).toBe('turn')
  })

  for (const level of ['easy', 'medium', 'hard'] as Level[])
    it(`${level} opponents play a whole game, also after being saved and restored`, () => {
      for (const seed of [1, 2, 3, 4]) {
        let g = start(1, 2, seed, level)
        let turns = 0
        for (let steps = 0; g.d.mode !== 'over' && steps < 20000; steps++) {
          if (steps === 400) g = new Match(dict, lex, JSON.parse(JSON.stringify(g.d)) as MatchSave)
          if (isTurn(g.d, 0)) {
            g.pass(0)
            turns++
          }
          if (g.d.mode === 'break') g.continueToPhase2()
          g.tick(0.1)
          expect(count(g)).toBe(SPACE.tiles)
        }
        expect(g.d.mode).toBe('over')
        const claims = g.s.log.slice(0, g.s.log.findIndex((e) => e.kind === 'phase2')).filter((e) => e.kind === 'claim').length
        expect(claims).toBeGreaterThan(0)
        if (seed === 1) console.log(`zen ${level}: ${turns} turns for the person, ${claims} Phase 1 claims, ${g.s.open.length} left open`)
      }
    }, 60000)

  it('skips someone who leaves, even just before their turn', () => {
    const g = start(3, 0)
    g.pass(0)
    g.resign(1)
    settle(g)
    expect(isTurn(g.d, 2)).toBe(true)
    g.resign(2)
    expect(g.d.mode).toBe('over')
  })
})

describe('zen on Flat Earth', () => {
  it('waits for the person in both phases', () => {
    const g = new MapMatch(dict, lex, { seed: 1, level: 'medium', seats: seats(1, 1), rules: { ...FLAT, zen: true } })
    // Either player may go first.
    while (!g.isTurn(0)) g.tick(0.1)
    const moves = g.s.log.length
    wait(g, 3600)
    expect(g.isTurn(0)).toBe(true)
    expect(g.s.log).toHaveLength(moves)
    while (g.d.mode !== 'break') {
      g.pass(0)
      g.tick(0.1)
    }
    wait(g, 3600)
    expect(g.d.mode).toBe('break')
    g.continueToPhase2()
    while (!g.isTurn(0)) g.tick(0.1)
    wait(g, 3600)
    expect(g.isTurn(0)).toBe(true)
  })
})

describe('zen with friends', () => {
  it('waits for a phone that dropped out until the host passes for it', () => {
    const room = new Room('testcode', dict, lex, { token: 'host-token', name: 'Hana', level: 'medium', rules })
    room.addBot()
    room.start(1)
    const match = room.match!
    match.d.bots![1] = false
    match.pass(0)
    settle(match)
    match.setAway(1, true)
    wait(match, 600)
    expect(isTurn(match.d, 1)).toBe(true)
    match.pass(1)
    settle(match)
    expect(isTurn(match.d, 0)).toBe(true)
  })
})
