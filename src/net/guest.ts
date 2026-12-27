import type { Move } from '../engine/game'
import { SILENCE } from './room'
import type { LobbyPlayer, Shown, ToGuest, ToHost, Wire } from './protocol'

export type GuestStatus = 'joining' | 'lobby' | 'game' | 'lost' | 'refused' | 'closed'

/** A guest's side: shows what the host sends, and sends back taps. Keeps trying when the connection drops. */
export class Guest {
  status: GuestStatus = 'joining'
  reason = ''
  players: LobbyPlayer[] = []
  you = -1
  gameId = 0
  shown: Shown | null = null
  onChange: () => void = () => {}
  /** The host turned down a move that looked fine here, usually because someone got there first. */
  onNo: (reason: string) => void = () => {}
  private wire: Wire | null = null
  private dialing = false
  private quiet = 0
  private wait = 0
  private gone = false

  constructor(
    private readonly me: { token: string; name: string },
    private readonly dial: () => Promise<Wire>,
  ) {
    void this.connect()
  }

  private async connect(): Promise<void> {
    if (this.dialing || this.wire || this.over) return
    this.dialing = true
    try {
      const wire = await this.dial()
      if (this.over) return wire.close()
      this.wire = wire
      this.quiet = 0
      wire.onMessage = (m) => this.wire === wire && this.receive(m as ToGuest)
      wire.onClose = () => this.wire === wire && this.lose()
      wire.send({ t: 'hello', ...this.me })
    } catch (e) {
      this.reason = e instanceof Error ? e.message : ''
      this.lose()
    } finally {
      this.dialing = false
    }
  }

  private get over() {
    return this.gone || this.status === 'refused' || this.status === 'closed'
  }

  private lose(): void {
    this.wire = null
    if (this.over) return
    if (this.status !== 'joining') this.status = 'lost'
    this.wait = 1.5
    this.onChange()
  }

  private receive(m: ToGuest): void {
    if (!m || typeof m !== 'object') return
    this.quiet = 0
    if (m.t === 'ping') return this.send({ t: 'pong', n: m.n })
    if (m.t === 'no') return this.onNo(m.reason)
    if (m.t === 'lobby') {
      this.status = 'lobby'
      this.players = m.players
      this.you = m.you
      this.shown = null
    } else if (m.t === 'game') {
      this.status = 'game'
      this.gameId = m.id
      this.shown = m.shown
      this.you = m.you
    } else if (m.t === 'refused' || m.t === 'closed') {
      this.status = m.t
      this.reason = m.t === 'refused' ? m.reason : 'The host ended the game'
      this.wire = null
    }
    this.onChange()
  }

  send(m: ToHost): void {
    this.wire?.send(m)
  }

  submit(move: Move): void {
    this.send({ t: 'submit', move })
  }

  leave(): void {
    this.send({ t: 'leave' })
    this.gone = true
    const wire = this.wire
    this.wire = null
    wire?.close()
  }

  /** Runs the clocks smoothly between messages, and notices silence. */
  tick(seconds: number): void {
    if (this.over) return
    if (this.wire) {
      if ((this.quiet += seconds) > SILENCE) {
        const wire = this.wire
        this.lose()
        wire.close()
      }
    } else if (!this.dialing && (this.wait -= seconds) <= 0) void this.connect()
    const d = this.shown
    if (!d || d.paused || this.status !== 'game') return
    if (d.mode === 'flip') d.flipLeft = Math.max(0, d.flipLeft - seconds)
    else d.left = Math.max(0, d.left - seconds)
  }
}
