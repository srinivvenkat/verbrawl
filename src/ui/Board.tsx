import { useEffect, useMemo, useReducer, useRef, useState } from 'react'
import { LAST_CALL_SECONDS, SPACE } from '../engine/config'
import type { Dictionary } from '../engine/dictionary'
import { playerScore, wordScore, type GameEvent, type GameState, type Word } from '../engine/game'
import { canClaim, isBuilding, isLastCall, isTurn } from '../engine/match'
import { addRow, checkDraft, EMPTY, isEmpty, refresh, tapLoose, tapOpen, tapOwn, tapRival, toMove, type Draft } from './draft'
import { HowTo } from './HowTo'
import { Sheet } from './Sheet'
import { recordGame } from './storage'
import type { Table } from './table'
import { list, PauseSheet, PickLetter, Standings, TileFace, Tray } from './shared'

function describe(s: GameState, me: number, e: GameEvent | undefined): string {
  if (!e) return 'Tap letters to plan a word, then claim it.'
  const you = e.player === me
  const who = you ? 'You' : s.players[e.player].name
  switch (e.kind) {
    case 'claim': return `${who} made ${list(e.made!)}`
    case 'steal': return `${who} stole ${e.stolen!.toUpperCase()} from ${e.from === me ? 'you' : s.players[e.from!].name} to make ${list(e.made!)}`
    case 'discard': return `${who} discarded ${e.dropped} ${e.dropped === 1 ? 'tile' : 'tiles'}`
    case 'fail': return `${who} ran out of time and ${you ? 'sit' : 'sits'} out two flips`
    case 'pass': return `${who} passed`
    case 'phase2': return `${who} ${you ? 'have' : 'has'} the fewest words, so ${you ? 'you go' : 'goes'} first`
    case 'resign': return `${who} left the game`
    default: return 'The game is over'
  }
}

export function Board({ table, dict }: { table: Table; dict: Dictionary }) {
  const { me } = table
  const d = table.shown()
  const s = d.state
  const solo = table.kind === 'solo'
  const rules = d.rules ?? SPACE
  const zen = !!rules.zen
  const [, redraw] = useReducer((n: number) => n + 1, 0)
  const [raw, setDraft] = useState<Draft>(EMPTY)
  const [paused, setPaused] = useState(false)
  const [help, setHelp] = useState(false)
  const [asking, setAsking] = useState<number | null>(null)
  const [error, setError] = useState('')
  const counted = useRef(false)
  const stopped = solo && (paused || help)

  useEffect(() => {
    let last = performance.now()
    const timer = setInterval(() => {
      const now = performance.now()
      const step = Math.min(0.5, (now - last) / 1000)
      last = now
      if (!stopped && !document.hidden) table.tick(step)
      redraw()
    }, 100)
    const hide = () => {
      if (document.hidden && solo && table.shown().mode !== 'over') {
        table.save()
        // Without clocks there is nothing to stop.
        if (!zen) setPaused(true)
      }
    }
    document.addEventListener('visibilitychange', hide)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', hide)
    }
  }, [table, stopped, solo, zen])

  useEffect(() => {
    table.onNo = setError
  }, [table])

  useEffect(() => {
    if (d.mode !== 'over' || counted.current) return
    counted.current = true
    table.save()
    recordGame(s, me, 'space', zen)
  }, [d.mode, s, zen])

  useEffect(() => setError(''), [d.mode])

  // Other players may have taken tiles since the last tap.
  const draft = refresh(s, me, raw)
  const change = (next: Draft) => {
    setError('')
    setDraft(next)
  }
  const placed = useMemo(() => new Set(draft.rows.flat()), [draft])
  const building = isBuilding(d, me)
  const myTurn = isTurn(d, me)
  const judging = building || myTurn
  const verdict = judging && !isEmpty(draft) ? checkDraft(s, me, dict, draft) : null
  const move = toMove(s, draft)

  const tapTile = (id: number) => {
    if (draft.steal) return setError('Open tiles cannot be used in a steal')
    if (!s.tiles[id].letter && !placed.has(id)) return setAsking(id)
    change(tapOpen(draft, id))
  }
  const pickBlank = (letter: string) => {
    if (asking !== null) change({ ...tapLoose(draft, asking), blank: letter })
    setAsking(null)
  }

  // A word that was fully planned before claiming goes straight in.
  useEffect(() => {
    if (building && !isEmpty(draft) && table.submit(move).ok) change(EMPTY)
    // Only at the moment the claim is won.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [building])

  const claim = () => {
    table.claim()
    redraw()
  }
  const submit = () => {
    const v = table.submit(move)
    if (v.ok) change(EMPTY)
    else setError(v.reason)
    redraw()
  }
  const act = (f: () => void) => () => {
    f()
    change(EMPTY)
    redraw()
  }

  const limit = d.mode === 'build' ? rules.build : d.mode === 'turn' ? rules.turn : isLastCall(s) ? LAST_CALL_SECONDS : rules.flip
  const left = d.mode === 'build' || d.mode === 'turn' ? d.left : d.mode === 'flip' ? d.flipLeft : 0
  const actor = d.mode === 'build' ? d.builder! : d.mode === 'turn' ? s.turn : null
  const mine = s.players[me]
  const lastEvent = s.log.at(-1)
  const fresh = new Set(lastEvent?.made && d.mode === 'show' ? s.players[lastEvent.player].words.slice(-lastEvent.made.length).map((w) => w.id) : [])

  // Nobody has to keep watching a zen game, so your turn starts with what the others did since your last one.
  const news = zen && myTurn
    ? s.log.slice(s.log.map((e) => e.player).lastIndexOf(me) + 1).filter((e) => e.made?.length).map((e) => `${describe(s, me, e)}. `).join('')
    : ''
  /** Someone else's turn, and their phone has dropped out. Only the host can pass for them. */
  const missing = zen && d.mode === 'turn' && !myTurn && d.away[s.turn] ? s.players[s.turn] : null

  const status =
    d.mode === 'build' ? (building ? 'Your claim! Finish your word' : `${s.players[actor!].name} claimed and is building`)
    : d.mode === 'turn' ? (myTurn ? `${news}Your turn: ${s.phase === 2 ? 'steal, claim, discard or pass' : s.closed.length ? 'claim or pass' : 'claim or pass. Phase 2 starts once everyone passes'}`
      : missing ? `Waiting for ${missing.name}, whose phone has dropped out` : `${s.players[actor!].name} is thinking`)
    : d.mode === 'flip' && isLastCall(s) ? 'Last call for the open tiles'
    : describe(s, me, lastEvent)

  const round = Math.min(Math.floor(s.turnsTaken / s.players.length) + 1, s.maxTurns / s.players.length)
  const chip = (w: Word, player: number) => {
    const picked = player === me ? draft.own.includes(w.id) : draft.steal?.word === w.id
    const canTap = player === me || (s.phase === 2 && !w.safe)
    return (
      <button key={w.id} className="chip" aria-pressed={picked} disabled={!canTap}
        data-fresh={fresh.has(w.id) || undefined} data-safe={w.safe || undefined}
        aria-label={`${w.text}, ${wordScore(s, w)} points${w.safe ? ', protected' : ''}`}
        onClick={() => change(player === me ? tapOwn(s, draft, w) : tapRival(s, draft, player, w))}>
        {w.tiles.map((id, i) => <span key={id} className="tile" data-blank={!s.tiles[id].letter || undefined}>{w.text[i].toUpperCase()}</span>)}
      </button>
    )
  }

  const rivals = [...s.players.slice(me + 1), ...s.players.slice(0, me)]
  const verb = isEmpty(draft) ? 'Play' : { steal: 'Steal', claim: 'Claim', discard: draft.loose.length ? `Discard ${draft.loose.length}` : 'Discard' }[move.kind]
  const hint = error || (verdict && !verdict.ok && draft.rows.some((r) => r.length) ? verdict.reason : '') ||
    (mine.sitOut && d.mode === 'flip' ? `You can claim again after ${mine.sitOut} more ${mine.sitOut === 1 ? 'flip' : 'flips'}` : '')

  return (
    <div className="game" data-world="space">
      <header>
        <b>{s.phase === 1 ? 'Phase 1: claim' : `Phase 2: round ${round} of ${s.maxTurns / s.players.length}`}</b>
        <span>{s.phase === 1 ? (s.closed.length ? `${s.closed.length} tiles left` : 'No tiles left') : ''}</span>
        <button className="plain small" onClick={() => (table.kind === 'host' ? table.setPaused(true) : setPaused(true))}>{table.kind === 'guest' ? 'Menu' : 'Pause'}</button>
      </header>

      <div className="table">
        <section className="rivals" aria-label="Opponents" data-many={rivals.length > 3 || undefined}>
          {rivals.map((r, i) => (
            <div key={r.id} className="side" data-p={i + 1} data-active={actor === r.id || undefined}>
              <h2>{r.name} <b>{playerScore(s, r.id)}</b>{(r.resigned || d.away[r.id]) && <small>{r.resigned ? 'left' : 'away'}</small>}</h2>
              <div className="words">{r.words.length ? r.words.map((w) => chip(w, r.id)) : <i>No words yet</i>}</div>
            </div>
          ))}
        </section>

        <section className="zone" aria-label="Open tiles">
          <p className="status" role="status">{status}</p>
          {!zen && (
            <div className="timer" data-hot={(judging && left < 4) || undefined}>
              <span style={{ transform: `scaleX(${Math.max(0, Math.min(1, left / limit))})` }} />
            </div>
          )}
          <div className="open">
            {s.open.map((id) => (
              <button key={id} className="tile" data-used={placed.has(id) || undefined} data-blank={!s.tiles[id].letter || undefined}
                aria-label={s.tiles[id].letter || 'blank tile'} aria-pressed={placed.has(id)} onClick={() => tapTile(id)}>
                <TileFace s={s} id={id} blank={placed.has(id) ? draft.blank : ''} />
              </button>
            ))}
            {!s.open.length && <i>No open tiles</i>}
          </div>
        </section>

        <section className="side mine" data-active={actor === me || undefined} aria-label="Your words">
          <h2>You <b>{playerScore(s, me)}</b></h2>
          <div className="words">{mine.words.length ? mine.words.map((w) => chip(w, me)) : <i>Your words will land here</i>}</div>
        </section>
      </div>

      <footer>
        <Tray s={s} dict={dict} draft={draft} judging={judging} onChange={change} onActive={(active) => setDraft({ ...draft, active })} onBlank={setAsking} />
        <p className="hint" role="alert">{hint}</p>
        <div className="actions">
          <button className="plain" disabled={isEmpty(draft)} onClick={() => change(EMPTY)}>Clear</button>
          <button className="plain" disabled={!draft.rows.some((r) => r.length)} onClick={() => change(addRow(draft))}>+ Word</button>
          {building ? <button className="plain" onClick={act(() => table.giveUp())}>Give up</button>
            : missing && table.passFor ? <button className="plain" onClick={() => { table.passFor!(s.turn); redraw() }}>Pass for {missing.name}</button>
            : (s.phase === 2 || zen) && <button className="plain" disabled={!myTurn} onClick={act(() => table.pass())}>Pass</button>}
          {s.phase === 1 && !building && !zen
            ? <button className="go" disabled={!canClaim(d, me)} onClick={claim}>Claim</button>
            : <button className="go" disabled={!judging || isEmpty(draft)} onClick={submit}>{building ? 'Done' : verb}</button>}
        </div>
      </footer>

      {asking !== null && <PickLetter onPick={pickBlank} onClose={() => setAsking(null)} />}
      {d.mode === 'break' && !stopped && (
        <Sheet title="Phase 2: steal" actions={table.kind !== 'guest' && <button className="go" onClick={() => { table.startPhase2(); redraw() }}>Start Phase 2</button>}>
          <p>Now take turns. Steal a rival's word by combining it with your own tiles, claim open tiles, discard, or pass.</p>
          {!solo && !zen && <p className="note">Starting in {Math.ceil(d.left)} seconds</p>}
          {zen && table.kind === 'guest' && <p className="note">Waiting for the host to start it</p>}
          <Standings s={s} me={me} />
        </Sheet>
      )}
      {(paused || d.paused) && !help && d.mode !== 'over' && (
        <PauseSheet table={table} hostPaused={d.paused} onResume={() => { setPaused(false); table.setPaused(false); redraw() }} onHelp={() => setHelp(true)} />
      )}
      {help && <HowTo rules={rules} onClose={() => setHelp(false)} />}
      {d.mode === 'over' && (
        <Sheet title={s.winners.includes(me) ? (s.winners.length > 1 ? 'You share the win' : 'You win!') : `${s.winners.map((w) => s.players[w].name).join(' and ')} ${s.winners.length > 1 ? 'win' : 'wins'}`}
          actions={
            <>
              {table.kind === 'guest' ? <p className="note">Waiting for the host to start another game</p>
                : <button className="go" onClick={table.again}>{solo ? 'Play again' : 'Back to the lobby'}</button>}
              <button className="plain" onClick={table.end}>{solo ? 'Home' : table.kind === 'host' ? 'Close this room' : 'Leave'}</button>
            </>
          }>
          <Standings s={s} me={me} best />
        </Sheet>
      )}
    </div>
  )
}
