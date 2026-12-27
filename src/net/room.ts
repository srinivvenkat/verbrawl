import type { Level } from '../engine/ai'
import { SPACE, type SpaceRules } from '../engine/config'
import type { Dictionary, Verdict } from '../engine/dictionary'
import type { Move } from '../engine/game'
import type { Lexicon } from '../engine/lexicon'
import { BOT_NAMES, Match, type MatchSave } from '../engine/match'
import { cleanName, MAX_PLAYERS, readMove, redact, type LobbyPlayer, type Shown, type ToGuest, type ToHost, type Wire } from './protocol'

const PING_EVERY = 2
/** Seconds of silence before a phone counts as dropped out. */
export const SILENCE = 7

interface Member {
  token: string
  name: string
  bot: boolean
  wire: Wire | null
  /** Seconds since the last message. */
  quiet: number
  /** Round trip in seconds. */
  lag: number
}

export interface RoomSave {
  code: string
  members: { token: string; name: string; bot: boolean }[]
  match: MatchSave | null
  gameId: number
  level: Level
  /** Rooms saved before the host could change these do not have them. */
  rules?: SpaceRules
}

/** The host's side of a friends game: who is here, the one true game, and what each phone may see. */
export class Room {
  members: Member[]
  match: Match | null = null
  gameId = 0
  level: Level
  readonly rules: SpaceRules
  paused = false
  onChange: () => void = () => {}
  /** Seconds on a steady clock. Tests replace it. */
  now = () => performance.now() / 1000
  private sent = ''
  private sinceSend = 0
  private sincePing = 0

  constructor(
    readonly code: string,
    private readonly dict: Dictionary,
    private readonly lex: Lexicon,
    host: { token: string; name: string; level: Level; rules?: SpaceRules } | RoomSave,
  ) {
    const member = (m: { token: string; name: string; bot: boolean }): Member => ({ ...m, wire: null, quiet: 0, lag: 0 })
    this.level = host.level
    this.rules = host.rules ?? SPACE
    if ('members' in host) {
      this.members = host.members.map(member)
      this.gameId = host.gameId
      if (host.match) {
        this.match = new Match(dict, lex, host.match)
        this.members.forEach((m, i) => this.match!.setAway(i, i > 0 && !m.bot))
        this.paused = true
      }
    } else this.members = [member({ token: host.token, name: cleanName(host.name) || 'Host', bot: false })]
  }

  save(): RoomSave {
    return {
      code: this.code, level: this.level, rules: this.rules, gameId: this.gameId,
      members: this.members.map(({ token, name, bot }) => ({ token, name, bot })),
      match: this.match && this.match.d.mode !== 'over' ? this.match.d : null,
    }
  }

  get playing() {
    return this.match !== null
  }

  lobby(): LobbyPlayer[] {
    return this.members.map((m, i) => ({ name: m.name, bot: m.bot, here: i === 0 || m.bot || !!m.wire }))
  }

  private freeName(wanted: string): string {
    const taken = new Set(this.members.map((m) => m.name.toLowerCase()))
    if (!taken.has(wanted.toLowerCase())) return wanted
    for (let n = 2; ; n++) {
      const name = `${wanted.slice(0, 12)} ${n}`
      if (!taken.has(name.toLowerCase())) return name
    }
  }

  addBot(): void {
    if (this.playing || this.members.length >= MAX_PLAYERS) return
    const name = BOT_NAMES.find((n) => !this.members.some((m) => m.name === n)) ?? this.freeName('Robot')
    this.members.push({ token: '', name, bot: true, wire: null, quiet: 0, lag: 0 })
    this.changed()
  }

  /** Takes someone out of the lobby. */
  remove(index: number): void {
    if (this.playing || index < 1) return
    const [m] = this.members.splice(index, 1)
    m?.wire?.send({ t: 'refused', reason: 'The host removed you from this game' })
    m?.wire?.close()
    this.changed()
  }

  /** A phone has connected. It has to say hello before it is anyone. */
  join(wire: Wire): void {
    let me: Member | null = null
    wire.onMessage = (raw) => {
      const msg = raw as ToHost
      if (!msg || typeof msg !== 'object') return
      if (msg.t === 'hello') {
        if (!me) me = this.seat(wire, msg)
        return
      }
      if (!me || me.wire !== wire) return
      me.quiet = 0
      this.handle(me, msg)
    }
    wire.onClose = () => {
      if (me && me.wire === wire) this.drop(me)
    }
  }

  private seat(wire: Wire, hello: { token: string; name: string }): Member | null {
    const refuse = (reason: string) => {
      wire.send({ t: 'refused', reason })
      wire.close()
      return null
    }
    const token = typeof hello.token === 'string' ? hello.token.slice(0, 64) : ''
    if (token.length < 8) return refuse('That phone could not be recognised')
    let m = this.members.find((x, i) => i > 0 && !x.bot && x.token === token)
    if (m) {
      const at = this.members.indexOf(m)
      if (this.match?.s.players[at]?.resigned) return refuse('You left this game')
      const old = m.wire
      m.wire = null
      old?.close()
    } else {
      if (this.playing) return refuse('This game has already started. Ask the host to let you in when it ends')
      if (this.members.length >= MAX_PLAYERS) return refuse('This game is full')
      m = { token, name: this.freeName(cleanName(hello.name) || 'Player'), bot: false, wire: null, quiet: 0, lag: 0 }
      this.members.push(m)
    }
    m.wire = wire
    m.quiet = 0
    this.match?.setAway(this.members.indexOf(m), false)
    this.changed()
    return m
  }

  private drop(m: Member): void {
    m.wire = null
    m.lag = 0
    const at = this.members.indexOf(m)
    if (at < 0) return
    this.match?.setAway(at, true)
    this.changed()
  }

  private handle(m: Member, msg: ToHost): void {
    const at = this.members.indexOf(m)
    if (msg.t === 'pong') {
      const trip = this.now() - msg.n
      if (trip >= 0 && trip < 5) m.lag = m.lag ? m.lag * 0.7 + trip * 0.3 : trip
      return
    }
    if (msg.t === 'leave') {
      const wire = m.wire
      m.wire = null
      wire?.close()
      if (this.match && this.match.d.mode !== 'over') {
        this.match.setAway(at, true)
        this.match.resign(at)
      } else if (!this.match) this.members.splice(at, 1)
      return this.changed()
    }
    if (!this.match || this.paused) return
    if (msg.t === 'claim') this.match.claim(at, m.lag)
    else if (msg.t === 'pass') this.match.pass(at)
    else if (msg.t === 'giveUp') this.match.giveUp(at)
    else if (msg.t === 'submit') {
      const move = readMove(msg.move)
      const verdict: Verdict = move ? this.match.submit(at, move) : { ok: false, reason: 'That move did not arrive in one piece' }
      if (!verdict.ok) m.wire?.send({ t: 'no', reason: verdict.reason })
    }
    this.changed()
  }

  start(seed: number): void {
    if (this.members.length < 2) return
    this.members = this.members.filter((m, i) => i === 0 || m.bot || m.wire)
    if (this.members.length < 2) return this.changed()
    this.gameId++
    this.paused = false
    this.match = new Match(this.dict, this.lex, {
      seed, level: this.level, rules: this.rules, seats: this.members.map(({ name, bot }) => ({ name, bot })),
    })
    this.changed()
  }

  /** After a game, everyone goes back to the lobby together. */
  backToLobby(): void {
    this.match = null
    this.paused = false
    this.members = this.members.filter((m, i) => i === 0 || m.bot || m.wire)
    this.changed()
  }

  setPaused(paused: boolean): void {
    this.paused = paused
    this.changed()
  }

  close(): void {
    for (const m of this.members) {
      m.wire?.send({ t: 'closed' })
      m.wire?.close()
      m.wire = null
    }
  }

  /** `seconds` moves the game on; connections are looked after even while it is paused. */
  tick(seconds: number): void {
    for (const m of this.members) {
      if (!m.wire) continue
      if ((m.quiet += seconds) > SILENCE) {
        const wire = m.wire
        this.drop(m)
        wire.close()
      }
    }
    if ((this.sincePing += seconds) >= PING_EVERY) {
      this.sincePing = 0
      for (const m of this.members) m.wire?.send({ t: 'ping', n: this.now() })
    }
    if (this.match && !this.paused) {
      this.match.maxLag = Math.max(0, ...this.members.map((m) => (m.wire ? m.lag : 0)))
      this.match.tick(seconds)
    }
    this.sinceSend += seconds
    this.broadcast(this.sinceSend > 2)
  }

  private changed(): void {
    this.broadcast(true)
    this.onChange()
  }

  private broadcast(force: boolean): void {
    const d = this.match?.d
    const key = d ? [d.mode, d.builder, d.state.turn, d.state.turnsTaken, d.state.log.length, d.state.closed.length, d.state.open.length, d.away, this.paused].join() : 'lobby'
    if (!force && (!d || key === this.sent)) return
    this.sent = key
    this.sinceSend = 0
    const shown: Shown | null = d ? redact(d, this.paused) : null
    const players = this.lobby()
    this.members.forEach((m, you) => {
      if (!m.wire) return
      const msg: ToGuest = shown ? { t: 'game', id: this.gameId, shown, you } : { t: 'lobby', players, you }
      m.wire.send(msg)
    })
  }

  submitAsHost(move: Move): Verdict {
    const v = this.match!.submit(0, move)
    this.changed()
    return v
  }
}
