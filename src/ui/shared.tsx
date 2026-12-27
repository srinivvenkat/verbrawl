import { useState } from 'react'
import type { Dictionary } from '../engine/dictionary'
import { playerScore, tileValue, wordScore, type GameState } from '../engine/game'
import { letterOf, tapLoose, tapPlaced, type Draft } from './draft'
import { Sheet } from './Sheet'
import type { Table } from './table'

/** Pieces that both boards use. */

export const list = (words: string[]) => {
  const up = words.map((w) => w.toUpperCase())
  return up.length < 2 ? up.join('') : `${up.slice(0, -1).join(', ')} and ${up.at(-1)}`
}

export function TileFace({ s, id, blank }: { s: GameState; id: number; blank?: string }) {
  const t = s.tiles[id]
  return (
    <>
      {(t.letter || blank || '').toUpperCase()}
      <small>{t.letter ? tileValue(t) : ''}</small>
    </>
  )
}

/** The letters and words a player is putting together. */
export function Tray({ s, dict, draft, judging, onChange, onActive, onBlank }: {
  s: GameState
  dict: Dictionary
  draft: Draft
  /** Whether to mark each word right or wrong. */
  judging: boolean
  onChange: (d: Draft) => void
  onActive: (row: number) => void
  /** The wild tile needs a letter first. */
  onBlank: (id: number) => void
}) {
  return (
    <div className="tray">
      {draft.loose.length > 0 && (
        <div className="loose" aria-label="Letters to place">
          {draft.loose.map((id) => (
            <button key={id} className="tile" data-blank={!s.tiles[id].letter || undefined} aria-label={`Place ${letterOf(s, id, '') || 'blank'}`} onClick={() => (s.tiles[id].letter ? onChange(tapLoose(draft, id)) : onBlank(id))}>
              <TileFace s={s} id={id} />
            </button>
          ))}
        </div>
      )}
      {draft.rows.map((row, i) => {
        const text = row.map((id) => letterOf(s, id, draft.blank)).join('')
        const good = judging && row.length > 0 ? dict.check(text).ok : null
        return (
          <div key={i} className="row" data-active={(i === draft.active && draft.rows.length > 1) || undefined} data-good={good ?? undefined}
            onClick={() => onActive(i)}>
            {row.map((id) => (
              <button key={id} className="tile" data-blank={!s.tiles[id].letter || undefined} aria-label={`Take back ${letterOf(s, id, draft.blank)}`}
                onClick={(e) => { e.stopPropagation(); onChange({ ...tapPlaced(s, draft, id), active: i }) }}>
                <TileFace s={s} id={id} blank={draft.blank} />
              </button>
            ))}
            {!row.length && <i>{draft.rows.length > 1 ? 'Next word' : 'Tap letters to spell a word'}</i>}
            {good !== null && <em>{good ? '✓' : '✗'}</em>}
          </div>
        )
      })}
    </div>
  )
}

export function PickLetter(p: { onPick: (letter: string) => void; onClose: () => void }) {
  return (
    <Sheet title="Blank tile: pick a letter" onClose={p.onClose}>
      <div className="letters">
        {[...'abcdefghijklmnopqrstuvwxyz'].map((l) => <button key={l} className="tile" onClick={() => p.onPick(l)}>{l.toUpperCase()}</button>)}
      </div>
    </Sheet>
  )
}

export function PauseSheet(p: { table: Pick<Table, 'kind' | 'end' | 'leave'>; hostPaused: boolean; onResume: () => void; onHelp: () => void }) {
  const [quitting, setQuitting] = useState(false)
  const { kind, end, leave } = p.table
  if (quitting)
    return (
      <Sheet title={kind === 'guest' ? 'Leave this game?' : 'End this game?'} actions={
        <>
          <button className="go" onClick={end}>{kind === 'guest' ? 'Leave' : 'End game'}</button>
          <button className="plain" onClick={() => setQuitting(false)}>Keep playing</button>
        </>
      }>
        <p>{kind === 'guest' ? 'You cannot come back to it. The others can keep playing.'
          : kind === 'host' ? 'It ends for everyone, because your phone is running it.' : 'It will not be saved or counted.'}</p>
      </Sheet>
    )
  const waiting = kind === 'guest' && p.hostPaused
  return (
    <Sheet title={kind === 'guest' && !waiting ? 'Menu' : 'Paused'} actions={
      <>
        {!waiting && <button className="go" onClick={p.onResume}>{kind === 'guest' ? 'Back to the game' : 'Resume'}</button>}
        <button className="plain" onClick={p.onHelp}>How to play</button>
        {leave && <button className="plain" onClick={leave}>Save and leave</button>}
        <button className="plain" onClick={() => setQuitting(true)}>{kind === 'guest' ? 'Leave game' : 'End game'}</button>
      </>
    }>
      <p>{waiting ? 'The host has paused the game, or their phone is on another screen.'
        : kind === 'guest' ? 'The game keeps going while this is open.' : kind === 'host' ? 'The game is paused for everyone.' : 'The board is hidden until you resume.'}</p>
    </Sheet>
  )
}

export function Standings({ s, me, best }: { s: GameState; me: number; best?: boolean }) {
  const rows = s.players.map((p) => ({ p, score: playerScore(s, p.id), top: [...p.words].sort((a, b) => wordScore(s, b) - wordScore(s, a))[0] }))
    .sort((a, b) => b.score - a.score)
  const max = Math.max(1, rows[0].score)
  return (
    <ol className="standings">
      {rows.map(({ p, score, top }) => (
        <li key={p.id} data-p={(p.id - me + s.players.length) % s.players.length}>
          <b>{p.id === me ? 'You' : p.name}</b><b>{score}</b>
          <span className="bar"><span style={{ width: `${(score / max) * 100}%` }} /></span>
          <small>{best && top ? `Best word: ${top.text.toUpperCase()}, ${wordScore(s, top)}` : `${p.words.length} ${p.words.length === 1 ? 'word' : 'words'}`}</small>
        </li>
      ))}
    </ol>
  )
}
