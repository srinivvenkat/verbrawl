import { describe, expect, it } from 'vitest'
import type { Level } from '../src/engine/ai'
import { playerScore } from '../src/engine/game'
import { Lexicon } from '../src/engine/lexicon'
import { borderOf, checkMapMove, createMapGame, grid, isVowel, landOf, scoutable, type MapMove, type MapState } from '../src/engine/map'
import { MapMatch } from '../src/engine/mapmatch'
import { dict } from './helpers'

const lex = new Lexicon(dict)
const start = (seed: number, level: Level, bots: boolean[]) =>
  new MapMatch(dict, lex, { seed, level, rules: { radius: bots.length === 4 ? 4 : 3, explore: 45, turn: 45 }, seats: bots.map((bot, i) => ({ name: 'P' + i, bot })) })

/** Every hex has exactly one keeper, and every word is legal. */
function sound(s: MapState) {
  const all = [...s.closed, ...s.open, ...s.home.flat(), ...s.players.flatMap((p) => p.words.flatMap((w) => w.tiles))]
  expect([...all].sort((a, b) => a - b)).toEqual(s.tiles.map((t) => t.id))
  for (const w of s.players.flatMap((p) => p.words)) {
    expect(dict.check(w.text).ok).toBe(true)
    w.tiles.forEach((id, i) => s.tiles[id].letter && expect(s.tiles[id].letter).toBe(w.text[i]))
  }
}

/** Puts letters on hexes and hands out words, on a two-player map with nothing else uncovered. */
function scene() {
  const s = createMapGame(1, ['A', 'B'])
  s.turn = 0
  s.phase = 2
  const { near } = grid(s.radius)
  const lay = (ids: number[], text: string) => ids.forEach((id, i) => (s.tiles[id].letter = text[i]))
  const uncover = (ids: number[]) => {
    s.closed = s.closed.filter((id) => !ids.includes(id))
    s.open = s.open.filter((id) => !ids.includes(id)).concat(ids)
  }
  const give = (player: number, ids: number[], text: string) => {
    lay(ids, text)
    s.closed = s.closed.filter((id) => !ids.includes(id))
    s.open = s.open.filter((id) => !ids.includes(id))
    s.home = s.home.map((h) => h.filter((id) => !ids.includes(id)))
    const id = s.nextWordId++
    s.players[player].words.push({ id, tiles: ids, text })
    return id
  }
  return { s, near, lay, uncover, give }
}
const move = (m: Partial<MapMove>): MapMove => ({ kind: 'claim', own: [], open: [], home: [], words: [], ...m })
const why = (s: MapState, m: Partial<MapMove>, player = 0) => {
  const v = checkMapMove(s, dict, player, move(m))
  return v.ok ? 'ok' : v.reason
}

describe('the map', () => {
  it('gives everyone the same kind of start, apart from each other', () => {
    for (const n of [2, 3, 4])
      for (let seed = 0; seed < 50; seed++) {
        const s = createMapGame(seed, Array.from({ length: n }, (_, i) => 'P' + i), n)
        sound(s)
        for (const land of s.home) {
          expect(land.length).toBe(4)
          expect(land.filter((id) => isVowel(s.tiles[id].letter)).length).toBe(2)
          expect(land.some((id) => 'jqxz'.includes(s.tiles[id].letter))).toBe(false)
        }
        for (let p = 0; p < n; p++) for (let o = 0; o < n; o++)
          if (o !== p) expect(s.home[o].some((id) => borderOf(s, p).has(id))).toBe(false)
        expect(s.open).toEqual([grid(s.radius).centre])
      }
  })

  it('only lets you uncover two hexes a turn, next to your land', () => {
    const g = start(3, 'easy', [false, false])
    g.s.turn = 0
    const border = g.s.closed.filter((id) => borderOf(g.s, 0).has(id))
    const far = g.s.closed.find((id) => !border.includes(id))!
    expect(g.scout(0, far)).toBe(false)
    expect(g.scout(0, border[0])).toBe(true)
    expect(g.scout(1, border[1])).toBe(false)
    expect(g.scout(0, border[1])).toBe(true)
    expect(scoutable(g.s, 0)).toEqual([])
    g.pass(0)
    expect(g.s.turn).toBe(1)
  })
})

describe('phases', () => {
  it('uncovers two hexes a turn even if nobody taps, then opens Phase 2 to stealing', () => {
    const g = start(4, 'easy', [false, false])
    let turns = 0
    while (g.d.mode !== 'break') {
      if (g.d.mode === 'turn') {
        g.pass(g.s.turn)
        turns++
      }
      g.tick(1.1)
    }
    expect(turns).toBe(14)
    expect(g.s.closed).toEqual([])
    g.continueToPhase2()
    expect(g.s.phase).toBe(2)
  })

  it('lets a boxed-in player uncover any hidden hex', () => {
    const { s, uncover } = scene()
    s.phase = 1
    uncover([...borderOf(s, 0)])
    expect(scoutable(s, 0)).toEqual(s.closed)
  })

  it('has no stealing or letting go in Phase 1', () => {
    const { s, give } = scene()
    s.phase = 1
    const cat = give(1, [...borderOf(s, 0)].slice(0, 3), 'cat')
    const mine = give(0, s.closed.slice(0, 4), 'cart')
    expect(why(s, { kind: 'steal', steal: { from: 1, word: cat }, own: [mine] })).toMatch(/Phase 2/)
    expect(why(s, { kind: 'discard', own: [mine] })).toMatch(/Phase 2/)
  })
})

describe('moves', () => {
  it('takes open letters that touch your land, with or without starting letters', () => {
    const { s, near, lay, uncover } = scene()
    const home = s.home[0]
    lay(home, 'cate')
    const border = [...borderOf(s, 0)]
    const far = s.closed.find((id) => !border.includes(id) && !near[border[0]].includes(id))!
    lay([border[0], far], 'rr')
    uncover([border[0], far])
    expect(why(s, { home: home.slice(0, 3), words: [{ tiles: home.slice(0, 3), text: 'cat' }] })).toBe('ok')
    const cart = (r: number) => ({ home: home.slice(0, 3), open: [r], words: [{ tiles: [home[0], home[1], r, home[2]], text: 'cart' }] })
    expect(why(s, cart(border[0]))).toBe('ok')
    expect(why(s, cart(far))).toMatch(/touch your land/)
  })

  it('steals only a touching word, and only by mixing it with your own letters', () => {
    const { s, near, lay, give } = scene()
    const home = s.home[0]
    lay(home, 'rnob')
    const next = [...borderOf(s, 0)][0]
    const chain = [next, ...near[next].filter((id) => s.closed.includes(id)).slice(0, 2)]
    const cat = give(1, chain, 'cat')
    const steal = { from: 1, word: cat }
    const cart = [{ tiles: [chain[0], chain[1], home[0], chain[2]], text: 'cart' }]
    expect(why(s, { kind: 'steal', steal, home: [home[0]], words: cart })).toBe('ok')
    expect(why(s, { kind: 'steal', steal, words: [{ tiles: [chain[1], chain[0], chain[2]], text: 'act' }] })).toMatch(/anagram/)
    s.players[1].words[0].safe = true
    expect(why(s, { kind: 'steal', steal, home: [home[0]], words: cart })).toMatch(/protected/)
    s.players[1].words = []
    const away = give(1, s.closed.filter((id) => !borderOf(s, 0).has(id)).slice(0, 3), 'cat')
    const t = s.players[1].words[0].tiles
    expect(why(s, { kind: 'steal', steal: { from: 1, word: away }, home: [home[0]], words: [{ tiles: [t[0], t[1], home[0], t[2]], text: 'cart' }] }))
      .toMatch(/does not touch/)
  })

  it('never lets a capital be stolen', () => {
    const { s, near, lay, give } = scene()
    lay(s.home[0], 'rnob')
    const next = [...borderOf(s, 0)][0]
    const far = s.corners[1]
    const chain = [next, near[next].find((id) => s.closed.includes(id))!, far]
    const cat = give(1, chain, 'cat')
    expect(why(s, { kind: 'steal', steal: { from: 1, word: cat }, home: [s.home[0][0]], words: [{ tiles: [chain[0], chain[1], s.home[0][0], far], text: 'cart' }] }))
      .toMatch(/capital/)
  })

  it('keeps your corner as land even when a rival holds its letter', () => {
    const { s, give } = scene()
    s.home[0] = []
    give(1, [s.corners[0]], 'a')
    expect(landOf(s, 0).has(s.corners[0])).toBe(true)
    expect(borderOf(s, 0).size).toBe(3)
  })

  it('lets go of letters, which stay uncovered on the map', () => {
    const { s, give } = scene()
    const ids = s.closed.slice(0, 4)
    const cart = give(0, ids, 'cart')
    const cat = [{ tiles: [ids[0], ids[1], ids[3]], text: 'cat' }]
    expect(why(s, { kind: 'claim', own: [cart], words: cat })).toMatch(/new letter/)
    expect(why(s, { kind: 'discard', own: [cart], words: cat })).toBe('ok')
  })
})

describe('whole games', () => {
  for (const level of ['easy', 'medium', 'hard'] as Level[])
    for (const n of [2, 3, 4])
      it(`${level}, ${n} players: ends in time with a sound map`, () => {
        const N = 12
        const sum = { min: 0, pass: 0, steal: 0, claim: 0, hidden: 0, open: 0, top: 0, low: 0, len: 0, words: 0, firstWins: 0, slow: 0, changes: 0 }
        for (let seed = 1; seed <= N; seed++) {
          const g = start(seed, level, Array(n).fill(true))
          const first = g.s.turn
          let seconds = 0
          let lead = -1
          while (g.d.mode !== 'over' && seconds < 1200) {
            const t0 = performance.now()
            g.tick(0.1)
            sum.slow = Math.max(sum.slow, performance.now() - t0)
            seconds += 0.1
            const scores = g.s.players.map((p) => playerScore(g.s, p.id))
            const now = scores.indexOf(Math.max(...scores))
            if (now !== lead) { sum.changes++; lead = now }
          }
          sound(g.s)
          for (const p of g.s.players) expect(p.words.length + g.s.home[p.id].length).toBeGreaterThan(0)
          expect(g.d.mode).toBe('over')
          expect(g.s.closed).toEqual([])
          // A person taking every second of every turn must still finish inside 15 minutes.
          const theirs = Math.ceil((g.s.tiles.length - 1 - 4 * n) / 2 / n) + g.s.maxTurns / n
          expect(seconds + theirs * 46).toBeLessThan(900)
          const at = g.s.log.findIndex((e) => e.kind === 'phase2')
          expect(g.s.log.findIndex((e) => e.kind === 'steal') + 1 || Infinity).toBeGreaterThan(at)
          const count = (k: string) => g.s.log.filter((e) => e.kind === k).length
          const scores = g.s.players.map((p) => playerScore(g.s, p.id))
          const words = g.s.players.flatMap((p) => p.words)
          sum.min += seconds / 60; sum.pass += count('pass'); sum.steal += count('steal'); sum.claim += count('claim')
          sum.hidden += g.s.closed.length; sum.open += g.s.open.length; sum.top += Math.max(...scores); sum.low += Math.min(...scores)
          sum.len += words.reduce((a, w) => a + w.text.length, 0); sum.words += words.length
          if (g.s.winners.includes(first)) sum.firstWins++
        }
        const a = (x: number) => (x / N).toFixed(1)
        console.log(`${level} x${n}: ${a(sum.min)} min, claims ${a(sum.claim)} steals ${a(sum.steal)} passes ${a(sum.pass)}, hidden ${a(sum.hidden)} open ${a(sum.open)}, ` +
          `scores ${a(sum.low)}-${a(sum.top)}, words ${a(sum.words)} of ${(sum.len / sum.words).toFixed(1)}, lead changes ${a(sum.changes)}, first won ${sum.firstWins}/${N}, slowest ${sum.slow.toFixed(0)} ms`)
      }, 120000)
})
