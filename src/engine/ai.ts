import { LETTER_VALUES } from './config'
import type { Dictionary } from './dictionary'
import { checkMove, type GameState, type Move, type Spelling, type Word } from './game'
import { countLetters, type Counts, type Lexicon } from './lexicon'
import type { Rng } from './rng'

export type Level = 'easy' | 'medium' | 'hard'

export interface Skill {
  /** Rarest word tier the opponent knows. */
  tier: number
  maxLength: number
  /** Chance of looking for a claim each time the board changes. */
  alert: number
  /** Chance of spotting any one possible word in Phase 1, and in Phase 2. */
  spot: number
  spotSteal: number
  /** Seconds between spotting a word and tapping Claim. */
  react: [number, number]
}

export const SKILLS: Record<Level, Skill> = {
  easy: { tier: 1, maxLength: 5, alert: 0.35, spot: 0.15, spotSteal: 0.04, react: [6, 12] },
  medium: { tier: 2, maxLength: 7, alert: 0.6, spot: 0.25, spotSteal: 0.15, react: [3, 8] },
  hard: { tier: 3, maxLength: 12, alert: 0.9, spot: 0.5, spotSteal: 0.6, react: [1.5, 4] },
}

export interface Option {
  kind: 'claim' | 'steal'
  own: Word[]
  words: string[]
  steal?: { from: number; word: Word }
  gain: number
}

const points = (text: string) => {
  let sum = 0
  for (const l of text) sum += LETTER_VALUES[l]
  return sum * text.length
}
const total = (words: string[]) => words.reduce((n, w) => n + points(w), 0)
const add = (a: Counts, b: Counts) => a.map((n, i) => n + b[i])

function groups(words: Word[], max: number): Word[][] {
  const out: Word[][] = [[]]
  words.forEach((w, i) => {
    out.push([w])
    if (max > 1) words.slice(i + 1).forEach((v) => out.push([w, v]))
  })
  return out
}

/** Turns words into tiles, using real letters first and the open blank last. */
export function layOut(s: GameState, o: Option): Move | null {
  const pool = [...o.own, ...(o.steal ? [o.steal.word] : [])].flatMap((w) =>
    w.tiles.map((id, i) => ({ id, letter: w.text[i], open: false })))
  if (o.kind === 'claim') for (const id of s.open) pool.push({ id, letter: s.tiles[id].letter, open: true })
  const open: number[] = []
  const words: Spelling[] = []
  for (const text of o.words) {
    const tiles: number[] = []
    for (const l of text) {
      let at = pool.findIndex((t) => t.letter === l && !t.open)
      if (at < 0) at = pool.findIndex((t) => t.letter === l)
      if (at < 0) at = pool.findIndex((t) => t.letter === '')
      if (at < 0) return null
      const [t] = pool.splice(at, 1)
      if (t.open) open.push(t.id)
      tiles.push(t.id)
    }
    words.push({ tiles, text })
  }
  return {
    kind: o.kind, own: o.own.map((w) => w.id), open, words,
    ...(o.steal ? { steal: { from: o.steal.from, word: o.steal.word.id } } : {}),
  }
}

export class Opponent {
  constructor(
    protected readonly lex: Lexicon,
    protected readonly dict: Dictionary,
    readonly level: Level,
    protected readonly rng: Rng,
  ) {}

  get skill() {
    return SKILLS[this.level]
  }

  reactionTime(): number {
    const [a, b] = this.skill.react
    return a + this.rng() * (b - a)
  }

  protected claims(s: GameState, player: number, chance: number, twoWords: boolean): Option[] {
    const { tier, maxLength } = this.skill
    const limit = this.lex.ends[tier]
    const letters = s.open.map((id) => s.tiles[id].letter)
    const blanks = letters.filter((l) => !l).length
    const extra = countLetters(letters.join(''))
    const out: Option[] = []
    const consider = (own: Word[], words: string[]) => {
      if (words.some((w) => w.length > maxLength) || this.rng() > chance) return
      out.push({ kind: 'claim', own, words, gain: total(words) - total(own.map((w) => w.text)) })
    }
    for (const own of groups(s.players[player].words, 2)) {
      const need = countLetters(own.map((w) => w.text).join(''))
      for (const w of this.lex.extend(need, extra, blanks, limit)) consider(own, [w])
    }
    if (twoWords)
      for (const w of s.players[player].words)
        for (const l of new Set(letters.filter(Boolean)))
          for (const words of this.lex.split(countLetters(w.text + l), limit)) if (words.length > 1) consider([w], words)
    return out
  }

  protected steals(s: GameState, player: number, chance: number): Option[] {
    const { tier, maxLength } = this.skill
    const limit = this.lex.ends[tier]
    const mine = s.players[player].words
    const share = 1 / Math.max(1, s.players.length - 1)
    const out: Option[] = []
    for (const rival of s.players) {
      if (rival.id === player) continue
      for (const target of rival.words) {
        if (target.safe) continue
        const base = countLetters(target.text)
        for (const own of groups(mine, 2)) {
          if (!own.length) continue
          const pool = add(base, countLetters(own.map((w) => w.text).join('')))
          const splits = own.length === 1 ? this.lex.split(pool, limit) : this.lex.anagrams(pool, limit).map((w) => [w])
          for (const words of splits) {
            if (words.some((w) => w.length > maxLength) || this.rng() > chance) continue
            out.push({
              kind: 'steal', own, words, steal: { from: rival.id, word: target },
              gain: total(words) - total(own.map((w) => w.text)) + points(target.text) * share,
            })
          }
        }
      }
    }
    return out
  }

  /** The first choice that survives a full rules check. */
  private pick(s: GameState, player: number, options: Option[]): Move | null {
    for (const o of options) {
      const move = layOut(s, o)
      if (move && checkMove(s, this.dict, player, move).ok) return move
    }
    return null
  }

  /** Phase 1: a claim to go for, or null if the opponent sees nothing this time. */
  findClaim(s: GameState, player: number): Move | null {
    if (this.rng() > this.skill.alert) return null
    const options = this.claims(s, player, this.skill.spot, false).filter((o) => o.gain > 0)
    if (this.level === 'easy') options.sort(() => this.rng() - 0.5)
    else options.sort((a, b) => b.gain - a.gain)
    return this.pick(s, player, options)
  }

  /** Phase 2: the move to play, or null to pass. */
  findTurn(s: GameState, player: number): Move | null {
    const { spotSteal, spot } = this.skill
    const options = [...this.claims(s, player, spot, true), ...this.steals(s, player, spotSteal)]
      .filter((o) => o.gain > 0)
      .sort((a, b) => b.gain - a.gain)
    if (this.level === 'hard' && options.length > 1) {
      const best = options.slice(0, 6)
      best.forEach((o) => (o.gain -= this.exposure(s, player, o)))
      best.sort((a, b) => b.gain - a.gain)
      options.splice(0, best.length, ...best)
    }
    return this.pick(s, player, options)
  }

  /** What the next player could win back by stealing one of the new words. Words made in a steal are safe. */
  protected exposure(s: GameState, player: number, o: Option): number {
    if (o.kind === 'steal') return 0
    let next = (player + 1) % s.players.length
    while (s.players[next].resigned) next = (next + 1) % s.players.length
    const limit = this.lex.ends[2]
    let worst = 0
    for (const made of o.words)
      for (const w of s.players[next].words) {
        const splits = this.lex.split(add(countLetters(made), countLetters(w.text)), limit)
        if (splits.some((words) => !words.includes(made))) worst = Math.max(worst, points(made))
      }
    return worst / 2
  }
}

