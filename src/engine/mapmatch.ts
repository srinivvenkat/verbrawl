import type { Level } from './ai'
import { MAP_TURN_SECONDS, SCOUTS } from './config'
import type { Dictionary, Verdict } from './dictionary'
import { endTurn, passTurn, safeWords } from './game'
import type { Lexicon } from './lexicon'
import { applyMapMove, canScout, checkMapMove, createMapGame, scout, type MapMove, type MapState } from './map'
import { MapOpponent } from './mapai'
import type { Seat } from './match'
import { makeRng, type Rng } from './rng'

export interface MapSave {
  version: 1
  state: MapState
  level: Level
  seed: number
  /** turn: someone is playing · show: a pause to read what happened · over: finished */
  mode: 'turn' | 'show' | 'over'
  /** Seconds left in the current mode. */
  left: number
  botLeft: number
  safeAtStart: number[]
  played: number
  bots: boolean[]
}

/** Runs one Flat Earth game. Like Match, it has no timers of its own: call tick() with the seconds that passed. */
export class MapMatch {
  readonly d: MapSave
  private readonly rng: Rng
  private readonly bot: MapOpponent

  constructor(private readonly dict: Dictionary, lex: Lexicon, from: MapSave | { seed: number; level: Level; seats: Seat[] }) {
    this.d = 'version' in from ? from : {
      version: 1, state: createMapGame(from.seed, from.seats.map((p) => p.name)), level: from.level, seed: from.seed,
      mode: 'turn', left: 0, botLeft: 0, safeAtStart: [], played: 0, bots: from.seats.map((p) => p.bot),
    }
    this.rng = makeRng(this.d.seed ^ Math.round(this.d.played * 1000 + 7919))
    this.bot = new MapOpponent(lex, dict, this.d.level, this.rng)
    if (!('version' in from)) this.startTurn()
  }

  get s() {
    return this.d.state
  }

  isTurn(player: number) {
    return this.d.mode === 'turn' && this.s.turn === player
  }

  tick(seconds: number): void {
    const d = this.d
    if (d.mode === 'over') return
    d.played += seconds
    d.left -= seconds
    if (d.mode === 'show') {
      if (d.left > 0) return
      if (this.s.phase === 'over') d.mode = 'over'
      else this.startTurn()
    } else if (d.bots[this.s.turn]) {
      if ((d.botLeft -= seconds) <= 0) this.playBot()
    } else if (d.left <= 0) this.finishTurn(null)
  }

  scout(player: number, id: number): boolean {
    if (!this.isTurn(player) || !canScout(this.s, player, id)) return false
    scout(this.s, id)
    return true
  }

  submit(player: number, move: MapMove): Verdict {
    if (!this.isTurn(player)) return { ok: false, reason: 'It is not your turn' }
    const verdict = checkMapMove(this.s, this.dict, player, move)
    if (verdict.ok) this.finishTurn(move)
    return verdict
  }

  pass(player: number): void {
    if (this.isTurn(player)) this.finishTurn(null)
  }

  private startTurn(): void {
    const d = this.d
    this.s.scouts = SCOUTS
    d.mode = 'turn'
    d.left = MAP_TURN_SECONDS
    d.botLeft = 0.8
    d.safeAtStart = safeWords(this.s, this.s.turn)
  }

  /** One step of a computer opponent's turn: uncover a hex, or make the move. */
  private playBot(): void {
    const s = this.s
    const id = s.scouts ? this.bot.findScout(s, s.turn) : null
    if (id === null) return this.finishTurn(this.bot.findMapTurn(s, s.turn))
    scout(s, id)
    this.d.botLeft = s.scouts ? 0.7 : 1 + this.rng()
  }

  private finishTurn(move: MapMove | null): void {
    const s = this.s
    const person = !this.d.bots[s.turn]
    if (move) applyMapMove(s, s.turn, move)
    else {
      const explored = s.scouts < SCOUTS
      passTurn(s)
      // Uncovering a hex keeps the game alive: only a full round of doing nothing ends it early.
      if (explored) s.passes = 0
    }
    endTurn(s, this.d.safeAtStart)
    this.d.mode = 'show'
    this.d.left = person ? 1 : move ? 2.6 : 1
  }
}
