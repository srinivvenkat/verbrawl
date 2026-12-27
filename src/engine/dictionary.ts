import { PACKED_WORDS } from './words.data'
import { MIN_WORD } from './config'

/** 0 = plural or verb form, 1 = very common … 4 = rare, 5 = legal but never played by the computer. */
export type Flag = 0 | 1 | 2 | 3 | 4 | 5

export type Verdict = { ok: true } | { ok: false; reason: string }

export class Dictionary {
  constructor(readonly flags: Map<string, Flag>) {}

  check(word: string): Verdict {
    const shown = word.toUpperCase()
    if (word.length < MIN_WORD) return { ok: false, reason: `${shown} is shorter than ${MIN_WORD} letters` }
    const flag = this.flags.get(word)
    if (flag === undefined) return { ok: false, reason: `${shown} is not in the dictionary` }
    if (flag === 0) return { ok: false, reason: `${shown} is a plural or verb form` }
    return { ok: true }
  }
}

export function unpack(text: string): Dictionary {
  const flags = new Map<string, Flag>()
  let prev = ''
  for (const m of text.matchAll(/([0-5])([A-Z])([a-z]*)/g)) {
    prev = prev.slice(0, m[2].charCodeAt(0) - 65) + m[3]
    flags.set(prev, Number(m[1]) as Flag)
  }
  return new Dictionary(flags)
}

export async function loadDictionary(): Promise<Dictionary> {
  const bytes = Uint8Array.from(atob(PACKED_WORDS), (c) => c.charCodeAt(0))
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))
  return unpack(await new Response(stream).text())
}
