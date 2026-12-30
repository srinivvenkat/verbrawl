import { FLAT, MAP_SEATS, SPACE } from '../engine/config'
import { longestFlat, longestSpace } from '../engine/length'
import { Choice } from './Choice'
import { Sheet } from './Sheet'
import type { Setup } from './storage'

const seconds = (...list: number[]) => list.map((n): [number, string] => [n, `${n} s`])

/** How many computer opponents fit: a small map has no room for more. */
export const mostRivals = (s: Setup) => (s.world === 'flat' ? MAP_SEATS[s.flat.radius] - 1 : 3)
export const rivalsIn = (s: Setup) => Math.min(s.rivals, mostRivals(s))

/** The most time a solo game can take. Most end sooner. */
export const longest = (s: Setup) => {
  if (s.zen) return 'no time limits'
  const time = s.world === 'flat' ? longestFlat(s.flat, 1, rivalsIn(s)) : longestSpace(s.space, 1, rivalsIn(s))
  return `up to ${Math.round(time / 60)} minutes`
}

export function Controls({ setup, onChange, onClose }: { setup: Setup; onChange: (s: Setup) => void; onClose: () => void }) {
  const flat = setup.world === 'flat'
  const { space, flat: map, zen } = setup
  const setSpace = (part: Partial<typeof space>) => onChange({ ...setup, space: { ...space, ...part } })
  const setMap = (part: Partial<typeof map>) => onChange({ ...setup, flat: { ...map, ...part } })
  return (
    <Sheet title={flat ? 'Flat Earth controls' : 'Hyper space controls'} onClose={onClose} done="Done" actions={
      <>
        <p className="length" role="status">With {rivalsIn(setup)} {rivalsIn(setup) === 1 ? 'opponent' : 'opponents'}, {zen ? 'a zen game has' : 'a game takes'} <b>{longest(setup)}</b></p>
        <button className="plain" onClick={() => onChange(flat ? { ...setup, flat: FLAT } : { ...setup, space: SPACE })}>Back to standard</button>
      </>
    }>
      {flat ? (
        <>
          <Choice label="Map size" value={map.radius} options={[[2, 'Small'], [3, 'Medium'], [4, 'Large']]} onPick={(radius) => setMap({ radius })} />
          <p className="note">{{ 2: '19 hexes. Room for one opponent, and you meet early.', 3: '37 hexes. Room for two opponents.', 4: '61 hexes. Room for three opponents, but the hexes are small on a phone.' }[map.radius]}</p>
          {!zen && (
            <>
              <Choice label="Phase 1, time per turn" value={map.explore} options={seconds(20, 30, 45, 60)} onPick={(explore) => setMap({ explore })} />
              <Choice label="Phase 2, time per turn" value={map.turn} options={seconds(20, 30, 45, 60)} onPick={(turn) => setMap({ turn })} />
            </>
          )}
        </>
      ) : (
        <>
          <Choice label="Number of tiles" value={space.tiles} options={[[30, '30'], [50, '50'], [80, '80']]} onPick={(tiles) => setSpace({ tiles })} />
          {!zen && (
            <>
              <Choice label="Time per tile" value={space.flip} options={seconds(3, 5, 8, 12)} onPick={(flip) => setSpace({ flip })} />
              <Choice label="Claim time, to finish your word" value={space.build} options={seconds(10, 15, 20, 30)} onPick={(build) => setSpace({ build })} />
              <Choice label="Phase 2, time per turn" value={space.turn} options={seconds(15, 30, 45, 60)} onPick={(turn) => setSpace({ turn })} />
            </>
          )}
        </>
      )}
      <p className="note">{flat ? 'These apply to your next solo game.' : 'These apply to your next solo game, and to friends games you host.'}</p>
    </Sheet>
  )
}
