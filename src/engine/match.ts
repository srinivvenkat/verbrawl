import { LAST_CALL_SECONDS, phase1Seconds, SPACE, type SpaceRules } from './config'
import type { Dictionary, Verdict } from './dictionary'
import {
  applyMove, beginTurn, checkMove, claimsDone, createGame, endTurn, failClaim, finish, flipTile, passTurn, safeWords, startPhase2,
  type GameState, type Move,
} from './game'
import { Opponent, type Level } from './ai'
import type { Lexicon } from './lexicon'
import { makeRng, type Rng } from './rng'

export const BOT_NAMES = ['Mabel', 'Otto', 'Juno', 'Edith', 'Rufus']
/** Nobody's connection is given more than this head start in a claim race. */
export const MAX_LAG = 0.3
/** An absent player's turn is cut to this many seconds. */
const AWAY_TURN = 5

export interface Seat {
  name: string
  bot: boolean
}

/**
 * flip: tiles turn over · build: someone has claimed · show: a pause to read what happened
 * break: between the phases · turn: a Phase 2 turn, or any turn in zen · over: finished
 */
export type Mode = 'flip' | 'build' | 'show' | 'break' | 'turn' | 'over'

export interface MatchSave {
  version: 1
  state: GameState
  level: Level
  seed: number
  mode: Mode
  /** Seconds left in the current mode. */
  left: number
  flipLeft: number
  phase1Left: number
  builder: number | null
  botMove: Move | null
  botLeft: number
  safeAtStart: number[]
  played: number
  /** Missing in games saved before the settings could be changed. */
  rules?: SpaceRules
  /** Which players are computer opponents. Missing in the first saved games, where only player 0 is a person. */
  bots?: boolean[]
  /** People whose phone has dropped out. */
  away?: boolean[]
}

type Clock = Pick<MatchSave, 'state' | 'mode' | 'builder'>

export const canClaim = (d: Clock, player: number) => {
  const p = d.state.players[player]
  return d.mode === 'flip' && !p.sitOut && !p.resigned && d.state.open.length > 0
}
export const isBuilding = (d: Clock, player: number) => d.mode === 'build' && d.builder === player
export const isTurn = (d: Clock, player: number) => d.mode === 'turn' && d.state.turn === player
export const isLastCall = (s: GameState) => s.phase === 1 && !s.closed.length

/** Runs one game for any mix of people and computer opponents. It has no timers of its own: call tick() with the seconds that passed. */
export class Match {
  readonly d: MatchSave
  /** How long to wait for slower connections after the first tap on Claim. */
  maxLag = 0
  private bids: { player: number; at: number }[] = []
  private bidLeft = 0
  private readonly rng: Rng
  private readonly bots: Opponent[]
  private plans = new Map<number, { move: Move; left: number }>()

  constructor(private readonly dict: Dictionary, lex: Lexicon, from: MatchSave | { seed: number; level: Level; seats: Seat[]; rules?: SpaceRules }) {
    if ('version' in from) this.d = from
    else {
      const rules = from.rules ?? SPACE
      this.d = {
        version: 1, state: createGame(from.seed, from.seats.map((p) => p.name), rules.tiles), rules,
        level: from.level, seed: from.seed, mode: 'flip', left: 0, flipLeft: rules.flip,
        phase1Left: phase1Seconds(rules), builder: null, botMove: null, botLeft: 0, safeAtStart: [], played: 0,
        bots: from.seats.map((p) => p.bot), away: from.seats.map(() => false),
      }
    }
    this.d.rules ??= SPACE
    this.d.bots ??= this.s.players.map((p) => p.id > 0)
    this.d.away ??= this.s.players.map(() => false)
    this.rng = makeRng(this.d.seed ^ Math.round(this.d.played * 1000 + 7919))
    this.bots = this.s.players.map(() => new Opponent(lex, dict, this.d.level, this.rng))
    if (this.d.mode !== 'flip') return
    if (this.zen) this.startTurn()
    else this.look()
  }

  get s() {
    return this.d.state
  }

  get zen() {
    return !!this.d.rules!.zen
  }

  get lastCall() {
    return isLastCall(this.s)
  }

  canClaim(player: number) {
    return canClaim(this.d, player)
  }

  private isBot(player: number) {
    return this.d.bots![player]
  }

  tick(seconds: number): void {
    const d = this.d
    if (d.mode === 'over') return
    d.played += seconds
    if (this.s.phase === 1 && d.mode !== 'break') d.phase1Left -= seconds

    if (d.mode === 'flip') {
      if (this.bids.length) {
        if ((this.bidLeft -= seconds) <= 0) this.settleBids()
        return
      }
      if (d.phase1Left <= 0) return this.takeBreak()
      for (const [player, plan] of this.plans) {
        plan.left -= seconds
        if (plan.left > 0) continue
        this.plans.delete(player)
        if (!this.s.players[player].sitOut && checkMove(this.s, this.dict, player, plan.move).ok) {
          d.botMove = plan.move
          d.botLeft = 1.5 + this.rng() * 1.5
          return this.startBuild(player)
        }
      }
      d.flipLeft -= seconds
      if (d.flipLeft > 0) return
      if (this.lastCall) return this.takeBreak()
      flipTile(this.s)
      d.flipLeft = this.lastCall ? LAST_CALL_SECONDS : this.d.rules!.flip
      return this.look()
    }

    d.left -= seconds
    if (d.mode === 'build') {
      if (this.isBot(d.builder!) && (d.botLeft -= seconds) <= 0) {
        const player = d.builder!
        applyMove(this.s, player, d.botMove!)
        this.plans.delete(player)
        this.show(2)
      } else if (d.left <= 0) this.fail()
    } else if (d.mode === 'show' && d.left <= 0) this.afterShow()
    else if (d.mode === 'break' && d.left <= 0 && !this.zen) this.continueToPhase2()
    else if (d.mode === 'turn') {
      if (this.isBot(this.s.turn) && (d.botLeft -= seconds) <= 0) this.playBot()
      else if (this.zen) return
      else if (d.left <= 0) this.play(null)
      else if (d.away![this.s.turn]) d.left = Math.min(d.left, AWAY_TURN)
    }
  }

  /**
   * A tap on Claim. `lag` is how long the player's connection delayed both the tile they saw and this tap,
   * so the race goes to whoever reacted first, not to whoever is closest to the host.
   */
  claim(player: number, lag = 0): boolean {
    if (this.d.phase1Left <= 0 || !this.canClaim(player) || this.bids.some((b) => b.player === player)) return false
    if (!this.bids.length) this.bidLeft = Math.min(MAX_LAG, this.maxLag) - Math.min(MAX_LAG, lag)
    this.bids.push({ player, at: this.d.played - Math.min(MAX_LAG, lag) })
    if (this.bidLeft <= 0) this.settleBids()
    return true
  }

  private settleBids(): void {
    const first = this.bids.filter((b) => this.canClaim(b.player)).sort((a, b) => a.at - b.at)[0]
    this.bids = []
    if (first) this.startBuild(first.player)
  }

  /** A person's finished claim or Phase 2 move. A bad one changes nothing, so they can fix it. */
  submit(player: number, move: Move): Verdict {
    const building = isBuilding(this.d, player)
    if (!building && !isTurn(this.d, player)) return { ok: false, reason: 'It is not your turn' }
    const verdict = checkMove(this.s, this.dict, player, move)
    if (!verdict.ok) return verdict
    if (building) {
      applyMove(this.s, player, move)
      this.show(1.2)
    } else this.play(move)
    return verdict
  }

  giveUp(player: number): void {
    if (isBuilding(this.d, player)) this.fail()
  }

  pass(player: number): void {
    if (isTurn(this.d, player)) this.play(null)
  }

  setAway(player: number, away: boolean): void {
    this.d.away![player] = away
  }

  /** Leaves the game for good. Their words stay on the table and can still be stolen. */
  resign(player: number): void {
    const s = this.s
    if (s.phase === 'over' || s.players[player].resigned) return
    this.giveUp(player)
    s.players[player].resigned = true
    s.log.push({ kind: 'resign', player })
    const active = s.players.filter((p) => !p.resigned)
    if (active.length === 1) {
      finish(s, [active[0].id])
      this.d.mode = 'over'
    } else if (isTurn(this.d, player)) this.play(null)
  }

  continueToPhase2(): void {
    if (this.d.mode !== 'break') return
    startPhase2(this.s, this.rng())
    this.startTurn()
  }

  private startBuild(player: number): void {
    this.d.mode = 'build'
    this.d.builder = player
    this.d.left = this.d.rules!.build
  }

  private fail(): void {
    failClaim(this.s, this.d.builder!)
    this.show(1.5)
  }

  private show(seconds: number): void {
    this.d.mode = 'show'
    this.d.left = seconds
    this.d.builder = null
    this.d.botMove = null
  }

  private afterShow(): void {
    const d = this.d
    if (this.s.phase === 'over') d.mode = 'over'
    else if (this.s.phase === 1 && this.zen) {
      if (claimsDone(this.s)) this.takeBreak()
      else this.startTurn()
    } else if (this.s.phase === 1) {
      d.mode = 'flip'
      // Nobody loses their thinking time because someone else claimed.
      d.flipLeft = this.lastCall ? LAST_CALL_SECONDS : Math.max(d.flipLeft, 2)
      this.look()
    } else this.startTurn()
  }

  private takeBreak(): void {
    this.plans.clear()
    this.d.mode = 'break'
    this.d.left = 20
  }

  private startTurn(): void {
    const d = this.d
    // Whoever was next may have left while the last move was showing.
    beginTurn(this.s)
    if (this.s.phase === 1 && this.s.closed.length) {
      flipTile(this.s)
      // Everyone gets a look at a new tile before Phase 1 can end.
      this.s.passes = 0
    }
    d.mode = 'turn'
    d.left = d.rules!.turn
    d.botLeft = this.s.phase === 1 ? 0.8 + this.rng() * 0.6 : 2.5 + this.rng() * 2.5
    d.safeAtStart = safeWords(this.s, this.s.turn)
  }

  private playBot(): void {
    const { s } = this
    const bot = this.bots[s.turn]
    this.play(s.phase === 1 ? bot.findClaim(s, s.turn) : bot.findTurn(s, s.turn))
  }

  private play(move: Move | null): void {
    const player = this.s.turn
    if (move) applyMove(this.s, player, move)
    else passTurn(this.s)
    if (this.s.phase === 1) this.s.turn = (player + 1) % this.s.players.length
    else endTurn(this.s, this.d.safeAtStart)
    // With one person playing, their own move needs no time to read.
    const alone = this.d.bots!.filter((b) => !b).length === 1
    this.show(!this.isBot(player) && alone ? 1.2 : move ? 3 : this.s.phase === 1 ? 0.8 : 1.5)
  }

  /** Lets each opponent look at the new board. A plan that still works is kept. */
  private look(): void {
    for (const p of this.s.players) {
      if (!this.isBot(p.id) || p.resigned) continue
      const plan = this.plans.get(p.id)
      if (plan && checkMove(this.s, this.dict, p.id, plan.move).ok) continue
      this.plans.delete(p.id)
      if (p.sitOut) continue
      const move = this.bots[p.id].findClaim(this.s, p.id)
      if (move) this.plans.set(p.id, { move, left: this.bots[p.id].reactionTime() })
    }
  }
}
