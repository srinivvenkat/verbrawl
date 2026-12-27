import { describe, expect, it } from 'vitest'
import { LETTER_COUNTS } from '../src/engine/config'
import {
  applyMove, checkMove, createGame, endTurn, failClaim, flipTile, passTurn, playerScore, safeWords, startPhase2,
  wordScore, type GameState, type Move,
} from '../src/engine/game'
import { board, dict, spell } from './helpers'

const reason = (s: GameState, m: Move, p = 0) => {
  const v = checkMove(s, dict, p, m)
  return v.ok ? 'ok' : v.reason
}
const claim = (s: GameState, own: number[], open: string, ...words: string[]): Move => {
  const ids: number[] = []
  for (const l of open) ids.push(s.open.find((id) => !ids.includes(id) && s.tiles[id].letter === (l === '_' ? '' : l))!)
  const mine = s.players[0].words.filter((w) => own.includes(w.id)).flatMap((w) => w.tiles)
  return { kind: 'claim', own, open: ids, words: spell(s, [...mine, ...ids], ...words) }
}
const steal = (s: GameState, own: number[], word: number, ...words: string[]): Move => {
  const mine = s.players[0].words.filter((w) => own.includes(w.id)).flatMap((w) => w.tiles)
  const theirs = s.players[1].words.find((w) => w.id === word)!.tiles
  return { kind: 'steal', own, open: [], steal: { from: 1, word }, words: spell(s, [...mine, ...theirs], ...words) }
}

describe('words', () => {
  it.each(['runner', 'quickly', 'undo', 'left', 'saw', 'building', 'bigger', 'glass', 'bus', 'news', 'cart'])('allows %s', (w) =>
    expect(dict.check(w).ok).toBe(true))
  it.each(['cats', 'running', 'geese', 'ate', 'walked', 'boxes', 'went', 'children', 'handshakes'])('rejects %s as a form', (w) =>
    expect(dict.check(w)).toEqual({ ok: false, reason: `${w.toUpperCase()} is a plural or verb form` }))
  it('rejects short and unknown words', () => {
    expect(dict.check('at').ok).toBe(false)
    expect(dict.check('blorf').ok).toBe(false)
  })
})

describe('setup', () => {
  it('deals 50 tiles with three open', () => {
    const s = createGame(5, ['a', 'b'])
    expect(s.tiles).toHaveLength(50)
    expect(s.open).toHaveLength(3)
    expect(s.closed).toHaveLength(47)
    expect(s.tiles.filter((t) => !t.letter)).toHaveLength(1)
    expect(s.tiles.filter((t) => 'jqxz'.includes(t.letter || '?'))).toHaveLength(1)
    expect(Object.values(LETTER_COUNTS).reduce((a, b) => a + b)).toBe(48)
  })
})

describe('claims', () => {
  it('makes a word from open tiles alone', () => {
    const s = board([[], []], 'catx', 1)
    const m = claim(s, [], 'cat', 'cat')
    expect(reason(s, m)).toBe('ok')
    applyMove(s, 0, m)
    expect(s.players[0].words[0].text).toBe('cat')
    expect(s.open).toHaveLength(1)
  })
  it('rearranges own words around an open tile, into several words', () => {
    const s = board([['cat', 'barn'], []], 'r', 1)
    expect(reason(s, claim(s, [1, 2], 'r', 'cart', 'barn'))).toBe('ok')
  })
  it('needs an open tile and leaves nothing over', () => {
    const s = board([['cat'], []], 'rs', 1)
    expect(reason(s, claim(s, [1], '', 'act'))).toMatch(/at least one open tile/)
    expect(reason(s, claim(s, [1], 'rs', 'cart'))).toMatch(/One tile is left over/)
  })
  it('refuses derivatives, taken tiles and reused tiles', () => {
    const s = board([['cat'], []], 's', 1)
    expect(reason(s, claim(s, [1], 's', 'cats'))).toMatch(/plural/)
    const m = claim(s, [1], 's', 'cast')
    expect(reason(s, { ...m, words: [...m.words, ...m.words] })).toMatch(/do not match/)
    s.open = []
    expect(reason(s, m)).toMatch(/has been taken/)
  })
  it('lets the blank stand for a letter, score nothing, and change later', () => {
    const s = board([[], []], 'ca_r', 1)
    applyMove(s, 0, claim(s, [], 'ca_', 'cat'))
    expect(playerScore(s, 0)).toBe((3 + 1) * 3)
    const m = claim(s, [1], 'r', 'race')
    expect(reason(s, m)).toBe('ok')
  })
  it('is the only move in Phase 1', () => {
    const s = board([['barn'], ['cat']], '', 1)
    expect(reason(s, steal(s, [1], 2, 'cart', 'ban'))).toMatch(/Only claims/)
  })
  it('makes a failed claimer sit out two flips', () => {
    const s = createGame(1, ['a', 'b'])
    failClaim(s, 0)
    flipTile(s)
    expect(s.players[0].sitOut).toBe(1)
    flipTile(s)
    expect(s.players[0].sitOut).toBe(0)
  })
})

describe('steals', () => {
  it('follows the three examples in the design', () => {
    const s = board([['barn'], ['cat']])
    expect(reason(s, steal(s, [1], 2, 'cart', 'ban'))).toBe('ok')
    expect(reason(s, steal(s, [1], 2, 'act', 'barn'))).toMatch(/anagram is not enough/)
    expect(reason(s, steal(s, [1], 2, 'cat', 'bran'))).toMatch(/anagram is not enough/)
  })
  it('refuses an anagram alone, and a stolen word split into smaller words', () => {
    const s = board([['dog'], ['cat', 'carpet']])
    expect(reason(s, steal(s, [], 2, 'act'))).toMatch(/anagram is not enough/)
    expect(reason(s, steal(s, [1], 3, 'car', 'pet', 'god'))).toMatch(/anagram is not enough/)
  })
  it('cannot also use open tiles', () => {
    const s = board([['barn'], ['cat']], 's')
    const m = steal(s, [1], 2, 'cart', 'ban')
    expect(reason(s, { ...m, open: s.open })).toMatch(/only be used in a claim/)
  })
  it('protects a stolen word until its new owner has had another turn', () => {
    const s = board([['barn'], ['cat', 'dog']])
    s.turn = 0
    let safe = safeWords(s, 0)
    applyMove(s, 0, steal(s, [1], 2, 'cart', 'ban'))
    endTurn(s, safe)
    const cart = s.players[0].words[0]
    const back: Move = { kind: 'steal', own: [3], open: [], steal: { from: 0, word: cart.id }, words: [] }
    expect(reason(s, back, 1)).toMatch(/protected/)
    passTurn(s); endTurn(s, safeWords(s, 1))
    safe = safeWords(s, 0)
    passTurn(s); s.passes = 0; endTurn(s, safe)
    expect(reason(s, back, 1)).not.toMatch(/protected/)
  })
})

describe('discards', () => {
  it('returns tiles to the zone but must leave valid words', () => {
    const s = board([['cart'], []])
    const tiles = s.players[0].words[0].tiles
    const m: Move = { kind: 'discard', own: [1], open: [], words: spell(s, tiles, 'cat') }
    expect(reason(s, m)).toBe('ok')
    expect(reason(s, { ...m, words: spell(s, tiles, 'cart') })).toMatch(/Leave out/)
    expect(reason(s, { ...m, words: spell(s, tiles, 'rtc') })).toMatch(/not in the dictionary/)
    applyMove(s, 0, m)
    expect(s.open.map((id) => s.tiles[id].letter)).toEqual(['r'])
  })
})

describe('ending and scoring', () => {
  it('scores CART as 24', () => {
    const s = board([['cart'], []])
    expect(wordScore(s, s.players[0].words[0])).toBe(24)
  })
  it('starts Phase 2 with the fewest words, then the fewest tiles', () => {
    const s = board([['cat', 'dog'], ['cart'], ['cat']], '', 1)
    startPhase2(s, 0.9)
    expect(s.turn).toBe(2)
  })
  it('ends when everyone passes, and at the round limit', () => {
    const s = board([['cat'], ['cart']])
    s.turn = 0
    for (let i = 0; i < 2; i++) { passTurn(s); endTurn(s, []) }
    expect(s.phase).toBe('over')
    expect(s.winners).toEqual([1])
    const t = board([['cat'], ['cart']])
    for (let i = 0; i < 12; i++) { expect(t.phase).toBe(2); passTurn(t); t.passes = 0; endTurn(t, []) }
    expect(t.phase).toBe('over')
  })
  it('is won outright by owning every tile', () => {
    const s = board([['barn'], ['cat']])
    applyMove(s, 0, steal(s, [1], 2, 'cart', 'ban'))
    expect(s.phase).toBe('over')
    expect(s.winners).toEqual([0])
  })
  it('breaks a tie by longest word, then shares the win', () => {
    // Both sides score 24, but CART is longer than GOD and EAR.
    const s = board([['cart'], ['god', 'ear']])
    expect(playerScore(s, 1)).toBe(24)
    passTurn(s); endTurn(s, []); passTurn(s); endTurn(s, [])
    expect(s.winners).toEqual([0])
    const t = board([['cart'], ['cart']])
    passTurn(t); endTurn(t, []); passTurn(t); endTurn(t, [])
    expect(t.winners).toEqual([0, 1])
  })
})
