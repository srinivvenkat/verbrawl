import { describe, expect, it } from 'vitest'
import { BUILD_SECONDS } from '../src/engine/config'
import { Lexicon } from '../src/engine/lexicon'
import { playerScore } from '../src/engine/game'
import { BOT_NAMES, isBuilding, Match, type MatchSave } from '../src/engine/match'
import type { Level } from '../src/engine/ai'
import { dict } from './helpers'

const lex = new Lexicon(dict)
const solo = (o: { seed: number; level: Level; rivals: number }) =>
  new Match(dict, lex, {
    seed: o.seed, level: o.level,
    seats: [{ name: 'You', bot: false }, ...BOT_NAMES.slice(0, o.rivals).map((name) => ({ name, bot: true }))],
  })
const people = (n: number, seed = 1) =>
  new Match(dict, lex, { seed, level: 'medium', seats: Array.from({ length: n }, (_, i) => ({ name: 'P' + i, bot: false })) })

/** Every tile is in exactly one place, and every word on the board is legal. */
function sound(g: Match) {
  const s = g.s
  const all = [...s.closed, ...s.open, ...s.players.flatMap((p) => p.words.flatMap((w) => w.tiles))]
  expect(new Set(all).size).toBe(s.tiles.length)
  expect(all.length).toBe(s.tiles.length)
  for (const w of s.players.flatMap((p) => p.words)) expect(dict.check(w.text).ok).toBe(true)
}

function run(seed: number, level: Level, rivals: number) {
  const g = solo({ seed, level, rivals })
  let seconds = 0
  let slowest = 0
  while (g.d.mode !== 'over' && seconds < 1200) {
    const t0 = performance.now()
    g.tick(0.1)
    slowest = Math.max(slowest, performance.now() - t0)
    seconds += 0.1
    if (Math.round(seconds * 10) % 100 === 0) sound(g)
  }
  sound(g)
  return { g, seconds, slowest }
}

describe('solo games with an idle person', () => {
  for (const level of ['easy', 'medium', 'hard'] as Level[])
    for (const rivals of [1, 3])
      it(`${level}, ${rivals} rivals: finishes under 15 minutes with a sound board`, () => {
        const rows = [1, 2, 3, 4, 5, 6].map((seed) => run(seed, level, rivals))
        for (const r of rows) {
          expect(r.g.d.mode).toBe('over')
          expect(r.seconds).toBeLessThan(900)
        }
        const n = (f: (r: (typeof rows)[0]) => number) => (rows.reduce((a, r) => a + f(r), 0) / rows.length).toFixed(1)
        const kinds = (k: string, phase2: boolean) => (r: (typeof rows)[0]) => {
          const at = r.g.s.log.findIndex((e) => e.kind === 'phase2')
          return r.g.s.log.filter((e, i) => e.kind === k && i > at === phase2).length
        }
        console.log(`${level} x${rivals}: ${n((r) => r.seconds / 60)} min, phase 1 claims ${n(kinds('claim', false))}, left open ${n((r) => r.g.s.open.length)}, ` +
          `phase 2 steals ${n(kinds('steal', true))} claims ${n(kinds('claim', true))} passes ${n(kinds('pass', true))}, ` +
          `best score ${n((r) => Math.max(...r.g.s.players.map((p) => playerScore(r.g.s, p.id))))}, slowest step ${Math.max(...rows.map((r) => r.slowest)).toFixed(0)} ms`)
      }, 60000)
})

describe('claiming', () => {
  it.each([1, 2, 3])('stays under 15 minutes when the person runs out every timer, %i rivals', (rivals) => {
    for (let seed = 0; seed < 5; seed++) {
      const g = solo({ seed, level: 'medium', rivals })
      let seconds = 0
      while (g.d.mode !== 'over') {
        g.claim(0)
        g.tick(0.1)
        seconds += 0.1
      }
      expect(seconds).toBeLessThan(900)
      if (!seed) console.log(`stalling, ${rivals} rivals: ${(seconds / 60).toFixed(1)} min`)
    }
  })
  it('stops the flips, and running out of time costs two flips', () => {
    const g = solo({ seed: 3, level: 'easy', rivals: 1 })
    expect(g.claim(0)).toBe(true)
    const closed = g.s.closed.length
    for (let i = 0; i < BUILD_SECONDS * 10 - 1; i++) g.tick(0.1)
    expect(g.s.closed.length).toBe(closed)
    for (let i = 0; i < 3; i++) g.tick(0.1)
    expect(g.s.players[0].sitOut).toBe(2)
    expect(g.claim(0)).toBe(false)
  })
  it('survives being saved and restored', () => {
    const g = solo({ seed: 4, level: 'medium', rivals: 2 })
    for (let i = 0; i < 900; i++) g.tick(0.1)
    const again = new Match(dict, lex, JSON.parse(JSON.stringify(g.d)) as MatchSave)
    while (again.d.mode !== 'over') again.tick(0.1)
    sound(again)
  })
})

describe('several people', () => {
  it('stays under 15 minutes with six people who run out every timer', () => {
    for (let seed = 0; seed < 5; seed++) {
      const g = people(6, seed)
      g.maxLag = 0.3
      let seconds = 0
      while (g.d.mode !== 'over') {
        for (let p = 0; p < 6; p++) g.claim(p, 0.05 * p)
        // Someone passes in a round only by timing out, so keep the turns coming.
        g.s.passes = 0
        g.tick(0.1)
        seconds += 0.1
      }
      expect(seconds).toBeLessThan(900)
      expect(seconds).toBeGreaterThan(800)
    }
  })
  it('gives a claim race to whoever reacted first, not to the shortest connection', () => {
    const g = people(3)
    g.maxLag = 0.25
    g.tick(0.1)
    expect(g.claim(0)).toBe(true)
    g.tick(0.1)
    expect(g.claim(2, 0.25)).toBe(true)
    expect(g.d.mode).toBe('flip')
    g.tick(0.1)
    g.tick(0.1)
    expect(isBuilding(g.d, 2)).toBe(true)
  })
  it('settles at once when nobody is on a slow connection', () => {
    const g = people(2)
    g.claim(1)
    expect(isBuilding(g.d, 1)).toBe(true)
    expect(g.claim(0)).toBe(false)
  })
  it('only lets the right person act', () => {
    const g = people(2)
    g.claim(1)
    expect(g.submit(0, { kind: 'claim', own: [], open: [], words: [] }).ok).toBe(false)
    g.giveUp(0)
    expect(isBuilding(g.d, 1)).toBe(true)
  })
  it('shortens the turns of someone who dropped out', () => {
    const g = people(2)
    while (g.d.mode !== 'break') g.tick(0.1)
    g.continueToPhase2()
    g.setAway(g.s.turn, true)
    const was = g.s.turn
    for (let i = 0; i < 55; i++) g.tick(0.1)
    expect(g.s.log.at(-1)).toMatchObject({ kind: 'pass', player: was })
  })
  it('carries on when one of three leaves, and ends when one is left', () => {
    const g = people(3)
    g.claim(2)
    g.resign(2)
    expect(g.d.mode).toBe('show')
    while (g.d.mode !== 'break') g.tick(0.1)
    g.continueToPhase2()
    expect(g.s.turn).not.toBe(2)
    g.resign(g.s.turn)
    expect(g.d.mode).toBe('over')
    expect(g.s.winners).toHaveLength(1)
  })
})
