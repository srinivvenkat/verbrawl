import { useEffect, useReducer, useRef, useState } from 'react'
import type { Dictionary } from '../engine/dictionary'
import { playerScore, wordScore, type GameEvent, type GameState, type Word } from '../engine/game'
import { borderOf, checkMapMove, isCapital, isVowel, scoutable as scoutableFor, type MapMove, type MapState } from '../engine/map'
import type { MapMatch } from '../engine/mapmatch'
import { addRow, EMPTY, isEmpty, refresh, tapLoose, tapOpen, tapOwn, tapRival, toMove, type Draft } from './draft'
import { MapHowTo } from './HowTo'
import { Key, LOCK, MapView, type HexLook } from './MapView'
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
    case 'phase2': return `${who} ${you ? 'have' : 'has'} the fewest words, so ${you ? 'you go' : 'goes'} first`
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
  const zen = !!d.rules.zen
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
    const down = () => {
      if (table.current) table.current.scrollTop = 9999
    }
    down()
    const turned = matchMedia('(orientation: landscape)')
    turned.addEventListener('change', down)
    return () => turned.removeEventListener('change', down)
  }, [])

  useEffect(() => {
    let last = performance.now()
    let sinceSave = 0
    const save = () => saveMap(d.mode === 'over' ? null : d, zen)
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
      // Without clocks there is nothing to stop.
      if (!zen) setPaused(true)
    }
    document.addEventListener('visibilitychange', hide)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', hide)
    }
  }, [match, d, stopped, zen])

  useEffect(() => {
    if (d.mode !== 'over' || counted.current) return
    counted.current = true
    saveMap(null, zen)
    recordGame(s, ME, 'flat', zen)
  }, [d.mode, s, zen])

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
  const scoutable = new Set(myTurn ? scoutableFor(s, ME) : [])

  const touches = (w: Word) => w.tiles.some((id) => border.has(id) || id === s.corners[ME])
  const locked = (player: number, w: Word) => s.phase !== 1 && (!!w.safe || isCapital(s, player, w))
  const canSteal = (player: number, w: Word) => s.phase === 2 && player !== ME && !locked(player, w) && touches(w)
  /** First uncover, then play: only one kind of hex asks for attention at a time. */
  const exploring = scoutable.size > 0 && isEmpty(draft)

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
    if (s.phase === 1) return explain(`${shown} is taken. Stealing starts in Phase 2, once every hex is uncovered`, w.id)
    if (isCapital(s, player, w)) return explain(`${shown} is ${s.players[player].name}'s capital, so it cannot be stolen`, w.id)
    if (w.safe) return explain(`${shown} is protected until its owner has had a turn`, w.id)
    if (!touches(w)) return explain(`${shown} does not touch your land yet`, w.id)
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
      return explain(!myTurn ? 'You can uncover hexes on your turn' : !s.scouts ? 'You have uncovered your hexes for this turn' : 'You can only uncover hexes that touch your land')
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

  const looks: HexLook[] = s.tiles.map((t, id) => ({
    owner: null, kind: 'hidden', letter: '', ready: border.has(id), ring: exploring && scoutable.has(id),
    label: `Hidden ${isVowel(t.letter) ? 'vowel' : 'consonant'}${scoutable.has(id) ? ', tap to uncover' : ''}`,
  }))
  for (const id of s.open) {
    const letter = s.tiles[id].letter
    // Open letters cannot be part of a steal.
    const ready = border.has(id) && !draft.steal
    looks[id] = {
      owner: null, kind: 'open', letter: letter || (placed.has(id) ? draft.blank : ''), ready, used: placed.has(id), hollow: placed.has(id),
      label: `${letter || 'blank'}, ${placed.has(id) ? 'in the word you are spelling' : ready ? 'free to use' : border.has(id) ? 'cannot be used in a steal' : 'out of reach'}`,
    }
  }
  for (const p of s.players) {
    const you = p.id === ME
    for (const id of s.home[p.id])
      looks[id] = {
        owner: p.id, kind: 'home', letter: you ? s.tiles[id].letter : '', ready: you, used: placed.has(id), hollow: placed.has(id),
        label: you ? `${s.tiles[id].letter}, your starting letter, ${placed.has(id) ? 'in the word you are spelling' : 'free to use'}` : `${p.name}'s starting letter`,
      }
    for (const w of p.words) {
      const steal = canSteal(p.id, w)
      w.tiles.forEach((id, i) => {
        looks[id] = {
          owner: p.id, kind: 'word', letter: w.text[i], used: placed.has(id),
          // Tapping a word loosens its letters, so they are free again until they are placed.
          hollow: !picked(p.id, w) || placed.has(id),
          ready: you || steal || fresh.has(w.id) || spot === w.id,
          ring: picked(p.id, w) || spot === w.id || fresh.has(w.id) || (steal && myTurn && !exploring && isEmpty(draft)),
          label: `${w.text[i]}, in ${you ? 'your' : `${p.name}'s`} word ${w.text}${you ? '' : steal ? ', you can steal it' : ', out of reach'}`,
        }
      })
    }
  }

  const actor = d.mode === 'turn' ? s.turn : null
  const toUncover = Math.min(s.scouts, s.closed.length)
  const status = d.mode !== 'turn' ? describe(s, lastEvent)
    : !myTurn ? `${s.players[s.turn].name} is ${s.scouts ? 'exploring' : 'thinking'}`
    : exploring ? `Your turn: tap ${toUncover === 1 ? 'an outlined hex' : `${toUncover} outlined hexes`} to uncover`
    : s.players.some((p) => p.words.some((w) => canSteal(p.id, w))) ? 'Your turn: steal or make a word'
    : 'Use the bright solid letters, or pass'
  const rounds = s.maxTurns / s.players.length
  const round = Math.min(Math.floor(s.turnsTaken / s.players.length) + 1, rounds)
  const side = (id: number) => {
    const p = s.players[id]
    return (
      <section key={id} className={`side slim${id === ME ? ' mine' : ''}`} data-p={id} data-active={actor === id || undefined} aria-label={id === ME ? 'Your words' : `${p.name}'s words`}>
        <h2><span>{id === ME ? 'You' : p.name}</span> <b>{playerScore(s, id)}</b></h2>
        <div className="words">
          {[...p.words].sort((a, b) => Number(canSteal(id, b)) - Number(canSteal(id, a))).map((w) => (
            <button key={w.id} className="chip" aria-pressed={picked(id, w)} data-fresh={fresh.has(w.id) || undefined}
              data-spot={spot === w.id || undefined} data-steal={canSteal(id, w) || undefined}
              aria-label={`${w.text}, ${wordScore(s, w)} points${isCapital(s, id, w) ? ', capital' : ''}${w.safe ? ', protected' : ''}${canSteal(id, w) ? ', you can steal it' : ''}`}
              onClick={() => tapWord(id, w)}>
              {locked(id, w) && <svg className="lock" viewBox="-5 -5 10 10" aria-hidden="true"><path d={LOCK} /></svg>}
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
        <b>{s.phase === 1 ? 'Phase 1: explore' : `Phase 2: round ${round} of ${rounds}`}</b>
        <span>{s.phase === 1 ? `${s.closed.length} hexes hidden` : ''}</span>
        <button className="plain small" onClick={() => setPaused(true)}>Pause</button>
      </header>

      <div className="table" ref={table}>
        <div className="rivals">{s.players.slice(1).map((p) => side(p.id))}</div>
        <section className="earth" aria-label="Flat Earth">
          <p className="status" role="status" data-hint={hint ? true : undefined}>{hint || status}</p>
          {!zen && (
            <div className="timer" data-hot={(myTurn && d.left < 6) || undefined}>
              <span style={{ transform: `scaleX(${myTurn ? Math.max(0, d.left / (s.phase === 1 ? d.rules.explore : d.rules.turn)) : 0})` }} />
            </div>
          )}
          <MapView s={s} looks={looks} onTap={tapHex} />
          <Key phase={s.phase} spare={s.home[ME].length > 0} />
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
      {d.mode === 'break' && !stopped && (
        <Sheet title="Phase 2: steal" actions={<button className="go" onClick={() => { match.continueToPhase2(); redraw() }}>Start Phase 2</button>}>
          <p>Every hex is uncovered. Now you can steal a rival's word if it touches your land, by mixing it with your own letters. You can also keep making words, or let go of letters.</p>
          <p>Words you can steal are outlined. Words with a padlock can't be stolen.</p>
          <Standings s={s} me={ME} />
        </Sheet>
      )}
      {paused && !help && d.mode !== 'over' && (
        <PauseSheet table={{ kind: 'solo', leave: () => { saveMap(d, zen); leave() }, end: () => { saveMap(null, zen); end() } }}
          hostPaused={false} onResume={() => setPaused(false)} onHelp={() => setHelp(true)} />
      )}
      {help && <MapHowTo rules={d.rules} onClose={() => setHelp(false)} />}
      {d.mode === 'over' && (
        <Sheet title={s.winners.includes(ME) ? (s.winners.length > 1 ? 'You share the win' : 'You win!') : `${(s.winners.map((w) => s.players[w].name))} ${s.winners.length > 1 ? 'win' : 'wins'}`}
          actions={<><button className="go" onClick={again}>Play again</button><button className="plain" onClick={end}>Home</button></>}>
          <Standings s={s} me={ME} best />
        </Sheet>
      )}
    </div>
  )
}
