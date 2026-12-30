import type { Level } from '../engine/ai'

export const LEVELS: { id: Level; name: string; note: string }[] = [
  { id: 'easy', name: 'Easy', note: 'Short, everyday words and slow hands' },
  { id: 'medium', name: 'Medium', note: 'Common words, takes a good steal when it sees one' },
  { id: 'hard', name: 'Hard', note: 'Big vocabulary, quick claims, guards its words' },
]

/** Zen drops every time limit and plays in turns. */
export function Pace({ zen, onPick }: { zen: boolean; onPick: (zen: boolean) => void }) {
  return (
    <>
      <Choice label="Pace" value={zen ? 'zen' : 'timed'} options={[['timed', 'Timed'], ['zen', 'Zen']]} onPick={(v) => onPick(v === 'zen')} />
      {zen && <p className="note">Take turns with no time limits. The game waits until you move or pass.</p>}
    </>
  )
}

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
