import { useEffect, useState } from 'react'
import { APP_NAME } from '../engine/config'
import { loadDictionary, type Dictionary } from '../engine/dictionary'
import { Lexicon } from '../engine/lexicon'
import { BOT_NAMES, Match } from '../engine/match'
import { isCode } from '../net/peer'
import { Board } from './Board'
import { Choice, LEVELS } from './Choice'
import { Friends } from './Friends'
import { HowTo } from './HowTo'
import { soloTable, type Table } from './table'
import { loadGame, loadSetup, loadStats, saveGame, saveSetup, type Setup } from './storage'

/** Phones cannot connect to each other from inside another site's frame, such as a Claude page. */
const canConnect = 'RTCPeerConnection' in window && window.self === window.top
const invited = () => {
  const code = /^#join-(.+)$/.exec(location.hash)?.[1] ?? ''
  return canConnect && isCode(code) ? code : ''
}

export function App() {
  const [words, setWords] = useState<{ dict: Dictionary; lex: Lexicon } | null>(null)
  const [failed, setFailed] = useState(false)
  const [game, setGame] = useState<{ table: Table; key: number } | null>(null)
  const [setup, setSetup] = useState<Setup>(loadSetup)
  const [help, setHelp] = useState(false)
  const [friends, setFriends] = useState(() => invited() !== '')
  const [code, setCode] = useState(invited)
  const [saved, setSaved] = useState(loadGame)

  useEffect(() => {
    loadDictionary().then((dict) => setWords({ dict, lex: new Lexicon(dict) }), () => setFailed(true))
  }, [])

  const choose = (s: Setup) => {
    setSetup(s)
    saveSetup(s)
  }
  useEffect(() => {
    const follow = () => {
      if (!invited()) return
      setCode(invited())
      setFriends(true)
    }
    addEventListener('hashchange', follow)
    return () => removeEventListener('hashchange', follow)
  }, [])
  const play = (match: Match) =>
    setGame({ key: match.d.seed, table: soloTable(match, { leave: () => { saveGame(match.d); leave() }, end: () => { saveGame(null); leave() }, again: start }) })
  const start = () => {
    if (!words) return
    const seats = [{ name: 'You', bot: false }, ...BOT_NAMES.slice(0, setup.rivals).map((name) => ({ name, bot: true }))]
    play(new Match(words.dict, words.lex, { level: setup.level, seats, seed: Math.floor(Math.random() * 2 ** 31) }))
  }
  const resume = () => {
    if (!words || !saved) return
    try {
      play(new Match(words.dict, words.lex, saved))
    } catch {
      saveGame(null)
      setSaved(null)
    }
  }
  function leave() {
    setGame(null)
    setSaved(loadGame())
  }

  if (game && words) return <Board key={game.key} table={game.table} dict={words.dict} />
  if (friends)
    return (
      <Friends key={code} words={words} code={code} level={setup.level} onHome={() => {
        history.replaceState(null, '', location.pathname + location.search)
        setCode('')
        setFriends(false)
      }} />
    )

  const stats = loadStats()
  return (
    <main className="home">
      <h1 aria-label={APP_NAME}>
        {[...APP_NAME].map((l, i) => <span key={i} className="tile" aria-hidden="true">{l.toUpperCase()}</span>)}
      </h1>
      <p className="lede">Grab letters, build words, then steal everyone else's.</p>

      {canConnect && (
        <section className="setup">
          <button className="go" onClick={() => setFriends(true)}>Play with friends</button>
        </section>
      )}
      <section className="setup">
        <h2>Play solo</h2>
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
