import { checkMove, type Move } from '../engine/game'
import type { Dictionary, Verdict } from '../engine/dictionary'
import type { Match } from '../engine/match'
import type { Guest } from '../net/guest'
import type { Shown } from '../net/protocol'
import type { Room } from '../net/room'
import { saveGame, saveRoom } from './storage'

/** What the board needs from a game, wherever that game is running. */
export interface Table {
  kind: 'solo' | 'host' | 'guest'
  me: number
  shown(): Shown
  /** Moves a solo game on. Friends games are run by their own screen, even when no board is showing. */
  tick(seconds: number): void
  claim(): void
  submit(move: Move): Verdict
  pass(): void
  /** Without clocks, only the host can move the game past someone whose phone has dropped out. */
  passFor?: (player: number) => void
  giveUp(): void
  startPhase2(): void
  setPaused(paused: boolean): void
  save(): void
  /** Leaves a game that can be picked up again. */
  leave?: () => void
  end: () => void
  again: () => void
  onNo: (reason: string) => void
}

type Exits = Pick<Table, 'leave' | 'end' | 'again'>

export function soloTable(match: Match, exits: Exits): Table {
  let sinceSave = 0
  const table: Table = {
    kind: 'solo', me: 0, onNo: () => {}, ...exits,
    shown: () => ({ ...match.d, away: match.d.away!, paused: false }),
    tick(seconds) {
      match.tick(seconds)
      if ((sinceSave += seconds) > 2) {
        sinceSave = 0
        table.save()
      }
    },
    claim: () => void match.claim(0),
    submit: (move) => match.submit(0, move),
    pass: () => match.pass(0),
    giveUp: () => match.giveUp(0),
    startPhase2: () => match.continueToPhase2(),
    setPaused: () => {},
    save: () => saveGame(match.d.mode === 'over' ? null : match.d, match.zen),
  }
  return table
}

export function hostTable(room: Room, exits: Exits): Table {
  const match = room.match!
  return {
    kind: 'host', me: 0, onNo: () => {}, ...exits,
    shown: () => ({ ...match.d, away: match.d.away!, paused: room.paused }),
    tick: () => {},
    claim: () => void match.claim(0),
    submit: (move) => room.submitAsHost(move),
    pass: () => match.pass(0),
    passFor: (player) => match.pass(player),
    giveUp: () => match.giveUp(0),
    startPhase2: () => match.continueToPhase2(),
    setPaused: (paused) => room.setPaused(paused),
    save: () => saveRoom(room.save()),
  }
}

export function guestTable(guest: Guest, dict: Dictionary, exits: Exits): Table {
  const table: Table = {
    kind: 'guest', me: guest.you, onNo: () => {}, ...exits,
    shown: () => guest.shown!,
    tick: () => {},
    claim: () => guest.send({ t: 'claim' }),
    // Checked here for an instant answer. The host checks again and has the last word.
    submit(move) {
      const verdict = checkMove(guest.shown!.state, dict, guest.you, move)
      if (verdict.ok) guest.submit(move)
      return verdict
    },
    pass: () => guest.send({ t: 'pass' }),
    giveUp: () => guest.send({ t: 'giveUp' }),
    startPhase2: () => {},
    setPaused: () => {},
    save: () => {},
  }
  guest.onNo = (reason) => table.onNo(reason)
  return table
}
