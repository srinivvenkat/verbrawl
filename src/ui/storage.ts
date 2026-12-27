import type { SoloSave } from '../engine/solo'
import type { Level } from '../engine/ai'

export interface Setup { level: Level; rivals: number }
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

export const loadGame = () => read<SoloSave | null>('solo', null)
export const saveGame = (g: SoloSave | null) => write('solo', g)
export const loadSetup = () => read<Setup>('setup', { level: 'medium', rivals: 2 })
export const saveSetup = (s: Setup) => write('setup', s)
export const loadStats = () => read<Stats>('stats', { played: 0, won: 0, best: 0, bestWord: '', bestWordScore: 0 })
export const saveStats = (s: Stats) => write('stats', s)
