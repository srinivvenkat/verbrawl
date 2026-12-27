import { Capacitor } from '@capacitor/core'
import { useEffect, useState } from 'react'
import { APP_NAME } from '../engine/config'
import { loadDictionary, type Dictionary } from '../engine/dictionary'
import { Lexicon } from '../engine/lexicon'
import { BOT_NAMES, Match } from '../engine/match'
import { MapMatch } from '../engine/mapmatch'
import { isCode } from '../net/peer'
import { Board } from './Board'
import { Choice, LEVELS } from './Choice'
import { Controls, longest, mostRivals, rivalsIn } from './Controls'
import { Friends } from './Friends'
import { HowTo, MapHowTo } from './HowTo'
import { MapBoard } from './MapBoard'
import { soloTable, type Table } from './table'
import { loadGame, loadMap, loadSetup, loadStats, saveGame, saveMap, saveSetup, type Setup, type World } from './storage'

/** Phones cannot connect to each other from inside another site's frame, such as a Claude page. */
const canConnect = 'RTCPeerConnection' in window && window.self === window.top
const ANDROID_APP = 'https://github.com/srinivvenkat/verbrawl/releases/latest/download/verbrawl.apk'
const WORLDS: { id: World; name: string; note: string }[] = [
  { id: 'flat', name: 'Flat Earth', note: 'Explore a map, then steal from your neighbours. Take turns.' },
  { id: 'space', name: 'Hyper space', note: 'Race to claim floating letters, then steal from anyone.' },
]
const invited = () => {
  const code = /^#join-(.+)$/.exec(location.hash)?.[1] ?? ''
  return canConnect && isCode(code) ? code : ''
}

export function App() {
  const [words, setWords] = useState<{ dict: Dictionary; lex: Lexicon } | null>(null)
  const [failed, setFailed] = useState(false)
  const [game, setGame] = useState<{ table: Table; key: number } | null>(null)
  const [map, setMap] = useState<MapMatch | null>(null)
  const [setup, setSetup] = useState<Setup>(loadSetup)
  const [help, setHelp] = useState(false)
  const [friends, setFriends] = useState(() => invited() !== '')
  const [code, setCode] = useState(invited)
  const [saved, setSaved] = useState(loadGame)
  const [savedMap, setSavedMap] = useState(loadMap)
  const flat = setup.world === 'flat'
  const rivals = rivalsIn(setup)
  const [controls, setControls] = useState(false)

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
    const seats = [{ name: 'You', bot: false }, ...BOT_NAMES.slice(0, rivals).map((name) => ({ name, bot: true }))]
    const from = { level: setup.level, seats, seed: Math.floor(Math.random() * 2 ** 31) }
    if (flat) setMap(new MapMatch(words.dict, words.lex, { ...from, rules: setup.flat }))
    else play(new Match(words.dict, words.lex, { ...from, rules: setup.space }))
  }
  const canResume = flat ? savedMap : saved
  const resume = () => {
    if (!words) return
    try {
      if (flat && savedMap) setMap(new MapMatch(words.dict, words.lex, savedMap))
      else if (saved) play(new Match(words.dict, words.lex, saved))
    } catch {
      if (flat) saveMap(null)
      else saveGame(null)
      leave()
    }
  }
  function leave() {
    setGame(null)
    setMap(null)
    setSaved(loadGame())
    setSavedMap(loadMap())
  }

  if (game && words) return <Board key={game.key} table={game.table} dict={words.dict} />
  if (map && words) return <MapBoard key={map.d.seed} match={map} dict={words.dict} leave={leave} end={() => { saveMap(null); leave() }} again={start} />
  if (friends)
    return (
      <Friends key={code} words={words} code={code} level={setup.level} rules={setup.space} onHome={() => {
        history.replaceState(null, '', location.pathname + location.search)
        setCode('')
        setFriends(false)
      }} />
    )

  const stats = loadStats(setup.world)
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
        <div className="worlds" role="group" aria-label="World">
          {WORLDS.map((w) => (
            <button key={w.id} type="button" className="world" data-world={w.id} aria-pressed={setup.world === w.id} onClick={() => choose({ ...setup, world: w.id })}>
              <WorldArt world={w.id} />
              <b>{w.name}</b>
              <span>{w.note}</span>
            </button>
          ))}
        </div>
        <Choice label="Opponents" value={rivals} options={([[1, '1'], [2, '2'], [3, '3']] as [number, string][]).slice(0, mostRivals(setup))} onPick={(rivals) => choose({ ...setup, rivals })} />
        <Choice label="Difficulty" value={setup.level} options={LEVELS.map((l) => [l.id, l.name])} onPick={(level) => choose({ ...setup, level })} />
        <p className="note">{LEVELS.find((l) => l.id === setup.level)!.note}</p>
        <button className="plain controls" onClick={() => setControls(true)}>
          <b>Controls</b>
          <span>{flat ? `${3 * setup.flat.radius * (setup.flat.radius + 1) + 1} hexes` : `${setup.space.tiles} tiles`}, {longest(setup)}</span>
        </button>
        {canResume && <button className="go" disabled={!words} onClick={resume}>Resume game</button>}
        <button className={canResume ? 'plain' : 'go'} disabled={!words} onClick={start}>
          {failed ? 'The dictionary did not load' : words ? (canResume ? 'Start a new game' : 'Start game') : 'Loading words…'}
        </button>
        <button className="plain" onClick={() => setHelp(true)}>How to play</button>
      </section>
      {!Capacitor.isNativePlatform() && <a className="getapp" href={ANDROID_APP}>Get the Android app</a>}

      {stats.played > 0 && (
        <p className="stats">
          {WORLDS.find((w) => w.id === setup.world)!.name}: {stats.won} won of {stats.played} played. Best score {stats.best}. Best word {stats.bestWord.toUpperCase()} for {stats.bestWordScore}.
        </p>
      )}
      {controls && <Controls setup={setup} onChange={choose} onClose={() => setControls(false)} />}
      {help && (flat ? <MapHowTo rules={setup.flat} onClose={() => setHelp(false)} /> : <HowTo rules={setup.space} onClose={() => setHelp(false)} />)}
    </main>
  )
}

/** Flat Earth is a disc on a wall of ice. Hyper space is a ringed planet. */
function WorldArt({ world }: { world: World }) {
  return world === 'flat' ? (
    <svg viewBox="0 0 80 44" aria-hidden="true">
      <path d="M6 20v7c0 8 15 14 34 14s34-6 34-14v-7Z" fill="#8fb6d9" />
      <ellipse cx="40" cy="20" rx="34" ry="14" fill="#eaf7ff" />
      <ellipse cx="40" cy="20" rx="29" ry="11" fill="#2f78c4" />
      <path d="M20 18q5-6 13-5t7 4q-3 5-9 5t-11-4ZM45 22q3-5 10-4t6 4q-4 4-10 3t-6-3ZM43 13q4-2 9-1t2 3q-8 1-11-2Z" fill="#4fa56b" />
    </svg>
  ) : (
    <svg viewBox="0 0 80 44" aria-hidden="true">
      <g fill="#fff"><circle cx="10" cy="10" r="1.2" /><circle cx="70" cy="8" r="1.5" /><circle cx="64" cy="36" r="1" /><circle cx="17" cy="34" r="1.4" /><circle cx="27" cy="6" r=".9" /></g>
      <circle cx="40" cy="22" r="13" fill="#f3a6ff" />
      <path d="M28 27a13 13 0 0 0 24 0q-12 5-24 0Z" fill="#b668d6" />
      <path d="M28 18Q14 24 17 28T42 26T64 15T52 16" fill="none" stroke="#ffd34d" strokeWidth="2.6" strokeLinecap="round" />
    </svg>
  )
}
