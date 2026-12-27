import { useEffect, useReducer, useRef, useState } from 'react'
import { MAP_TURN_SECONDS } from '../engine/config'
import type { Dictionary } from '../engine/dictionary'
import { playerScore, wordScore, type GameEvent, type GameState, type Word } from '../engine/game'
import { borderOf, canScout, checkMapMove, isCapital, isVowel, type MapMove, type MapState } from '../engine/map'
import type { MapMatch } from '../engine/mapmatch'
import { addRow, EMPTY, isEmpty, refresh, tapLoose, tapOpen, tapOwn, tapRival, toMove, type Draft } from './draft'
import { MapHowTo } from './HowTo'
import { MapView, type HexLook } from './MapView'
import { list, PauseSheet, PickLetter, Standings, Tray } from './shared'
import { Sheet } from './Sheet'
import { recordGame, saveMap } from './storage'

const ME = 0

function describe(s: MapState, e: GameEvent | undefined): string {
  if (!e) return ''
  const you = e.player === ME
  const who = you ? 'You' : s.players[e.player].name
  switch (e.kind) {
    case 'claim': return `${who} made ${list(e.made!)}`
    case 'steal': return `${who} stole ${e.stolen!.toUpperCase()} from ${e.from === ME ? 'you' : s.players[e.from!].name} to make ${list(e.made!)}`
    case 'discard': return `${who} let go of ${e.dropped} ${e.dropped === 1 ? 'letter' : 'letters'}`
    case 'pass': return `${who} passed`
    default: return 'The game is over'
  }
}

/** The shared word tray treats starting letters as open tiles, so split them again here. */
function toMapMove(s: MapState, view: GameState, d: Draft): MapMove {
  const move = toMove(view, d)
  const home = move.open.filter((id) => s.home[ME].includes(id))
  return { ...move, home, open: move.open.filter((id) => !home.includes(id)) }
}

export function MapBoard({ match, dict, leave, end, again }: {
  match: MapMatch
  dict: Dictionary
  /** Goes home and keeps the game for later. */
  leave: () => void
  end: () => void
  again: () => void
}) {
  const { d, s } = match
  const [, redraw] = useReducer((n: number) => n + 1, 0)
  const [raw, setDraft] = useState<Draft>(EMPTY)
  const [paused, setPaused] = useState(false)
  const [help, setHelp] = useState(false)
  const [asking, setAsking] = useState<number | null>(null)
  const [error, setError] = useState('')
  /** A word being looked at that cannot be used right now. */
  const [spot, setSpot] = useState<number | null>(null)
  const counted = useRef(false)
  const stopped = paused || help
  // On a short screen, start at the bottom so that your own corner is in view.
  const table = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (table.current) table.current.scrollTop = 9999
  }, [])

  useEffect(() => {
    let last = performance.now()
    let sinceSave = 0
    const save = () => saveMap(d.mode === 'over' ? null : d)
    const timer = setInterval(() => {
      const now = performance.now()
      const step = Math.min(0.5, (now - last) / 1000)
      last = now
      if (!stopped && !document.hidden) {
        match.tick(step)
        if ((sinceSave += step) > 2) {
          sinceSave = 0
          save()
        }
      }
      redraw()
    }, 100)
    const hide = () => {
      if (!document.hidden || d.mode === 'over') return
      save()
      setPaused(true)
    }
    document.addEventListener('visibilitychange', hide)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', hide)
    }
  }, [match, d, stopped])

  useEffect(() => {
    if (d.mode !== 'over' || counted.current) return
    counted.current = true
    saveMap(null)
    recordGame(s, ME, 'flat')
  }, [d.mode, s])

  useEffect(() => {
    setError('')
    setSpot(null)
  }, [d.mode, s.turn])

  const border = borderOf(s, ME)
  const reach = s.open.filter((id) => border.has(id))
  const view: GameState = { ...s, open: [...s.home[ME], ...reach] }
  const draft = refresh(view, ME, raw)
  const placed = new Set(draft.rows.flat())
  const myTurn = match.isTurn(ME)
  const move = toMapMove(s, view, draft)
  const verdict = myTurn && !isEmpty(draft) ? checkMapMove(s, dict, ME, move) : null
  const scoutable = new Set(myTurn ? s.closed.filter((id) => canScout(s, ME, id)) : [])

  const change = (next: Draft) => {
    setError('')
    setSpot(null)
    setDraft(next)
  }
  const explain = (reason: string, word: number | null = null) => {
    setError(reason)
    setSpot(word)
  }

  const tapWord = (player: number, w: Word) => {
    if (player === ME) return change(tapOwn(s, draft, w))
    const shown = w.text.toUpperCase()
    if (isCapital(s, player, w)) return explain(`${shown} is ${s.players[player].name}'s capital, so it cannot be stolen`, w.id)
    if (w.safe) return explain(`${shown} is protected until its owner has had a turn`, w.id)
    if (!w.tiles.some((id) => border.has(id) || id === s.corners[ME])) return explain(`${shown} does not touch your land yet`, w.id)
    // Open letters cannot be used in a steal, so they leave the tray. Starting letters can stay.
    change(tapRival({ ...s, open: reach }, draft, player, w))
  }

  const tapHex = (id: number) => {
    for (const p of s.players) {
      const w = p.words.find((x) => x.tiles.includes(id))
      if (w) return tapWord(p.id, w)
      if (p.id !== ME && s.home[p.id].includes(id)) return explain(`That is one of ${p.name}'s starting letters`)
    }
    if (s.closed.includes(id)) {
      if (match.scout(ME, id)) {
        setError('')
        return redraw()
      }
      return explain(!myTurn ? 'You can uncover hexes on your turn' : !s.scouts ? 'You have uncovered your two hexes for this turn' : 'You can only uncover hexes that touch your land')
    }
    if (!view.open.includes(id)) return explain('You can only use letters that touch your land')
    if (draft.steal && s.open.includes(id)) return explain('Open letters cannot be used in a steal')
    if (!s.tiles[id].letter && !placed.has(id)) return setAsking(id)
    change(tapOpen(draft, id))
  }
  const pickBlank = (letter: string) => {
    if (asking !== null) change({ ...tapLoose(draft, asking), blank: letter })
    setAsking(null)
  }
  const submit = () => {
    const v = match.submit(ME, move)
    if (v.ok) change(EMPTY)
    else setError(v.reason)
    redraw()
  }
  const pass = () => {
    match.pass(ME)
    change(EMPTY)
    redraw()
  }

  const lastEvent = s.log.at(-1)
  const fresh = new Set(d.mode === 'show' && lastEvent?.made ? s.players[lastEvent.player].words.slice(-lastEvent.made.length).map((w) => w.id) : [])
  const picked = (player: number, w: Word) => (player === ME ? draft.own.includes(w.id) : draft.steal?.word === w.id)

  const looks: HexLook[] = s.tiles.map((t, id) => {
    const back = isVowel(t.letter) ? 'sea, a vowel' : 'land, a consonant'
    return { owner: null, kind: 'hidden', letter: '', label: `Hidden: ${back}`, scout: scoutable.has(id) }
  })
  for (const id of s.open) {
    const letter = s.tiles[id].letter
    looks[id] = {
      owner: null, kind: border.has(id) ? 'open' : 'far', letter: letter || (placed.has(id) ? draft.blank : ''), used: placed.has(id),
      label: `${letter || 'blank'}, ${border.has(id) ? 'open' : 'open but out of reach'}`,
    }
  }
  for (const p of s.players) {
    for (const id of s.home[p.id]) {
      const letter = p.id === ME ? s.tiles[id].letter : '?'
      looks[id] = {
        owner: p.id, kind: 'home', letter, used: placed.has(id),
        label: p.id === ME ? `${letter}, your starting letter` : `${p.name}'s starting letter`,
      }
    }
    for (const w of p.words)
      w.tiles.forEach((id, i) => {
        looks[id] = {
          owner: p.id, kind: 'word', letter: w.text[i], safe: w.safe, used: placed.has(id), lit: picked(p.id, w) || spot === w.id || fresh.has(w.id),
          label: `${w.text[i]}, in ${p.id === ME ? 'your' : `${p.name}'s`} word ${w.text}`,
        }
      })
  }
  s.corners.forEach((id) => (looks[id].capital = true))

  const actor = d.mode === 'turn' ? s.turn : null
  const status = d.mode !== 'turn' ? describe(s, lastEvent)
    : !myTurn ? `${s.players[s.turn].name} is ${s.scouts ? 'exploring' : 'thinking'}`
    : s.scouts && scoutable.size ? `Your turn: uncover ${Math.min(s.scouts, scoutable.size)} more, or play`
    : 'Your turn: make a word, steal or pass'
  const round = Math.min(Math.floor(s.turnsTaken / s.players.length) + 1, s.maxTurns / s.players.length)
  const side = (id: number) => {
    const p = s.players[id]
    return (
      <section key={id} className={`side slim${id === ME ? ' mine' : ''}`} data-p={id} data-active={actor === id || undefined} aria-label={id === ME ? 'Your words' : `${p.name}'s words`}>
        <h2><span>{id === ME ? 'You' : p.name}</span> <b>{playerScore(s, id)}</b></h2>
        <div className="words">
          {p.words.map((w) => (
            <button key={w.id} className="chip" aria-pressed={picked(id, w)} data-fresh={fresh.has(w.id) || undefined} data-safe={w.safe || undefined}
              data-spot={spot === w.id || undefined}
              aria-label={`${w.text}, ${wordScore(s, w)} points${isCapital(s, id, w) ? ', capital' : ''}${w.safe ? ', protected' : ''}`}
              onClick={() => tapWord(id, w)}>
              {isCapital(s, id, w) && <span className="cap" aria-hidden="true">★</span>}
              {w.tiles.map((t, i) => <span key={t} className="tile" data-blank={!s.tiles[t].letter || undefined}>{w.text[i].toUpperCase()}</span>)}
            </button>
          ))}
          {!p.words.length && <i>No words yet</i>}
        </div>
      </section>
    )
  }

  const verb = isEmpty(draft) ? 'Play' : { steal: 'Steal', claim: 'Play', discard: draft.loose.length ? `Let go of ${draft.loose.length}` : 'Play' }[move.kind]
  const hint = error || (verdict && !verdict.ok && draft.rows.some((r) => r.length) ? verdict.reason : '')

  return (
    <div className="game" data-world="flat">
      <header>
        <b>Round {round} of {s.maxTurns / s.players.length}</b>
        <span>{s.closed.length ? `${s.closed.length} hexes hidden` : 'All uncovered'}</span>
        <button className="plain small" onClick={() => setPaused(true)}>Pause</button>
      </header>

      <div className="table" ref={table}>
        {s.players.slice(1).map((p) => side(p.id))}
        <section className="earth" aria-label="Flat Earth">
          <p className="status" role="status" data-hint={hint ? true : undefined}>{hint || status}</p>
          <div className="timer" data-hot={(myTurn && d.left < 6) || undefined}>
            <span style={{ transform: `scaleX(${myTurn ? Math.max(0, d.left / MAP_TURN_SECONDS) : 0})` }} />
          </div>
          <MapView s={s} looks={looks} onTap={tapHex} />
        </section>
      </div>

      <footer>
        {side(ME)}
        <Tray s={view} dict={dict} draft={draft} judging={myTurn} onChange={change} onActive={(active) => setDraft({ ...draft, active })} onBlank={setAsking} />
        <div className="actions">
          <button className="plain" disabled={isEmpty(draft)} onClick={() => change(EMPTY)}>Clear</button>
          <button className="plain" disabled={!draft.rows.some((r) => r.length)} onClick={() => change(addRow(draft))}>+ Word</button>
          <button className="plain" disabled={!myTurn} onClick={pass}>Pass</button>
          <button className="go" disabled={!myTurn || isEmpty(draft)} onClick={submit}>{verb}</button>
        </div>
      </footer>

      {asking !== null && <PickLetter onPick={pickBlank} onClose={() => setAsking(null)} />}
      {paused && !help && d.mode !== 'over' && (
        <PauseSheet table={{ kind: 'solo', leave: () => { saveMap(d); leave() }, end: () => { saveMap(null); end() } }}
          hostPaused={false} onResume={() => setPaused(false)} onHelp={() => setHelp(true)} />
      )}
      {help && <MapHowTo onClose={() => setHelp(false)} />}
      {d.mode === 'over' && (
        <Sheet title={s.winners.includes(ME) ? (s.winners.length > 1 ? 'You share the win' : 'You win!') : `${(s.winners.map((w) => s.players[w].name))} ${s.winners.length > 1 ? 'win' : 'wins'}`}
          actions={<><button className="go" onClick={again}>Play again</button><button className="plain" onClick={end}>Home</button></>}>
          <Standings s={s} me={ME} best />
        </Sheet>
      )}
    </div>
  )
}
