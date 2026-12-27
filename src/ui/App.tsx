import { useEffect, useState } from 'react'
import type { Level } from '../engine/ai'
import { APP_NAME } from '../engine/config'
import { loadDictionary, type Dictionary } from '../engine/dictionary'
import { Lexicon } from '../engine/lexicon'
import { SoloGame } from '../engine/solo'
import { Board } from './Board'
import { HowTo } from './HowTo'
import { loadGame, loadSetup, loadStats, saveGame, saveSetup, type Setup } from './storage'

const LEVELS: { id: Level; name: string; note: string }[] = [
  { id: 'easy', name: 'Easy', note: 'Short, everyday words and slow hands' },
  { id: 'medium', name: 'Medium', note: 'Common words, takes a good steal when it sees one' },
  { id: 'hard', name: 'Hard', note: 'Big vocabulary, quick claims, guards its words' },
]

function Choice<T extends string | number>(p: { label: string; value: T; options: [T, string][]; onPick: (v: T) => void }) {
  return (
    <fieldset className="choice">
      <legend>{p.label}</legend>
      {p.options.map(([v, text]) => (
        <button key={v} type="button" aria-pressed={v === p.value} onClick={() => p.onPick(v)}>{text}</button>
      ))}
    </fieldset>
  )
}

export function App() {
  const [words, setWords] = useState<{ dict: Dictionary; lex: Lexicon } | null>(null)
  const [failed, setFailed] = useState(false)
  const [game, setGame] = useState<SoloGame | null>(null)
  const [setup, setSetup] = useState<Setup>(loadSetup)
  const [help, setHelp] = useState(false)
  const [saved, setSaved] = useState(loadGame)

  useEffect(() => {
    loadDictionary().then((dict) => setWords({ dict, lex: new Lexicon(dict) }), () => setFailed(true))
  }, [])

  const choose = (s: Setup) => {
    setSetup(s)
    saveSetup(s)
  }
  const start = () => {
    if (!words) return
    setGame(new SoloGame(words.dict, words.lex, { ...setup, seed: Math.floor(Math.random() * 2 ** 31) }))
  }
  const resume = () => {
    if (!words || !saved) return
    try {
      setGame(new SoloGame(words.dict, words.lex, saved))
    } catch {
      saveGame(null)
      setSaved(null)
    }
  }
  const leave = () => {
    setGame(null)
    setSaved(loadGame())
  }

  if (game && words) return <Board key={game.d.seed} game={game} dict={words.dict} onLeave={leave} onAgain={start} />

  const stats = loadStats()
  return (
    <main className="home">
      <h1 aria-label={APP_NAME}>
        {[...APP_NAME].map((l, i) => <span key={i} className="tile" aria-hidden="true">{l.toUpperCase()}</span>)}
      </h1>
      <p className="lede">Grab letters, build words, then steal everyone else's.</p>

      <section className="setup">
        <Choice label="Opponents" value={setup.rivals} options={[[1, '1'], [2, '2'], [3, '3']]} onPick={(rivals) => choose({ ...setup, rivals })} />
        <Choice label="Difficulty" value={setup.level} options={LEVELS.map((l) => [l.id, l.name])} onPick={(level) => choose({ ...setup, level })} />
        <p className="note">{LEVELS.find((l) => l.id === setup.level)!.note}</p>
        {saved && <button className="go" disabled={!words} onClick={resume}>Resume game</button>}
        <button className={saved ? 'plain' : 'go'} disabled={!words} onClick={start}>
          {failed ? 'The dictionary did not load' : words ? (saved ? 'Start a new game' : 'Start game') : 'Loading words…'}
        </button>
        <button className="plain" onClick={() => setHelp(true)}>How to play</button>
      </section>

      {stats.played > 0 && (
        <p className="stats">
          {stats.won} won of {stats.played} played. Best score {stats.best}. Best word {stats.bestWord.toUpperCase()} for {stats.bestWordScore}.
        </p>
      )}
      {help && <HowTo onClose={() => setHelp(false)} />}
    </main>
  )
}
