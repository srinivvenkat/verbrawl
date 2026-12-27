import type { Level } from '../engine/ai'

export const LEVELS: { id: Level; name: string; note: string }[] = [
  { id: 'easy', name: 'Easy', note: 'Short, everyday words and slow hands' },
  { id: 'medium', name: 'Medium', note: 'Common words, takes a good steal when it sees one' },
  { id: 'hard', name: 'Hard', note: 'Big vocabulary, quick claims, guards its words' },
]

export function Choice<T extends string | number>(p: { label: string; value: T; options: [T, string][]; onPick: (v: T) => void }) {
  return (
    <fieldset className="choice">
      <legend>{p.label}</legend>
      {p.options.map(([v, text]) => (
        <button key={v} type="button" aria-pressed={v === p.value} onClick={() => p.onPick(v)}>{text}</button>
      ))}
    </fieldset>
  )
}
