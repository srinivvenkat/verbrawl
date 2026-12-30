# Verbrawl

A word game: claim letter tiles, build words, then steal everyone else's. Play solo against the computer, or live with up to five friends.

```
npm install
npm run dev      # play locally
npm test         # rules and full computer-played games
npm run build    # one self-contained page: dist/index.html
npm run android  # the Android app (see below)
npm run words    # rebuild the dictionary after editing data/*.txt
npm run puzzles  # add more daily puzzles
```

There are two worlds. In Hyper space, tiles float in the open: race to claim them, then steal from anyone. In Flat Earth, tiles lie on a hex map: uncover it, make words from letters that touch your land, and steal from neighbours. Flat Earth is solo only for now.

Either world can be played as Timed or Zen. Zen has no time limits: Hyper space's Phase 1 is played in turns too (one tile turns over per turn, and it ends once every tile is open and everyone passes), and the game waits for each move or pass. It is the `zen` flag in the rules.

The daily puzzle gives everyone the same small Hyper space board and five Phase 2 moves, against a rival who never moves. The day changes at midnight on the player's own clock, and puzzle 1 was on 27 December 2026.

- `src/engine/puzzle.ts`: the puzzle's rules, stars and shared result. `src/ui/Daily.tsx` is its screen.
- `src/engine/puzzles.data.ts`: 730 boards made in advance, each with the best answer the solver in `puzzlemaker.ts` found. After the last one they start over. To add more, raise `COUNT` in `scripts/build-puzzles.mjs`. If a dictionary change breaks a best answer, `npm test` says which day.
- `src/engine/map.ts`, `mapai.ts`, `mapmatch.ts`: Flat Earth's rules, computer opponents and game loop. `src/ui/MapBoard.tsx` and `MapView.tsx` draw it.
- `src/engine`: rules, dictionary, computer opponents and the solo game loop. No screen code, so a server can reuse it.
- `src/net`: friends games. The host's phone runs the game (`room.ts`) and the others connect to it (`guest.ts`). `peer.ts` finds phones through PeerJS's free matchmaking service.
- `src/ui`: the screens.
- `src/engine/config.ts`: the game's name, letter values, and the standard settings (`SPACE` and `FLAT`) that players can change under Controls. `length.ts` works out the longest a game can take.
- `src/engine/ai.ts`: `SKILLS` sets how strong each difficulty is.
- `data/allow.txt`: words such as LEFT and BUILDING that stay legal although they look like verb forms or plurals.
- `data/bot-skip.txt`: words people may play but computer opponents never do.

Friends games need the page to be opened directly over https. They are hidden when the page sits inside another site's frame, because connections between phones are blocked there.

## Android app

`android/` wraps the same page in an app with Capacitor. The page is inside the app, so solo games work offline. Friends join by typing the host's six-character game code; the app only needs the internet to connect the phones.

`npm run android` needs Node 24, a JDK and the Android SDK (`ANDROID_HOME`). Set `VERBRAWL_KEYS` to the folder holding `verbrawl.jks` and `keystore.properties` to get a signed app at `android/app/build/outputs/apk/release/app-release.apk`. Never commit that folder: every update must be signed with the same key. Raise `versionCode` in `android/app/build.gradle` for each release.

## Web version

Play at https://srinivvenkat.github.io/verbrawl/. Every push to `main` runs the tests and publishes `dist/` there (`.github/workflows/pages.yml`). If the address changes, update `WEB_ADDRESS` in `src/ui/invite.ts`, which the Android app uses to share links as well as codes. On iPhones, Share > Add to Home Screen installs it.

Word data: ENABLE (public domain), AGID (`data/AGID-README.txt`) and SCOWL (`data/SCOWL-COPYRIGHT.txt`).
