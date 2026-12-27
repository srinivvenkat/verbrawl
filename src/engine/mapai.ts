import { layOut, Opponent, type Option } from './ai'
import { LETTER_VALUES } from './config'
import type { GameState, Word } from './game'
import { borderOf, checkMapMove, grid, isCapital, isVowel, landOf, scoutable, type MapMove, type MapState } from './map'

/** A computer opponent for Flat Earth. It sees only what a person in its seat could reach. */
export class MapOpponent extends Opponent {
  /** The hex to uncover next, or null when there are none left to uncover. */
  findScout(s: MapState, player: number): number | null {
    const border = borderOf(s, player)
    const choices = scoutable(s, player)
    if (!choices.length) return null
    if (this.level === 'easy') return choices[Math.floor(this.rng() * choices.length)]
    // The backs show sea for vowels and land for consonants. It looks for what it lacks, then heads inland.
    const { hexes } = grid(s.radius)
    const near = [...s.home[player], ...s.open.filter((id) => border.has(id))].map((id) => s.tiles[id].letter)
    const wantVowel = near.filter(isVowel).length < near.length * 0.4
    const rank = (id: number) => {
      const { q, r } = hexes[id]
      return (isVowel(s.tiles[id].letter) === wantVowel ? 0 : 2) + Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r)) + this.rng()
    }
    return choices.map((id) => [rank(id), id]).sort((a, b) => a[0] - b[0])[0][1]
  }

  findMapTurn(s: MapState, player: number): MapMove | null {
    const { spot, spotSteal } = this.skill
    const border = borderOf(s, player)
    const land = landOf(s, player)
    const withWords = (words: (p: number) => Word[], open: number[]): GameState =>
      ({ ...s, open, players: s.players.map((p) => ({ ...p, words: words(p.id) })) })

    const takes = withWords((p) => s.players[p].words, [...s.home[player], ...s.open.filter((id) => border.has(id))])
    // In a steal, each starting letter acts like a one-letter word of its own.
    const singles = s.home[player].map((id) => ({ id: -1 - id, tiles: [id], text: s.tiles[id].letter }))
    const raids = withWords(
      (p) => p === player ? [...s.players[p].words, ...singles]
        : s.players[p].words.filter((w) => !isCapital(s, p, w) && w.tiles.some((id) => border.has(id) || land.has(id))), [])

    const options = [
      ...this.claims(takes, player, spot, true).map((o) => ({ o, view: takes })),
      ...(s.phase === 1 ? [] : this.steals(raids, player, spotSteal)).map((o) => {
        // Starting letters cost nothing to use, so do not count them as points given up.
        for (const w of o.own) if (w.id < 0) o.gain += LETTER_VALUES[w.text]
        return { o, view: raids }
      }),
    ].filter(({ o }) => o.gain > 0).sort((a, b) => b.o.gain - a.o.gain)
    if (this.level === 'hard') {
      const best = options.slice(0, 6)
      best.forEach(({ o }) => (o.gain -= this.exposure(s, player, o)))
      best.sort((a, b) => b.o.gain - a.o.gain)
      options.splice(0, best.length, ...best)
    }
    for (const { o, view } of options) {
      const move = this.toMapMove(s, player, view, o)
      if (move && checkMapMove(s, this.dict, player, move).ok) return move
    }
    return null
  }

  private toMapMove(s: MapState, player: number, view: GameState, o: Option): MapMove | null {
    const move = layOut(view, o)
    if (!move) return null
    const isHome = (id: number) => s.home[player].includes(id)
    return {
      ...move, own: move.own.filter((id) => id >= 0), open: move.open.filter((id) => !isHome(id)),
      home: move.words.flatMap((w) => w.tiles).filter(isHome),
    }
  }
}
