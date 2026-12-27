import { BUILD_SECONDS, FLIP_SECONDS, MAP_ROUNDS, MAP_TURN_SECONDS, TURN_SECONDS } from '../engine/config'
import { Sheet } from './Sheet'

const Mini = ({ word }: { word: string }) => (
  <span className="chip" role="img" aria-label={word}>{[...word].map((l, i) => <span key={i} className="tile">{l}</span>)}</span>
)

const Common = () => (
  <>
      <h3>Scoring</h3>
      <p>Add up a word's letter values and multiply by its length, so long words are worth far more. The blank scores nothing.</p>
      <h3>Which words count</h3>
      <p>At least 3 letters. No names, plurals or verb forms such as CATS, WALKED or RUNNING. RUNNER and UNDO are fine.</p>
      <p className="note">Words: ENABLE, public domain. Plurals and verb forms: AGID, © 2000–2016 Kevin Atkinson. How common a word is: SCOWL, © 2000–2016 Kevin Atkinson. Each is used under its free licence.</p>
  </>
)

export function HowTo({ onClose }: { onClose: () => void }) {
  return (
    <Sheet title="Hyper space" onClose={onClose}>
      <p>Everything floats within reach. Take any open letter, and later steal from anyone.</p>
      <h3>Phase 1: claim</h3>
      <p>A tile turns over every {FLIP_SECONDS} seconds. Spot a word, tap Claim, and finish it within {BUILD_SECONDS} seconds. Miss it and you sit out two flips.</p>
      <p>You can also mix open tiles with words you already have. Every tile you own must stay in a word.</p>
      <p className="example"><Mini word="CAT" /> + <Mini word="R" /> = <Mini word="CART" /></p>
      <h3>Phase 2: steal</h3>
      <p>Take turns, {TURN_SECONDS} seconds each. Make one move or pass.</p>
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

export function MapHowTo({ onClose }: { onClose: () => void }) {
  return (
    <Sheet title="Flat Earth" onClose={onClose}>
      <p>Letters lie face down on a map. You start in a corner with four letters of your own. The hexes you hold are your land.</p>
      <h3>Your turn</h3>
      <p>You have {MAP_TURN_SECONDS} seconds. First, uncover up to two hexes next to your land. Sea hides a vowel and mountains hide a consonant. Then make one move, or pass.</p>
      <ul>
        <li><b>Make a word</b> from your starting letters, your own words and open letters that touch your land. Every hex in the word becomes yours.</li>
        <li><b>Steal</b> a rival's whole word if any of its hexes touches your land. Mix it with your own letters. An anagram alone does not count.</li>
        <li><b>Let go</b> of letters by leaving them out when you rebuild your words. They stay open on the map.</li>
      </ul>
      <p className="example"><Mini word="CAT" /> + <Mini word="R" /> = <Mini word="CART" /></p>
      <h3>Safe words</h3>
      <p>The word that uses the starred hex in your corner is your capital. It can never be stolen. A word made by stealing is safe until its owner has had another turn.</p>
      <h3>The North Pole</h3>
      <p>The blank tile in the middle can be any letter, for whoever gets there first.</p>
      <h3>The end</h3>
      <p>The game lasts {MAP_ROUNDS} rounds. It ends sooner if everyone passes without uncovering anything.</p>
      <Common />
    </Sheet>
  )
}
