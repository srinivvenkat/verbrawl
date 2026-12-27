import { tileValue } from '../engine/game'
import { grid, isVowel, type MapState } from '../engine/map'

const SIZE = 10
const W = Math.sqrt(3) * SIZE
const hexPoints = (size: number) =>
  Array.from({ length: 6 }, (_, i) => {
    const a = (Math.PI / 3) * i + Math.PI / 6
    return `${(size * Math.cos(a)).toFixed(2)},${(size * Math.sin(a)).toFixed(2)}`
  }).join(' ')
const FACE = hexPoints(SIZE * 0.93)
const RING = hexPoints(SIZE * 0.84)
const ICE = hexPoints(SIZE * 1.3)

export interface HexLook {
  /** Whose land it is, or null for no man's land. */
  owner: number | null
  /** hidden: still face down · open: free to take · far: open but out of reach · home: a starting letter · word: part of a word */
  kind: 'hidden' | 'open' | 'far' | 'home' | 'word'
  /** What the face shows. A rival's starting letter is '?'. */
  letter: string
  label: string
  capital?: boolean
  safe?: boolean
  used?: boolean
  lit?: boolean
  scout?: boolean
}

/** The Flat Earth map: a sheet of hexes inside a wall of ice. */
export function MapView({ s, looks, onTap }: { s: MapState; looks: HexLook[]; onTap: (id: number) => void }) {
  const { hexes } = grid(s.radius)
  const at = hexes.map(({ q, r }) => ({ x: W * (q + r / 2), y: 1.5 * SIZE * r }))
  const w = W * (2 * s.radius + 1) + 8
  const h = SIZE * (3 * s.radius + 2) + 11
  return (
    <svg className="map" viewBox={`${-w / 2} ${-h / 2 + 1} ${w} ${h}`} role="group" aria-label="Map">
      <g className="ice-under">{at.map((p, i) => <polygon key={i} points={ICE} transform={`translate(${p.x} ${p.y + 3})`} />)}</g>
      <g className="ice">{at.map((p, i) => <polygon key={i} points={ICE} transform={`translate(${p.x} ${p.y})`} />)}</g>
      {looks.map((k, id) => {
        const tile = s.tiles[id]
        const sea = isVowel(tile.letter)
        return (
          <g key={id} className="hex" transform={`translate(${at[id].x} ${at[id].y})`} role="button" tabIndex={0} aria-label={k.label}
            data-kind={k.kind} data-p={k.owner ?? undefined} data-back={k.kind === 'hidden' ? (sea ? 'sea' : 'land') : undefined}
            data-used={k.used || undefined} data-lit={k.lit || undefined} data-safe={k.safe || undefined} data-scout={k.scout || undefined}
            onClick={() => onTap(id)}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onTap(id) } }}>
            <polygon className="face" points={FACE} />
            {(k.lit || k.safe || k.scout || k.kind === 'home') && <polygon className="ring" points={RING} />}
            {k.kind === 'hidden'
              ? <path className="mark" d={sea ? 'M-5 -1.5q1.25 -2 2.5 0t2.5 0t2.5 0t2.5 0M-5 2.5q1.25 -2 2.5 0t2.5 0t2.5 0t2.5 0' : 'M-5.5 3.5L-1.5 -3.5L1 1L2.5 -1L5.5 3.5Z'} />
              : <>
                  {k.letter ? <text className="letter" y="3.6">{k.letter.toUpperCase()}</text> : <text className="any" y="1.8">ANY</text>}
                  {k.letter !== '?' && tile.letter && <text className="value" x="5.4" y="5.4">{tileValue(tile)}</text>}
                </>}
            {k.capital && <path className="star" transform="translate(0 -6.6)" d="M0 -2.1L.62 -.75L2 -.65L.95 .3L1.25 1.7L0 .95L-1.25 1.7L-.95 .3L-2 -.65L-.62 -.75Z" />}
          </g>
        )
      })}
    </svg>
  )
}
