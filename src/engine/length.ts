import { phase1Seconds, ROUNDS, SCOUTS, type FlatRules, type SpaceRules } from './config'

/** The break between phases, if nobody ends it early. */
const BREAK = 20

/** The longest a Hyper space game can take, in seconds, when people use every timer to the end. */
export function longestSpace(r: SpaceRules, people: number, bots: number): number {
  const rounds = ROUNDS[people + bots]
  // Someone may claim just before Phase 1 stops. A computer opponent takes up to 5 seconds, plus 3 to read its move.
  return phase1Seconds(r) + r.build + 2 + BREAK + rounds * (people * (r.turn + (people > 1 ? 3 : 1.2)) + bots * 8)
}

/** The same for Flat Earth. */
export function longestFlat(r: FlatRules, people: number, bots: number): number {
  const players = people + bots
  const hidden = 3 * r.radius * (r.radius + 1) - 4 * players
  const exploring = Math.ceil(hidden / SCOUTS / players)
  return exploring * (people * (r.explore + 1) + bots * 6.2) + BREAK + ROUNDS[players] * (people * (r.turn + 1) + bots * 3.5)
}
