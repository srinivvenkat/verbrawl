import zlib from 'node:zlib'
import { unpack } from '../src/engine/dictionary'
import { PACKED_WORDS } from '../src/engine/words.data'
import type { GameState, Spelling } from '../src/engine/game'
import { createGame } from '../src/engine/game'

export const dict = unpack(zlib.gunzipSync(Buffer.from(PACKED_WORDS, 'base64')).toString())

/** A game with the given words and open tiles. '_' is a blank; write its letter in capitals inside a word. */
export function board(words: string[][], open = '', phase: 1 | 2 = 2): GameState {
  const s = createGame(1, words.map((_, i) => 'P' + i))
  s.tiles = []
  s.closed = []
  s.phase = phase
  const tile = (letter: string) => s.tiles.push({ id: s.tiles.length, letter }) - 1
  words.forEach((list, p) => {
    s.players[p].words = list.map((w) => ({
      id: s.nextWordId++, text: w.toLowerCase(), tiles: [...w].map((l) => tile(/[A-Z]/.test(l) ? '' : l)),
    }))
  })
  s.open = [...open].map((l) => tile(l === '_' ? '' : l))
  return s
}

/** Spells words from a set of tiles, using each tile once. */
export function spell(s: GameState, from: number[], ...words: string[]): Spelling[] {
  const pool = [...from]
  return words.map((text) => ({
    text,
    tiles: [...text].map((l) => {
      let i = pool.findIndex((id) => s.tiles[id].letter === l)
      if (i < 0) i = pool.findIndex((id) => s.tiles[id].letter === '')
      if (i < 0) throw new Error(`no tile for ${l} in ${text}`)
      return pool.splice(i, 1)[0]
    }),
  }))
}
