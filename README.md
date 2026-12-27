# Verbrawl

A word game: claim letter tiles, build words, then steal everyone else's. Play solo against the computer, or live with up to five friends.

```
npm install
npm run dev      # play locally
npm test         # rules and full computer-played games
npm run build    # one self-contained page: dist/index.html
npm run words    # rebuild the dictionary after editing data/*.txt
```

There are two worlds. In Hyper space, tiles float in the open: race to claim them, then steal from anyone. In Flat Earth, tiles lie on a hex map: uncover it, make words from letters that touch your land, and steal from neighbours. Flat Earth is solo only for now.

- `src/engine/map.ts`, `mapai.ts`, `mapmatch.ts`: Flat Earth's rules, computer opponents and game loop. `src/ui/MapBoard.tsx` and `MapView.tsx` draw it.
- `src/engine`: rules, dictionary, computer opponents and the solo game loop. No screen code, so a server can reuse it.
- `src/net`: friends games. The host's phone runs the game (`room.ts`) and the others connect to it (`guest.ts`). `peer.ts` finds phones through PeerJS's free matchmaking service.
- `src/ui`: the screens.
- `src/engine/config.ts`: the game's name, timers, tile counts and letter values.
- `src/engine/ai.ts`: `SKILLS` sets how strong each difficulty is.
- `data/allow.txt`: words such as LEFT and BUILDING that stay legal although they look like verb forms or plurals.
- `data/bot-skip.txt`: words people may play but computer opponents never do.

Friends games need the page to be opened directly over https. They are hidden when the page sits inside another site's frame, because connections between phones are blocked there.

Word data: ENABLE (public domain), AGID (`data/AGID-README.txt`) and SCOWL (`data/SCOWL-COPYRIGHT.txt`).
