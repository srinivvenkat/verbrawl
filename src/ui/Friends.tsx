import { useEffect, useReducer, useRef, useState, type ReactNode } from 'react'
import type { Level } from '../engine/ai'
import { APP_NAME, type SpaceRules } from '../engine/config'
import type { Dictionary } from '../engine/dictionary'
import { longestSpace } from '../engine/length'
import type { Lexicon } from '../engine/lexicon'
import { Guest } from '../net/guest'
import { dial, Host, isCode, newCode, readCode, showCode } from '../net/peer'
import { MAX_PLAYERS, NAME_LENGTH, type LobbyPlayer } from '../net/protocol'
import { Room } from '../net/room'
import { Board } from './Board'
import { Choice, LEVELS, Pace } from './Choice'
import { invite, webLink } from './invite'
import { loadName, loadRoom, saveName, saveRoom, seatToken } from './storage'
import { guestTable, hostTable, type Table } from './table'

type Words = { dict: Dictionary; lex: Lexicon }

/** Calls back ten times a second with the time that passed, and redraws. */
function useClock(step: (seconds: number) => void) {
  const [, redraw] = useReducer((n: number) => n + 1, 0)
  const latest = useRef(step)
  latest.current = step
  useEffect(() => {
    let last = performance.now()
    const timer = setInterval(() => {
      const now = performance.now()
      latest.current(Math.min(1.5, (now - last) / 1000))
      last = now
      redraw()
    }, 100)
    return () => clearInterval(timer)
  }, [])
  return redraw
}

/** Stops the phone from dimming and dropping the connection. */
function useAwake() {
  useEffect(() => {
    let lock: WakeLockSentinel | null = null
    let done = false
    const ask = async () => {
      if (document.hidden || done) return
      try {
        lock = await navigator.wakeLock.request('screen')
        if (done) void lock.release()
      } catch {
        /* Not supported, or low battery. The game still works. */
      }
    }
    void ask()
    document.addEventListener('visibilitychange', ask)
    return () => {
      done = true
      document.removeEventListener('visibilitychange', ask)
      void lock?.release()
    }
  }, [])
}

const Page = (p: { title: string; children: ReactNode }) => (
  <main className="home">
    <section className="setup"><h1 className="heading">{p.title}</h1>{p.children}</section>
  </main>
)

export function Friends(p: { words: Words | null; code: string; level: Level; rules: SpaceRules; onHome: () => void }) {
  const [name, setName] = useState(loadName)
  const [typed, setTyped] = useState('')
  const [role, setRole] = useState<{ code: string; host: boolean; resume: boolean } | null>(null)
  const old = useState(loadRoom)[0]
  const ready = p.words && name.trim()
  const go = (next: { code: string; host: boolean; resume: boolean }) => {
    saveName(name.trim())
    setRole(next)
  }
  if (role && p.words)
    return role.host
      ? <Hosting words={p.words} code={role.code} name={name} level={p.level} rules={p.rules} resume={role.resume} onHome={p.onHome} />
      : <Joining words={p.words} code={role.code} name={name} onHome={p.onHome} />

  const code = p.code || readCode(typed)
  const nameField = (
    <label className="field">Your name
      <input id="player-name" value={name} maxLength={NAME_LENGTH} autoComplete="nickname" onChange={(e) => setName(e.target.value)} />
    </label>
  )
  if (p.code)
    return (
      <Page title={`Join a game of ${APP_NAME}`}>
        {nameField}
        <button className="go" disabled={!ready} onClick={() => go({ code, host: false, resume: false })}>{p.words ? 'Join game' : 'Loading words…'}</button>
        <button className="plain" onClick={p.onHome}>Home</button>
      </Page>
    )
  return (
    <Page title="Play with friends">
      {nameField}
      {old && <button className="go" disabled={!ready} onClick={() => go({ code: old.code, host: true, resume: true })}>{old.match ? 'Reopen your game' : 'Reopen your room'}</button>}
      <button className={old ? 'plain' : 'go'} disabled={!ready} onClick={() => go({ code: newCode(), host: true, resume: false })}>Host a new game</button>
      <label className="field">Have a game code?
        <input id="room-code" className="code" value={typed} placeholder="ABC DEF" autoCapitalize="characters" autoComplete="off" spellCheck={false} autoCorrect="off" onChange={(e) => setTyped(e.target.value)} />
      </label>
      <button className="plain" disabled={!ready || !isCode(code)} onClick={() => go({ code, host: false, resume: false })}>Join game</button>
      <button className="plain" onClick={p.onHome}>Home</button>
    </Page>
  )
}

function Players({ players, you, onRemove }: { players: LobbyPlayer[]; you: number; onRemove?: (i: number) => void }) {
  return (
    <ul className="players">
      {players.map((q, i) => (
        <li key={i}>
          <b>{q.name}</b>
          <span>{[i === you && 'you', i === 0 && 'host', q.bot && 'computer', !q.here && 'away'].filter(Boolean).join(', ')}</span>
          {onRemove && i > 0 && <button className="plain small" aria-label={`Remove ${q.name}`} onClick={() => onRemove(i)}>Remove</button>}
        </li>
      ))}
    </ul>
  )
}

function Hosting(p: { words: Words; code: string; name: string; level: Level; rules: SpaceRules; resume: boolean; onHome: () => void }) {
  const [copied, setCopied] = useState(false)
  const live = useRef<{ room: Room; host: Host } | null>(null)
  const table = useRef<{ id: number; table: Table } | null>(null)
  if (!live.current) {
    const saved = p.resume ? loadRoom() : null
    const room = new Room(p.code, p.words.dict, p.words.lex, saved ?? { token: seatToken(), name: p.name, level: p.level, rules: p.rules })
    live.current = { room, host: new Host(p.code, (wire) => room.join(wire)) }
    saveRoom(room.save())
  }
  const { room, host } = live.current
  const sinceSave = useRef(0)
  const redraw = useClock((seconds) => {
    room.tick(seconds)
    if ((sinceSave.current += seconds) > 2) {
      sinceSave.current = 0
      saveRoom(room.save())
    }
  })
  useAwake()
  useEffect(() => {
    // This phone runs the game, so it has to stop for everyone when this page is not in front.
    const look = () => {
      if (!document.hidden) return host.check()
      if (room.match && room.match.d.mode !== 'over') room.setPaused(true)
      saveRoom(room.save())
    }
    document.addEventListener('visibilitychange', look)
    return () => document.removeEventListener('visibilitychange', look)
  }, [room, host])

  const close = () => {
    room.close()
    host.close()
    saveRoom(null)
    p.onHome()
  }
  if (room.match) {
    if (table.current?.id !== room.gameId)
      table.current = {
        id: room.gameId,
        table: hostTable(room, { end: close, again: () => { room.backToLobby(); table.current = null; redraw() } }),
      }
    return <Board key={room.gameId} table={table.current.table} dict={p.words.dict} />
  }

  const players = room.lobby()
  const share = async () => {
    try {
      if ((await invite(room.code)) === 'shared') return
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      /* The person closed the share sheet, or copying is blocked. The code is on screen. */
    }
  }
  const here = players.filter((q) => q.here).length
  const bots = players.filter((q) => q.bot).length
  const minutes = Math.round(longestSpace(room.rules, Math.max(here, 2) - bots, bots) / 60)
  return (
    <Page title="Invite friends">
      <p className="note">Game code</p>
      <p className="bigcode" aria-label={`Game code ${[...room.code].join(' ')}`}>{showCode(room.code)}</p>
      <button className="go" onClick={share}>{copied ? 'Invite copied' : webLink(room.code) ? 'Share invite link' : 'Share code'}</button>
      <p className="note" role="status">{host.open ? 'Your room is open.' : host.problem || 'Opening your room…'} Your phone runs the game, so keep this page in front.</p>
      <Players players={players} you={0} onRemove={(i) => { room.remove(i); redraw() }} />
      <button className="plain" disabled={players.length >= MAX_PLAYERS} onClick={() => { room.addBot(); redraw() }}>Add a computer player</button>
      {players.some((q) => q.bot) && <Choice label="Computer difficulty" value={room.level} options={LEVELS.map((l) => [l.id, l.name])} onPick={(level) => { room.level = level; redraw() }} />}
      <Pace zen={!!room.rules.zen} onPick={(zen) => { room.rules = { ...room.rules, zen }; redraw() }} />
      <p className="note">{room.rules.tiles} tiles, {room.rules.zen ? 'no time limits' : `up to ${minutes} minutes`}. To change the tiles{!room.rules.zen && ' or timers'} before you host, pick Hyper space on the home screen and open Controls.</p>
      <button className="go" disabled={here < 2} onClick={() => { room.start(Math.floor(Math.random() * 2 ** 31)); redraw() }}>{here < 2 ? 'Waiting for players' : `Start with ${here} players`}</button>
      <button className="plain" onClick={close}>Close room</button>
    </Page>
  )
}

function Joining(p: { words: Words; code: string; name: string; onHome: () => void }) {
  const live = useRef<Guest | null>(null)
  const table = useRef<{ id: number; table: Table } | null>(null)
  if (!live.current) live.current = new Guest({ token: seatToken(), name: p.name.trim() }, () => dial(p.code))
  const guest = live.current
  useClock((seconds) => guest.tick(seconds))
  useAwake()
  const leave = () => {
    guest.leave()
    p.onHome()
  }
  if (guest.status === 'refused' || guest.status === 'closed')
    return <Page title={guest.status === 'closed' ? 'Game over' : 'You are not in this game'}><p>{guest.reason}</p><button className="go" onClick={p.onHome}>Home</button></Page>

  if (guest.shown) {
    if (table.current?.id !== guest.gameId)
      table.current = { id: guest.gameId, table: guestTable(guest, p.words.dict, { end: leave, again: () => {} }) }
    return (
      <>
        <Board key={guest.gameId} table={table.current.table} dict={p.words.dict} />
        {guest.status === 'lost' && <p className="lost" role="alert">Connection lost. Reconnecting…</p>}
      </>
    )
  }
  if (guest.status === 'lobby')
    return (
      <Page title="You're in">
        <Players players={guest.players} you={guest.you} />
        <p className="note" role="status">Waiting for {guest.players[0]?.name} to start the game.</p>
        <button className="plain" onClick={leave}>Leave</button>
      </Page>
    )
  return (
    <Page title="Joining…">
      <p role="status">{guest.reason || 'Finding the host’s phone'}{guest.reason && '.'}</p>
      <button className="plain" onClick={leave}>Cancel</button>
    </Page>
  )
}
