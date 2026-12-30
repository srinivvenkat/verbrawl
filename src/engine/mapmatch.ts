import type { Level } from './ai'
import { FLAT, SCOUTS, type FlatRules } from './config'
import type { Dictionary, Verdict } from './dictionary'
import { endTurn, passTurn, safeWords, startPhase2 } from './game'
import type { Lexicon } from './lexicon'
import { applyMapMove, checkMapMove, createMapGame, scout, scoutable, type MapMove, type MapState } from './map'
import { MapOpponent } from './mapai'
import type { Seat } from './match'
import { makeRng, type Rng } from './rng'

export interface MapSave {
  version: 2
  state: MapState
  level: Level
  seed: number
  /** turn: someone is playing · show: a pause to read what happened · break: between the phases · over: finished */
  mode: 'turn' | 'show' | 'break' | 'over'
  /** Seconds left in the current mode. */
  left: number
  botLeft: number
  safeAtStart: number[]
  played: number
  bots: boolean[]
  rules: FlatRules
}

/** Runs one Flat Earth game. Like Match, it has no timers of its own: call tick() with the seconds that passed. */
export class MapMatch {
  readonly d: MapSave
  private readonly rng: Rng
  private readonly bot: MapOpponent

  constructor(private readonly dict: Dictionary, lex: Lexicon, from: MapSave | { seed: number; level: Level; seats: Seat[]; rules?: FlatRules }) {
    this.d = 'version' in from ? from : {
      version: 2, state: createMapGame(from.seed, from.seats.map((p) => p.name), from.rules?.radius), level: from.level, seed: from.seed,
      mode: 'turn', left: 0, botLeft: 0, safeAtStart: [], played: 0, bots: from.seats.map((p) => p.bot),
      rules: from.rules ?? FLAT,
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
      else if (this.s.phase === 1 && !this.s.closed.length) {
        d.mode = 'break'
        d.left = 20
      } else this.startTurn()
    } else if (d.mode === 'break') {
      if (d.left <= 0 && !d.rules.zen) this.continueToPhase2()
    } else if (d.bots[this.s.turn]) {
      if ((d.botLeft -= seconds) <= 0) this.playBot()
    } else if (d.left <= 0 && !d.rules.zen) this.finishTurn(null)
  }

  scout(player: number, id: number): boolean {
    if (!this.isTurn(player) || !scoutable(this.s, player).includes(id)) return false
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

  continueToPhase2(): void {
    if (this.d.mode !== 'break') return
    startPhase2(this.s, this.rng())
    this.startTurn()
  }

  private startTurn(): void {
    const d = this.d
    this.s.scouts = this.s.phase === 1 ? SCOUTS : 0
    d.mode = 'turn'
    d.left = this.s.phase === 1 ? d.rules.explore : d.rules.turn
    d.botLeft = 0.8
    d.safeAtStart = safeWords(this.s, this.s.turn)
  }

  /** One step of a computer opponent's turn: uncover a hex, or make the move. */
  private playBot(): void {
    const s = this.s
    const id = this.bot.findScout(s, s.turn)
    if (id === null) return this.finishTurn(this.bot.findMapTurn(s, s.turn))
    scout(s, id)
    this.d.botLeft = s.scouts && s.closed.length ? 0.7 : 1 + this.rng()
  }

  private finishTurn(move: MapMove | null): void {
    const s = this.s
    const person = !this.d.bots[s.turn]
    if (move) applyMapMove(s, s.turn, move)
    else passTurn(s)
    if (s.phase === 1) {
      // Whatever the player left hidden is uncovered for them, so every tile opens on time.
      for (let left = scoutable(s, s.turn); left.length; left = scoutable(s, s.turn)) scout(s, left[Math.floor(this.rng() * left.length)])
      s.passes = 0
      s.turn = (s.turn + 1) % s.players.length
    } else endTurn(s, this.d.safeAtStart)
    this.d.mode = 'show'
    this.d.left = person ? 1 : move ? 2.6 : 1
  }
}
