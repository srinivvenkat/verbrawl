import type { Dictionary } from './dictionary'

export type Counts = Uint8Array

export function countLetters(text: string): Counts {
  const c = new Uint8Array(26)
  for (let i = 0; i < text.length; i++) c[text.charCodeAt(i) - 97]++
  return c
}

export const maskOf = (c: Counts) => c.reduce((m, n, i) => (n ? m | (1 << i) : m), 0)
const keyOf = (c: Counts) => String.fromCharCode(...c.map((n) => n + 48))

/** Words the computer opponents may play, commonest first, laid out for fast scanning. */
export class Lexicon {
  readonly words: string[] = []
  private readonly counts: Uint8Array
  private readonly masks: Int32Array
  private readonly byKey = new Map<string, number[]>()
  /** ends[t] = how many words belong to tiers 1..t. */
  readonly ends = [0, 0, 0, 0, 0]

  constructor(dict: Dictionary, maxLength = 12) {
    for (let tier = 1; tier <= 4; tier++) {
      for (const [w, f] of dict.flags) if (f === tier && w.length <= maxLength) this.words.push(w)
      this.ends[tier] = this.words.length
    }
    const n = this.words.length
    this.counts = new Uint8Array(n * 26)
    this.masks = new Int32Array(n)
    this.words.forEach((w, i) => {
      const c = countLetters(w)
      this.counts.set(c, i * 26)
      this.masks[i] = maskOf(c)
      const k = keyOf(c)
      const list = this.byKey.get(k)
      if (list) list.push(i)
      else this.byKey.set(k, [i])
    })
  }

  anagrams(c: Counts, limit: number): string[] {
    return (this.byKey.get(keyOf(c)) ?? []).filter((i) => i < limit).map((i) => this.words[i])
  }

  /**
   * Every word that uses all of `need`, plus at least one letter from `extra`.
   * `blanks` letters may be missing from both.
   */
  extend(need: Counts, extra: Counts, blanks: number, limit: number): string[] {
    const out: string[] = []
    const needMask = maskOf(need)
    let needLength = 0
    let most = blanks
    const total = new Uint8Array(26)
    for (let k = 0; k < 26; k++) {
      total[k] = need[k] + extra[k]
      needLength += need[k]
      most += total[k]
    }
    const absent = ~maskOf(total)
    scan: for (let i = 0; i < limit; i++) {
      const mask = this.masks[i]
      if (needMask & ~mask) continue
      if (!blanks && mask & absent) continue
      const length = this.words[i].length
      if (length <= needLength || length > most) continue
      let short = 0
      for (let k = 0, at = i * 26; k < 26; k++, at++) {
        const n = this.counts[at]
        if (n < need[k]) continue scan
        if (n > total[k] && (short += n - total[k]) > blanks) continue scan
      }
      out.push(this.words[i])
    }
    return out
  }

  /** Every way to split `pool` exactly into one word or two. */
  split(pool: Counts, limit: number): string[][] {
    const out = this.anagrams(pool, limit).map((w) => [w])
    const size = pool.reduce((a, b) => a + b, 0)
    if (size < 6) return out
    const absent = ~maskOf(pool)
    const rest = new Uint8Array(26)
    scan: for (let i = 0; i < limit; i++) {
      if (this.masks[i] & absent) continue
      const length = this.words[i].length
      if (length > size - 3 || length * 2 > size) continue
      for (let k = 0, at = i * 26; k < 26; k++, at++) {
        const n = this.counts[at]
        if (n > pool[k]) continue scan
        rest[k] = pool[k] - n
      }
      for (const other of this.anagrams(rest, limit)) out.push([this.words[i], other])
    }
    return out
  }
}
