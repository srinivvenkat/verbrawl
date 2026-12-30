import { PUZZLE_MOVES } from '../engine/puzzle'
import { ROUNDS, type FlatRules, type SpaceRules } from '../engine/config'
import { Sheet } from './Sheet'

const Mini = ({ word }: { word: string }) => (
  <span className="chip" role="img" aria-label={word}>{[...word].map((l, i) => <span key={i} className="tile">{l}</span>)}</span>
)

const Common = ({ blank = true }: { blank?: boolean }) => (
  <>
      <h3>Scoring</h3>
      <p>Add up a word's letter values and multiply by its length, so long words are worth far more.{blank && ' The blank scores nothing.'}</p>
      <h3>Which words count</h3>
      <p>At least 3 letters. No names, plurals or verb forms such as CATS, WALKED or RUNNING. RUNNER and UNDO are fine.</p>
      <p className="note">Words: ENABLE, public domain. Plurals and verb forms: AGID, © 2000–2016 Kevin Atkinson. How common a word is: SCOWL, © 2000–2016 Kevin Atkinson. Each is used under its free licence.</p>
  </>
)

export function HowTo({ rules, onClose }: { rules: SpaceRules; onClose: () => void }) {
  return (
    <Sheet title="Hyper space" onClose={onClose}>
      <p>Everything floats within reach. Take any open letter, and later steal from anyone.</p>
      <h3>Phase 1: claim</h3>
      {rules.zen
        ? <p>Take turns with no time limits. One tile turns over at the start of each turn. Then claim a word or pass. Once every tile is open, Phase 1 ends when everyone passes.</p>
        : <p>A tile turns over every {rules.flip} seconds. Spot a word, tap Claim, and finish it within {rules.build} seconds. Miss it and you sit out two flips.</p>}
      <p>You can also mix open tiles with words you already have. Every tile you own must stay in a word.</p>
      <p className="example"><Mini word="CAT" /> + <Mini word="R" /> = <Mini word="CART" /></p>
      <h3>Phase 2: steal</h3>
      <p>Take turns{rules.zen ? '' : `, ${rules.turn} seconds each`}. Make one move or pass.</p>
      <ul>
        <li><b>Steal</b> a rival's whole word by combining it with your own tiles.</li>
        <li><b>Claim</b> open tiles, as in Phase 1.</li>
        <li><b>Discard</b> tiles you no longer want.</li>
      </ul>
      <p className="example"><Mini word="BARN" /> + their <Mini word="CAT" /> = <Mini word="CART" /> <Mini word="BAN" /></p>
      <p>Turning their CAT into ACT does not count. The letters have to mix with yours. A word made by stealing is safe until its owner has had another turn.</p>
      <h3>Building a word</h3>
      <p>Tap one of your words to loosen its letters, then tap letters in the order you want. Tap a placed letter to take it back. Use “+ Word” to spell a second word.</p>
      <Common />
    </Sheet>
  )
}

export function DailyHowTo({ onClose }: { onClose: () => void }) {
  return (
    <Sheet title="Daily puzzle" onClose={onClose}>
      <p>Everyone gets the same board each day. Score as much as you can in {PUZZLE_MOVES} moves. There is no clock, your rival never moves, and a move cannot be undone.</p>
      <h3>Your moves</h3>
      <ul>
        <li><b>Steal</b> one of the rival's words by combining it with your own.</li>
        <li><b>Claim</b> open letters, alone or mixed into your words.</li>
        <li><b>Discard</b> letters you no longer want by leaving them out.</li>
      </ul>
      <p className="example"><Mini word="BARN" /> + their <Mini word="CAT" /> = <Mini word="CART" /> <Mini word="BAN" /></p>
      <p>Every other letter must end up in a word. Turning their CAT into ACT does not count, because the letters have to mix with yours.</p>
      <h3>Building a word</h3>
      <p>Tap words to loosen their letters, then tap letters in the order you want. Use “+ Word” to spell a second word.</p>
      <h3>Stars</h3>
      <p>Your score is compared with the best answer our solver found. Two stars take 45% of it, and three take 65%.</p>
      <Common blank={false} />
    </Sheet>
  )
}

export function MapHowTo({ rules, onClose }: { rules: FlatRules; onClose: () => void }) {
  return (
    <Sheet title="Flat Earth" onClose={onClose}>
      <p>Letters lie face down on a map. You start in a corner with four letters of your own. The hexes you hold are your land.</p>
      <h3>Phase 1: explore</h3>
      <p>Take turns{rules.zen ? ' with no time limits' : `, ${rules.explore} seconds each`}. Uncover two hexes next to your land, then make one move or pass. Blue hides a vowel and green hides a consonant.</p>
      <p><b>Make a word</b> from your starting letters, your own words and open letters that touch your land. Every hex in the word becomes yours.</p>
      <p>Nobody can steal yet. Phase 1 ends when every hex is uncovered. Any hex you don't pick {rules.zen ? 'before you play or pass' : 'in time'} is picked for you.</p>
      <h3>Phase 2: steal</h3>
      <p>Whoever has the fewest words goes first. There are {ROUNDS[2]} rounds with two players, {ROUNDS[3]} with three and {ROUNDS[4]} with four. {rules.zen ? 'Each turn, make' : `You have ${rules.turn} seconds a turn to make`} one move or pass.</p>
      <ul>
        <li><b>Steal</b> a rival's whole word if any of its hexes touches your land. Mix it with your own letters. An anagram alone does not count.</li>
        <li><b>Make a word</b>, as in Phase 1.</li>
        <li><b>Let go</b> of letters by leaving them out when you rebuild your words. They stay open on the map.</li>
      </ul>
      <p className="example"><Mini word="BARN" /> + their <Mini word="CAT" /> = <Mini word="CART" /> <Mini word="BAN" /></p>
      <h3>Reading the map</h3>
      <p>A solid letter is free, and a hollow letter is already in a word. You can only use free letters that touch your land: those are bright, and the ones too far away are grey.</p>
      <p>A solid letter in your own colour is a starting letter you haven't used yet. Only you can use it, and nobody can steal it.</p>
      <p>To use the hollow letters of your own word again, tap the word. They turn solid until you place them.</p>
      <p>An outline marks what to tap next: hexes to uncover in Phase 1, words you can steal in Phase 2.</p>
      <h3>Locked words</h3>
      <p>A padlock means a word cannot be stolen. The word that uses your corner hex is your capital, and it is always locked. A word made by stealing is safe until its owner has had another turn.</p>
      <h3>The North Pole</h3>
      <p>The blank tile in the middle can be any letter, for whoever gets there first.</p>
      <Common />
    </Sheet>
  )
}
