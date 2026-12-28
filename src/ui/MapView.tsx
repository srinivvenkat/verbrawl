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
  /** hidden: still face down · open: uncovered and free · home: a starting letter · word: part of a word */
  kind: 'hidden' | 'open' | 'home' | 'word'
  /** What the face shows. A rival's starting letter shows nothing. */
  letter: string
  label: string
  /** The player could use this hex now, or on their next turn. Everything else is dimmed. */
  ready?: boolean
  /** Worth pointing at: a hex to uncover, a word to steal, or a word being looked at. */
  ring?: boolean
  /** Placed in the word being spelled. */
  used?: boolean
  /** The letter is taken, by a word on the map or the one being spelled. Free letters are solid. */
  hollow?: boolean
}

/** Closed padlock, 10 units wide, centred on 0,0. Marks words that cannot be stolen. */
export const LOCK = 'M-3.6 -.6h7.2v5.2h-7.2ZM-2.2 -.6v-1.6a2.2 2.2 0 0 1 4.4 0v1.6h-1.3v-1.6a.9 .9 0 0 0 -1.8 0v1.6Z'
const SEA = 'M-5 -1.5q1.25 -2 2.5 0t2.5 0t2.5 0t2.5 0M-5 2.5q1.25 -2 2.5 0t2.5 0t2.5 0t2.5 0'
const HILLS = 'M-5.5 3.5L-1.5 -3.5L1 1L2.5 -1L5.5 3.5Z'

/** What the marks mean, always in view under the map: the letters, then the terrain in Phase 1 or the locks in Phase 2. */
export function Key({ phase, spare }: {
  phase: MapState['phase']
  /** Whether the player still has starting letters that are not in a word. */
  spare: boolean
}) {
  const back = (name: string, d: string, text: string) => (
    <span>
      <svg className="hex" data-back={name} data-ready viewBox="-9 -10 18 20" aria-hidden="true"><polygon className="face" points={FACE} /><path className="mark" d={d} /></svg>
      {text}
    </span>
  )
  const letter = (look: { 'data-ready'?: true; 'data-hollow'?: true; 'data-p'?: number }, text: string) => (
    <span>
      <svg className="hex" data-kind="open" {...look} viewBox="-9 -10 18 20" aria-hidden="true"><polygon className="face" points={FACE} /><text className="letter" y="4">A</text></svg>
      {text}
    </span>
  )
  return (
    <p className="key">
      {letter({ 'data-ready': true }, 'Free to use')}
      {spare && letter({ 'data-ready': true, 'data-p': 0 }, 'Your unused letter')}
      {letter({ 'data-ready': true, 'data-hollow': true, 'data-p': 0 }, 'Already in a word')}
      {letter({}, 'Too far away')}
      {phase === 1
        ? <>{back('sea', SEA, 'Hidden vowel')}{back('land', HILLS, 'Hidden consonant')}</>
        : <>
            <span><svg className="hex" viewBox="-9 -10 18 20" aria-hidden="true"><polygon className="face" points={FACE} /><polygon className="ring" points={RING} /></svg>You can steal it</span>
            <span><svg className="lock" viewBox="-5 -5 10 10" aria-hidden="true"><path d={LOCK} /></svg>Can't be stolen</span>
          </>}
    </p>
  )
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
            data-used={k.used || undefined} data-ready={k.ready || undefined} data-hollow={k.hollow || undefined} data-ring={k.ring || undefined}
            onClick={() => onTap(id)}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onTap(id) } }}>
            <polygon className="face" points={FACE} />
            {k.ring && <polygon className="ring" points={RING} />}
            {k.kind === 'hidden' ? k.ready && <path className="mark" d={sea ? SEA : HILLS} />
              : k.letter ? <text className="letter" y="4">{k.letter.toUpperCase()}</text>
              : k.owner === null && <text className="any" y="1.8">ANY</text>}
          </g>
        )
      })}
    </svg>
  )
}
