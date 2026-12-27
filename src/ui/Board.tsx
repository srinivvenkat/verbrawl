import { useEffect, useMemo, useReducer, useRef, useState } from 'react'
import { BUILD_SECONDS, FLIP_SECONDS, LAST_CALL_SECONDS, TURN_SECONDS } from '../engine/config'
import type { Dictionary } from '../engine/dictionary'
import { playerScore, tileValue, wordScore, type GameEvent, type GameState, type Word } from '../engine/game'
import { canClaim, isBuilding, isLastCall, isTurn } from '../engine/match'
import { addRow, checkDraft, EMPTY, isEmpty, letterOf, refresh, tapLoose, tapOpen, tapOwn, tapPlaced, tapRival, toMove, type Draft } from './draft'
import { HowTo } from './HowTo'
import { Sheet } from './Sheet'
import { loadStats, saveStats } from './storage'
import type { Table } from './table'

const list = (words: string[]) => {
  const up = words.map((w) => w.toUpperCase())
  return up.length < 2 ? up.join('') : `${up.slice(0, -1).join(', ')} and ${up.at(-1)}`
}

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

function TileFace({ s, id, blank }: { s: GameState; id: number; blank?: string }) {
  const t = s.tiles[id]
  return (
    <>
      {(t.letter || blank || '').toUpperCase()}
      <small>{t.letter ? tileValue(t) : ''}</small>
    </>
  )
}

export function Board({ table, dict }: { table: Table; dict: Dictionary }) {
  const { me } = table
  const d = table.shown()
  const s = d.state
  const solo = table.kind === 'solo'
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
        setPaused(true)
      }
    }
    document.addEventListener('visibilitychange', hide)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', hide)
    }
  }, [table, stopped, solo])

  useEffect(() => {
    table.onNo = setError
  }, [table])

  useEffect(() => {
    if (d.mode !== 'over' || counted.current) return
    counted.current = true
    table.save()
    const st = loadStats()
    const top = [...s.players[me].words].sort((a, b) => wordScore(s, b) - wordScore(s, a))[0]
    const score = playerScore(s, me)
    if (top && wordScore(s, top) > st.bestWordScore) Object.assign(st, { bestWord: top.text, bestWordScore: wordScore(s, top) })
    saveStats({ ...st, played: st.played + 1, won: st.won + (s.winners.includes(me) ? 1 : 0), best: Math.max(st.best, score) })
  }, [d.mode, s])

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
  const tapLooseTile = (id: number) => (s.tiles[id].letter ? change(tapLoose(draft, id)) : setAsking(id))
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

  const limit = d.mode === 'build' ? BUILD_SECONDS : d.mode === 'turn' ? TURN_SECONDS : isLastCall(s) ? LAST_CALL_SECONDS : FLIP_SECONDS
  const left = d.mode === 'build' || d.mode === 'turn' ? d.left : d.mode === 'flip' ? d.flipLeft : 0
  const actor = d.mode === 'build' ? d.builder! : d.mode === 'turn' ? s.turn : null
  const mine = s.players[me]
  const lastEvent = s.log.at(-1)
  const fresh = new Set(lastEvent?.made && d.mode === 'show' ? s.players[lastEvent.player].words.slice(-lastEvent.made.length).map((w) => w.id) : [])

  const status =
    d.mode === 'build' ? (building ? 'Your claim! Finish your word' : `${s.players[actor!].name} claimed and is building`)
    : d.mode === 'turn' ? (myTurn ? 'Your turn: steal, claim, discard or pass' : `${s.players[actor!].name} is thinking`)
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
    <div className="game">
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
          <div className="timer" data-hot={(judging && left < 4) || undefined}>
            <span style={{ transform: `scaleX(${Math.max(0, Math.min(1, left / limit))})` }} />
          </div>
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
        <div className="tray">
          {draft.loose.length > 0 && (
            <div className="loose" aria-label="Letters to place">
              {draft.loose.map((id) => (
                <button key={id} className="tile" data-blank={!s.tiles[id].letter || undefined} aria-label={`Place ${letterOf(s, id, '') || 'blank'}`} onClick={() => tapLooseTile(id)}>
                  <TileFace s={s} id={id} />
                </button>
              ))}
            </div>
          )}
          {draft.rows.map((row, i) => {
            const text = row.map((id) => letterOf(s, id, draft.blank)).join('')
            const good = judging && row.length > 0 ? dict.check(text).ok : null
            return (
              <div key={i} className="row" data-active={(i === draft.active && draft.rows.length > 1) || undefined} data-good={good ?? undefined}
                onClick={() => setDraft({ ...draft, active: i })}>
                {row.map((id) => (
                  <button key={id} className="tile" data-blank={!s.tiles[id].letter || undefined} aria-label={`Take back ${letterOf(s, id, draft.blank)}`}
                    onClick={(e) => { e.stopPropagation(); change({ ...tapPlaced(s, draft, id), active: i }) }}>
                    <TileFace s={s} id={id} blank={draft.blank} />
                  </button>
                ))}
                {!row.length && <i>{draft.rows.length > 1 ? 'Next word' : 'Tap letters to spell a word'}</i>}
                {good !== null && <em>{good ? '✓' : '✗'}</em>}
              </div>
            )
          })}
        </div>
        <p className="hint" role="alert">{hint}</p>
        <div className="actions">
          <button className="plain" disabled={isEmpty(draft)} onClick={() => change(EMPTY)}>Clear</button>
          <button className="plain" disabled={!draft.rows.some((r) => r.length)} onClick={() => change(addRow(draft))}>+ Word</button>
          {building ? <button className="plain" onClick={act(() => table.giveUp())}>Give up</button>
            : s.phase === 2 && <button className="plain" disabled={!myTurn} onClick={act(() => table.pass())}>Pass</button>}
          {s.phase === 1 && !building
            ? <button className="go" disabled={!canClaim(d, me)} onClick={claim}>Claim</button>
            : <button className="go" disabled={!judging || isEmpty(draft)} onClick={submit}>{building ? 'Done' : verb}</button>}
        </div>
      </footer>

      {asking !== null && (
        <Sheet title="Blank tile: pick a letter" onClose={() => setAsking(null)}>
          <div className="letters">
            {[...'abcdefghijklmnopqrstuvwxyz'].map((l) => <button key={l} className="tile" onClick={() => pickBlank(l)}>{l.toUpperCase()}</button>)}
          </div>
        </Sheet>
      )}
      {d.mode === 'break' && !stopped && (
        <Sheet title="Phase 2: steal" actions={table.kind !== 'guest' && <button className="go" onClick={() => { table.startPhase2(); redraw() }}>Start Phase 2</button>}>
          <p>Now take turns. Steal a rival's word by combining it with your own tiles, claim open tiles, discard, or pass.</p>
          {!solo && <p className="note">Starting in {Math.ceil(d.left)} seconds</p>}
          <Standings s={s} me={me} />
        </Sheet>
      )}
      {(paused || d.paused) && !help && d.mode !== 'over' && (
        <PauseSheet table={table} hostPaused={d.paused} onResume={() => { setPaused(false); table.setPaused(false); redraw() }} onHelp={() => setHelp(true)} />
      )}
      {help && <HowTo onClose={() => setHelp(false)} />}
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

function PauseSheet(p: { table: Table; hostPaused: boolean; onResume: () => void; onHelp: () => void }) {
  const [quitting, setQuitting] = useState(false)
  const { kind, end, leave } = p.table
  if (quitting)
    return (
      <Sheet title={kind === 'guest' ? 'Leave this game?' : 'End this game?'} actions={
        <>
          <button className="go" onClick={end}>{kind === 'guest' ? 'Leave' : 'End game'}</button>
          <button className="plain" onClick={() => setQuitting(false)}>Keep playing</button>
        </>
      }>
        <p>{kind === 'guest' ? 'You cannot come back to it. The others can keep playing.'
          : kind === 'host' ? 'It ends for everyone, because your phone is running it.' : 'It will not be saved or counted.'}</p>
      </Sheet>
    )
  const waiting = kind === 'guest' && p.hostPaused
  return (
    <Sheet title={kind === 'guest' && !waiting ? 'Menu' : 'Paused'} actions={
      <>
        {!waiting && <button className="go" onClick={p.onResume}>{kind === 'guest' ? 'Back to the game' : 'Resume'}</button>}
        <button className="plain" onClick={p.onHelp}>How to play</button>
        {leave && <button className="plain" onClick={leave}>Save and leave</button>}
        <button className="plain" onClick={() => setQuitting(true)}>{kind === 'guest' ? 'Leave game' : 'End game'}</button>
      </>
    }>
      <p>{waiting ? 'The host has paused the game, or their phone is on another screen.'
        : kind === 'guest' ? 'The game keeps going while this is open.' : kind === 'host' ? 'The game is paused for everyone.' : 'The board is hidden until you resume.'}</p>
    </Sheet>
  )
}

function Standings({ s, me, best }: { s: GameState; me: number; best?: boolean }) {
  const rows = s.players.map((p) => ({ p, score: playerScore(s, p.id), top: [...p.words].sort((a, b) => wordScore(s, b) - wordScore(s, a))[0] }))
    .sort((a, b) => b.score - a.score)
  const max = Math.max(1, rows[0].score)
  return (
    <ol className="standings">
      {rows.map(({ p, score, top }) => (
        <li key={p.id} data-p={(p.id - me + s.players.length) % s.players.length}>
          <b>{p.id === me ? 'You' : p.name}</b><b>{score}</b>
          <span className="bar"><span style={{ width: `${(score / max) * 100}%` }} /></span>
          <small>{best && top ? `Best word: ${top.text.toUpperCase()}, ${wordScore(s, top)}` : `${p.words.length} ${p.words.length === 1 ? 'word' : 'words'}`}</small>
        </li>
      ))}
    </ol>
  )
}
