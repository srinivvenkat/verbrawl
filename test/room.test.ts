import { describe, expect, it, vi } from 'vitest'
import { SPACE } from '../src/engine/config'
import { Lexicon } from '../src/engine/lexicon'
import { Guest } from '../src/net/guest'
import { cleanName, readMove, type Wire } from '../src/net/protocol'
import { isCode, newCode, readCode, showCode } from '../src/net/peer'
import { Room } from '../src/net/room'
import { dict } from './helpers'

const lex = new Lexicon(dict)

/** Two ends of a pretend connection that copies messages, as a real one would. */
function pair(): [Wire, Wire] & { cut: () => void } {
  let up = true
  const end = (): Wire => ({ send: () => {}, close: () => {}, onMessage: () => {}, onClose: () => {} })
  const a = end()
  const b = end()
  const link = (x: Wire, y: Wire) => {
    x.send = (m) => { if (up) y.onMessage(JSON.parse(JSON.stringify(m))) }
    x.close = () => { if (up) { up = false; y.onClose() } }
  }
  link(a, b)
  link(b, a)
  return Object.assign([a, b] as [Wire, Wire], { cut: () => { up = false } })
}

function setup() {
  const room = new Room('testcode', dict, lex, { token: 'host-token', name: 'Hana', level: 'medium' })
  const links: ReturnType<typeof pair>[] = []
  const join = async (name: string, token = name + '-token') => {
    const g = new Guest({ token, name }, async () => {
      const link = pair()
      links.push(link)
      room.join(link[0])
      return link[1]
    })
    await vi.waitFor(() => expect(g.status).not.toBe('joining'))
    return g
  }
  const run = (seconds: number, ...guests: Guest[]) => {
    for (let i = 0; i < seconds * 10; i++) {
      room.tick(0.1)
      guests.forEach((g) => g.tick(0.1))
    }
  }
  return { room, join, run, links }
}

describe('game codes', () => {
  it('survive being shown, typed and pasted', () => {
    const code = newCode()
    expect(isCode(code)).toBe(true)
    expect(readCode(showCode(code))).toBe(code)
    expect(readCode(`  ${code.toUpperCase()} `)).toBe(code)
    expect(readCode(`https://example.com/verbrawl/#join-${code}`)).toBe(code)
    expect(isCode(readCode('ABC'))).toBe(false)
  })
})

describe('a room', () => {
  it('fills the lobby, keeps names apart, and starts for everyone', async () => {
    const { room, join, run } = setup()
    const a = await join('Bo')
    const b = await join('bo', 'another-token')
    expect(a.players.map((p) => p.name)).toEqual(['Hana', 'Bo', 'bo 2'])
    expect([a.you, b.you]).toEqual([1, 2])
    room.start(5)
    run(1, a, b)
    expect(a.status).toBe('game')
    expect(b.shown!.state.players.map((p) => p.name)).toEqual(['Hana', 'Bo', 'bo 2'])
  })

  it('never sends the letters that are face down', async () => {
    const { room, join, run } = setup()
    const a = await join('Bo')
    room.start(5)
    run(12, a)
    const s = a.shown!.state
    const seen = new Set([...s.open, ...s.players.flatMap((p) => p.words.flatMap((w) => w.tiles))])
    expect(s.closed.every((id) => id === -1)).toBe(true)
    for (const t of s.tiles) expect(t.letter === '?').toBe(!seen.has(t.id))
    expect(JSON.stringify(a.shown).length).toBeLessThan(15000)
  })

  it('lets a guest claim and build, and refuses a guest acting out of turn', async () => {
    const { room, join, run } = setup()
    const a = await join('Bo')
    const b = await join('Cy')
    let no = ''
    b.onNo = (r) => (no = r)
    room.start(5)
    run(1, a, b)
    a.send({ t: 'claim' })
    run(0.5, a, b)
    expect(b.shown).toMatchObject({ mode: 'build', builder: 1 })
    b.submit({ kind: 'claim', own: [], open: [], words: [] })
    expect(no).toMatch(/not your turn/)
    expect(room.match!.d.builder).toBe(1)
  })

  it('gives a dropped phone its own seat back', async () => {
    const { room, join, run, links } = setup()
    const a = await join('Bo')
    const b = await join('Cy')
    room.start(5)
    run(1, a, b)
    links[0].cut()
    run(8, a, b)
    expect(b.shown!.away).toEqual([false, true, false])
    expect(a.status).toBe('lost')
    for (let i = 0; i < 5; i++) { run(1, a, b); await Promise.resolve() }
    await vi.waitFor(() => expect(a.status).toBe('game'))
    expect(a.you).toBe(1)
    expect(room.match!.d.away).toEqual([false, false, false])
  })

  it('turns strangers away once the game has started, and when full', async () => {
    const { room, join } = setup()
    await join('Bo')
    room.start(5)
    expect((await join('Late')).reason).toMatch(/already started/)
    const other = setup()
    for (let i = 0; i < 5; i++) await other.join('Guest' + i)
    expect((await other.join('Extra')).reason).toMatch(/full/)
  })

  it('carries on when a guest leaves, and does not let them back', async () => {
    const { room, join, run } = setup()
    const a = await join('Bo')
    const b = await join('Cy')
    room.start(5)
    run(1, a, b)
    a.leave()
    expect(room.match!.s.players[1].resigned).toBe(true)
    expect(room.match!.d.mode).not.toBe('over')
    expect((await join('Bo')).reason).toMatch(/left this game/)
    b.leave()
    expect(room.match!.d.mode).toBe('over')
  })

  it('survives the host reloading', async () => {
    const { room, join, run } = setup()
    const a = await join('Bo')
    room.start(5)
    run(20, a)
    const again = new Room('testcode', dict, lex, JSON.parse(JSON.stringify(room.save())))
    expect(again.paused).toBe(true)
    expect(again.match!.d.away).toEqual([false, true])
    const [h, g] = pair()
    again.join(h)
    g.send({ t: 'hello', token: 'Bo-token', name: 'Bo' })
    expect(again.match!.d.away).toEqual([false, false])
    expect(again.match!.s.closed.length).toBe(room.match!.s.closed.length)
  })

  it("plays by the host's settings, on every phone and after a reload", async () => {
    const { room } = setup()
    const rules = { tiles: 80, flip: 3, build: 20, turn: 45 }
    const set = new Room('testcode', dict, lex, { ...room.save(), rules })
    const [h, g] = pair()
    set.join(h)
    g.send({ t: 'hello', token: 'Bo-token', name: 'Bo' })
    const heard: any[] = []
    g.onMessage = (m) => heard.push(m)
    set.start(5)
    expect(Object.keys(set.match!.s.tiles)).toHaveLength(80)
    expect(heard.at(-1).shown.rules).toEqual(rules)
    expect(new Room('testcode', dict, lex, JSON.parse(JSON.stringify(set.save()))).rules).toEqual(rules)
    // A room saved before hosts could choose uses the standard settings.
    expect(new Room('testcode', dict, lex, { ...room.save(), rules: undefined }).rules).toEqual(SPACE)
  })

  it('goes back to the lobby with the same people, and adds computer players', async () => {
    const { room, join, run } = setup()
    const a = await join('Bo')
    room.addBot()
    room.start(5)
    run(1, a)
    room.backToLobby()
    expect(a.status).toBe('lobby')
    expect(a.shown).toBe(null)
    expect(a.players.map((p) => p.bot)).toEqual([false, false, true])
    room.start(6)
    expect(a.gameId).toBe(2)
  })

  it('ignores nonsense', async () => {
    const { room, join } = setup()
    await join('Bo')
    room.start(5)
    const [h, g] = pair()
    room.join(h)
    for (const m of [null, 5, 'x', {}, { t: 'claim' }, { t: 'hello' }, { t: 'hello', token: 5 }]) g.send(m as never)
    expect(room.match!.d.mode).toBe('flip')
    expect(readMove({ kind: 'claim', own: 'x', open: [], words: [] })).toBe(null)
    expect(readMove({ kind: 'claim', own: [], open: [1.5], words: [] })).toBe(null)
    expect(cleanName('  A\u202eB\n very long name indeed ')).toBe('AB very long n')
  })
})
