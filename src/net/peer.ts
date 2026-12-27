import Peer, { type DataConnection, type PeerOptions } from 'peerjs'
import type { Wire } from './protocol'

/**
 * Phones find each other through PeerJS's free matchmaking service, then talk directly.
 * To use another service, change these options. `?peer=host:port` points a test page at a local one.
 */
function options(): PeerOptions {
  const local = new URLSearchParams(location.search).get('peer')
  if (local && ['localhost', '127.0.0.1'].includes(location.hostname))
    return { host: local.split(':')[0], port: Number(local.split(':')[1]), path: '/', config: { iceServers: [] } }
  return {}
}

/** Kept apart from the game's display name, so renaming the game does not break old links. */
const PREFIX = 'verbrawl-room-'
/** No 0, 1, I, L or O, which are easy to mix up when read aloud. */
const LETTERS = 'abcdefghjkmnpqrstuvwxyz23456789'

export const CODE_LENGTH = 6

export const newCode = () =>
  Array.from(crypto.getRandomValues(new Uint32Array(CODE_LENGTH)), (n) => LETTERS[n % LETTERS.length]).join('')
/** Accepts a code however it was typed or pasted, on its own or inside an invite link. */
export const readCode = (text: string) =>
  text.trim().toLowerCase().replace(/^.*#join-/, '').replace(/[^a-z0-9]/g, '')
/** How a code looks on screen: "ABC DEF". */
export const showCode = (code: string) => `${code.slice(0, 3)} ${code.slice(3)}`.toUpperCase()
export const isCode = (code: string) => new RegExp(`^[${LETTERS}]{${CODE_LENGTH}}$`).test(code)

function wireFor(conn: DataConnection): Wire {
  let closed = false
  const wire: Wire = {
    send: (m) => {
      if (conn.open) conn.send(m)
    },
    // A moment's delay lets the last message out.
    close: () => {
      closed = true
      setTimeout(() => conn.close(), 250)
    },
    onMessage: () => {},
    onClose: () => {},
  }
  const close = () => {
    if (closed) return
    closed = true
    wire.onClose()
  }
  conn.on('data', (m) => wire.onMessage(m))
  conn.on('close', close)
  conn.on('error', close)
  return wire
}

const MESSAGES: Record<string, string> = {
  'peer-unavailable': 'Waiting for the host. Their phone may be asleep or on another screen',
  network: 'Could not reach the matchmaking service. Check your connection',
  'server-error': 'The matchmaking service is not answering',
  'browser-incompatible': 'This browser cannot connect to other phones',
  timeout: 'The matchmaking service is slow to answer. Trying again',
  blocked: 'Found the room, but your phones could not link up directly. Keep the game open on the host’s phone, turn off any VPN on both, or connect one phone to the other’s hotspot. Trying again',
}
const explain = (type: string) => MESSAGES[type] ?? 'Could not connect. Trying again'

/** Keeps a room open under its code for as long as the host's page lives. */
export class Host {
  /** True while new phones can find this room. */
  open = false
  problem = ''
  onChange: () => void = () => {}
  private peer: Peer | null = null
  private timer: ReturnType<typeof setTimeout> | undefined
  private closed = false

  constructor(private readonly code: string, private readonly onJoin: (wire: Wire) => void) {
    this.listen()
  }

  private listen(): void {
    if (this.closed) return
    const peer = (this.peer = new Peer(PREFIX + this.code, options()))
    const later = (ms: number) => {
      clearTimeout(this.timer)
      this.timer = setTimeout(() => this.check(), ms)
    }
    peer.on('open', () => {
      this.open = true
      this.problem = ''
      this.onChange()
    })
    peer.on('connection', (conn) => {
      conn.on('open', () => this.onJoin(wireFor(conn)))
    })
    // Losing the matchmaker does not end the game: phones already connected stay connected.
    peer.on('disconnected', () => {
      this.open = false
      this.onChange()
      later(1000)
    })
    peer.on('error', (e) => {
      if (e.type === 'peer-unavailable' || e.type === 'webrtc') return
      this.open = false
      // After a reload, the service may hold on to the old session for a little while.
      this.problem = e.type === 'unavailable-id' ? 'Reopening your room' : explain(e.type)
      this.onChange()
      later(3000)
    })
  }

  /** Called when the page comes back to the front, and after any trouble. */
  check(): void {
    if (this.closed || this.open) return
    if (this.peer && !this.peer.destroyed && this.peer.disconnected) {
      try {
        this.peer.reconnect()
        this.timer = setTimeout(() => this.check(), 5000)
        return
      } catch {
        /* Fall through and start afresh. */
      }
    }
    if (!this.peer || this.peer.destroyed) this.listen()
  }

  close(): void {
    this.closed = true
    clearTimeout(this.timer)
    setTimeout(() => this.peer?.destroy(), 300)
  }
}

/** Opens a connection to a room, or fails with a reason to show. */
export function dial(code: string): Promise<Wire> {
  return new Promise((resolve, reject) => {
    const peer = new Peer(options())
    const fail = (type: string) => {
      clearTimeout(timer)
      peer.destroy()
      reject(new Error(explain(type)))
    }
    let timer = setTimeout(() => fail('timeout'), 12000)
    peer.on('error', (e) => fail(e.type))
    peer.on('open', () => {
      // From here the service would say if the room did not exist, so silence usually means no direct link.
      clearTimeout(timer)
      timer = setTimeout(() => fail('blocked'), 15000)
      const conn = peer.connect(PREFIX + code, { reliable: true, serialization: 'json' })
      conn.on('error', () => fail('blocked'))
      conn.on('open', () => {
        clearTimeout(timer)
        const wire = wireFor(conn)
        const close = wire.close
        wire.close = () => {
          close()
          setTimeout(() => peer.destroy(), 500)
        }
        resolve(wire)
      })
    })
  })
}
