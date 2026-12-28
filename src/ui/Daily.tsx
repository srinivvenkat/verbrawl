import { useEffect, useMemo, useState } from 'react'
import { APP_NAME } from '../engine/config'
import type { Dictionary } from '../engine/dictionary'
import { playerScore, wordScore, type GameState, type Move, type Word } from '../engine/game'
import { newPuzzle, percentOf, playPuzzle, puzzleFor, PUZZLE_MOVES, replayPuzzle, shareText, starsFor } from '../engine/puzzle'
import { addRow, checkDraft, EMPTY, isEmpty, tapOpen, tapOwn, tapRival, toMove, type Draft } from './draft'
import { DailyHowTo } from './HowTo'
import { shareResult } from './invite'
import { list, TileFace, Tray } from './shared'
import { Sheet } from './Sheet'
import { loadDaily, recordDaily, saveDaily } from './storage'

function describe(s: GameState): string {
  const e = s.log.at(-1)
  if (!e) return 'Each move, steal a word or use open letters. There is no clock.'
  if (e.kind === 'steal') return `You stole ${e.stolen!.toUpperCase()} to make ${list(e.made!)}`
  if (e.kind === 'claim') return `You made ${list(e.made!)}`
  return `You discarded ${e.dropped} ${e.dropped === 1 ? 'tile' : 'tiles'}`
}

/** One day's puzzle. Every move is saved, so it can be left and picked up again until the next one arrives. */
export function Daily({ day, dict, leave }: { day: number; dict: Dictionary; leave: () => void }) {
  const puzzle = useMemo(() => puzzleFor(day), [day])
  const [play, setPlay] = useState(() => {
    const saved = loadDaily(day)
    const state = replayPuzzle(puzzle, dict, saved.moves)
    return state ? { state, moves: saved.moves, done: saved.done } : { state: newPuzzle(puzzle), moves: [] as Move[], done: false }
  })
  const [draft, setDraft] = useState<Draft>(EMPTY)
  const [error, setError] = useState('')
  const [help, setHelp] = useState(false)
  const [stopping, setStopping] = useState(false)
  const [answer, setAnswer] = useState(false)
  const [shared, setShared] = useState('')

  const { state: s, done } = play
  const over = done || s.phase === 'over'
  const score = playerScore(s, 0)

  useEffect(() => {
    if (over) recordDaily(day, percentOf(score, puzzle.best))
  }, [over])

  const change = (next: Draft) => {
    setError('')
    setDraft(next)
  }
  const update = (state: GameState, moves: Move[], done: boolean) => {
    saveDaily({ day, moves, done })
    setPlay({ state, moves, done })
    change(EMPTY)
  }
  const placed = new Set(draft.rows.flat())
  const move = toMove(s, draft)
  const verdict = isEmpty(draft) ? null : checkDraft(s, 0, dict, draft)
  const submit = () => {
    const state = structuredClone(s)
    const v = playPuzzle(state, dict, move)
    if (v.ok) update(state, [...play.moves, move], state.phase === 'over')
    else setError(v.reason)
  }
  const finishEarly = () => {
    setStopping(false)
    update(s, play.moves, true)
  }
  const share = async () => {
    try {
      setShared((await shareResult(shareText(APP_NAME, day, s, score, puzzle.best))) === 'copied' ? 'Copied. Paste it to your friends.' : '')
    } catch (e) {
      // Closing the share sheet is not a problem worth mentioning.
      if ((e as Error).name !== 'AbortError') setShared('Sharing did not work here')
    }
  }

  const lastEvent = s.log.at(-1)
  const fresh = new Set(lastEvent?.made ? s.players[0].words.slice(-lastEvent.made.length).map((w) => w.id) : [])
  const chip = (w: Word, player: number) => (
    <button key={w.id} className="chip" aria-pressed={player ? draft.steal?.word === w.id : draft.own.includes(w.id)}
      data-new={(!player && fresh.has(w.id)) || undefined} aria-label={`${w.text}, ${wordScore(s, w)} points`}
      onClick={() => change(player ? tapRival(s, draft, player, w) : tapOwn(s, draft, w))}>
      {w.tiles.map((id, i) => <span key={id} className="tile">{w.text[i].toUpperCase()}</span>)}
    </button>
  )
  const words = (player: number, none: string) => {
    const all = s.players[player].words
    return <div className="words">{all.length ? all.map((w) => chip(w, player)) : <i>{none}</i>}</div>
  }

  const verb = isEmpty(draft) ? 'Play' : { steal: 'Steal', claim: 'Claim', discard: draft.loose.length ? `Discard ${draft.loose.length}` : 'Discard' }[move.kind]
  const hint = error || (verdict && !verdict.ok && placed.size ? verdict.reason : '')
  const percent = percentOf(score, puzzle.best)
  const stars = starsFor(percent)

  return (
    <div className="game" data-world="space">
      <header>
        <b>Daily puzzle {day}</b>
        <span>{over ? 'Finished' : `Move ${s.turnsTaken + 1}/${PUZZLE_MOVES}`}</span>
        <button className="plain small" onClick={() => setHelp(true)}>Help</button>
        <button className="plain small" onClick={leave}>Home</button>
      </header>

      <div className="table">
        <div className="rivals">
          <section className="side" data-p="1" aria-label="Rival's words">
            <h2>Rival <b>{playerScore(s, 1)}</b></h2>
            {words(1, 'You took everything')}
          </section>
        </div>
        <section className="zone" aria-label="Open tiles">
          <p className="status" role="status">{describe(s)}</p>
          <div className="pips" aria-hidden="true">
            {Array.from({ length: PUZZLE_MOVES }, (_, i) => <span key={i} data-done={i < s.turnsTaken || undefined} />)}
          </div>
          <div className="open">
            {s.open.map((id) => (
              <button key={id} className="tile" data-used={placed.has(id) || undefined} aria-label={s.tiles[id].letter} aria-pressed={placed.has(id)}
                onClick={() => (draft.steal ? setError('Open tiles cannot be used in a steal') : change(tapOpen(draft, id)))}>
                <TileFace s={s} id={id} />
              </button>
            ))}
            {!s.open.length && <i>No open tiles</i>}
          </div>
        </section>
        <section className="side mine" aria-label="Your words">
          <h2>You <b>{score}</b></h2>
          {words(0, 'Your words will land here')}
        </section>
      </div>

      <footer>
        <Tray s={s} dict={dict} draft={draft} judging onChange={change} onActive={(active) => setDraft({ ...draft, active })} onBlank={() => {}} />
        <p className="hint" role="alert">{hint}</p>
        <div className="actions">
          <button className="plain" disabled={isEmpty(draft)} onClick={() => change(EMPTY)}>Clear</button>
          <button className="plain" disabled={!draft.rows.some((r) => r.length)} onClick={() => change(addRow(draft))}>+ Word</button>
          <button className="plain" onClick={() => setStopping(true)}>Finish</button>
          <button className="go" disabled={isEmpty(draft)} onClick={submit}>{verb}</button>
        </div>
      </footer>

      {over && !answer && (
        <Sheet title={score > puzzle.best ? 'You beat our best!' : score === puzzle.best ? 'You matched our best!' : `${score} points`} actions={
          <>
            <button className="go" onClick={share}>Share result</button>
            <button className="plain" onClick={() => setAnswer(true)}>See our best answer</button>
            <button className="plain" onClick={leave}>Home</button>
          </>
        }>
          <p className="stars" role="img" aria-label={`${stars} of 3 stars`}>{'★'.repeat(stars)}<span>{'★'.repeat(3 - stars)}</span></p>
          <p>You scored {score}. The best we found is {puzzle.best}, so that is {percent}% of it.</p>
          <div className="words">{s.players[0].words.map((w) => <Plain key={w.id} text={w.text} />)}</div>
          <p className="note" role="status">{shared || 'Sharing gives no words away. The next puzzle arrives at midnight.'}</p>
        </Sheet>
      )}
      {over && answer && (
        <Sheet title={`Our best: ${puzzle.best}`} onClose={() => setAnswer(false)} done="Back to your result">
          <p className="note">It uses only common words. There may be an even better one.</p>
          <ol className="steps">
            {puzzle.steps.map((step, i) => {
              const from = [...step.used.map((w) => w.toUpperCase()), ...(step.stolen ? [`their ${step.stolen.toUpperCase()}`] : ['open letters'])]
              return (
                <li key={i}>
                  <span>{from.join(' + ')}</span>
                  <span className="words">{step.made.map((w) => <Plain key={w} text={w} />)}</span>
                </li>
              )
            })}
          </ol>
        </Sheet>
      )}
      {stopping && !over && (
        <Sheet title="Finish now?" actions={
          <>
            <button className="go" onClick={finishEarly}>Finish with {score} points</button>
            <button className="plain" onClick={() => setStopping(false)}>Keep playing</button>
          </>
        }>
          <p>You still have {PUZZLE_MOVES - s.turnsTaken} {PUZZLE_MOVES - s.turnsTaken === 1 ? 'move' : 'moves'}. You only get one try at each day's puzzle.</p>
        </Sheet>
      )}
      {help && <DailyHowTo onClose={() => setHelp(false)} />}
    </div>
  )
}

const Plain = ({ text }: { text: string }) => (
  <span className="chip" role="img" aria-label={text}>{[...text].map((l, i) => <span key={i} className="tile">{l.toUpperCase()}</span>)}</span>
)
