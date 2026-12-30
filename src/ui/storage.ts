import { FLAT, SPACE, type FlatRules, type SpaceRules } from '../engine/config'
import { playerScore, wordScore, type GameState } from '../engine/game'
import type { Move } from '../engine/game'
import type { MapSave } from '../engine/mapmatch'
import type { MatchSave } from '../engine/match'
import type { RoomSave } from '../net/room'
import type { Level } from '../engine/ai'

/** space: Hyper space, steal from anywhere · flat: Flat Earth, played on a map */
export type World = 'space' | 'flat'
export interface Setup { level: Level; rivals: number; world: World; space: SpaceRules; flat: FlatRules; zen: boolean }
export interface Stats { played: number; won: number; best: number; bestWord: string; bestWordScore: number }

// The keys do not contain the game's name, so renaming it keeps saved games.
const read = <T,>(key: string, or: T): T => {
  try {
    return (JSON.parse(localStorage.getItem('wordgame.' + key) ?? 'null') as T) ?? or
  } catch {
    return or
  }
}
const write = (key: string, value: unknown) => {
  try {
    if (value === null) localStorage.removeItem('wordgame.' + key)
    else localStorage.setItem('wordgame.' + key, JSON.stringify(value))
  } catch {
    /* Private browsing: the game still works, it just is not remembered. */
  }
}

/** Zen games are kept and counted apart from timed ones. */
const slot = (key: string, zen: boolean) => (zen ? key + '-zen' : key)
export const loadGame = (zen: boolean) => read<MatchSave | null>(slot('solo', zen), null)
export const saveGame = (g: MatchSave | null, zen: boolean) => write(slot('solo', zen), g)
export const loadSetup = () => ({ level: 'medium', rivals: 2, world: 'flat', space: SPACE, flat: FLAT, zen: false, ...read<Partial<Setup>>('setup', {}) }) as Setup
export const saveSetup = (s: Setup) => write('setup', s)
/** Games from before Flat Earth had two phases cannot be picked up again. */
export const loadMap = (zen: boolean) => {
  const saved = read<MapSave | null>(slot('flat', zen), null)
  return saved?.version === 2 ? saved : null
}
export const saveMap = (g: MapSave | null, zen: boolean) => write(slot('flat', zen), g)

// Hyper space keeps the key from before there were two worlds.
const statsKey = (world: World, zen: boolean) => slot(world === 'space' ? 'stats' : 'stats-flat', zen)
export const loadStats = (world: World, zen: boolean) => read<Stats>(statsKey(world, zen), { played: 0, won: 0, best: 0, bestWord: '', bestWordScore: 0 })

/** Adds a finished game to the player's record. */
export function recordGame(s: GameState, me: number, world: World, zen: boolean): void {
  const st = loadStats(world, zen)
  const top = [...s.players[me].words].sort((a, b) => wordScore(s, b) - wordScore(s, a))[0]
  if (top && wordScore(s, top) > st.bestWordScore) Object.assign(st, { bestWord: top.text, bestWordScore: wordScore(s, top) })
  write(statsKey(world, zen), {
    ...st, played: st.played + 1, won: st.won + (s.winners.includes(me) ? 1 : 0), best: Math.max(st.best, playerScore(s, me)),
  })
}

export interface DailySave { day: number; moves: Move[]; done: boolean }
export interface DailyStats { played: number; streak: number; bestStreak: number; bestPercent: number; last: number }

/** The moves played on one day's puzzle. Only the latest day is kept. */
export function loadDaily(day: number): DailySave {
  const saved = read<DailySave | null>('daily', null)
  return saved?.day === day ? saved : { day, moves: [], done: false }
}
export const saveDaily = (d: DailySave) => write('daily', d)

const loadDailyStats = () => read<DailyStats>('stats-daily', { played: 0, streak: 0, bestStreak: 0, bestPercent: 0, last: 0 })
/** The record as of today: a missed day ends the streak. */
export function dailyStats(day: number): DailyStats {
  const st = loadDailyStats()
  return st.last >= day - 1 ? st : { ...st, streak: 0 }
}
/** Counts a finished puzzle, once. */
export function recordDaily(day: number, percent: number): void {
  const st = dailyStats(day)
  if (st.last >= day) return
  const streak = st.streak + 1
  write('stats-daily', { played: st.played + 1, streak, bestStreak: Math.max(st.bestStreak, streak), bestPercent: Math.max(st.bestPercent, percent), last: day })
}

export const loadName = () => read<string>('name', '')
export const saveName = (n: string) => write('name', n)
export const loadRoom = () => read<RoomSave | null>('room', null)
export const saveRoom = (r: RoomSave | null) => write('room', r)

/** Lets a phone back into its own seat after a reload. Only the host ever sees it. */
export function seatToken(): string {
  let token = read<string>('seat', '')
  if (token.length < 8) {
    token = Array.from(crypto.getRandomValues(new Uint32Array(4)), (n) => n.toString(36)).join('')
    write('seat', token)
  }
  return token
}
