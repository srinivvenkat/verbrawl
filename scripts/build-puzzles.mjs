// Builds src/engine/puzzles.data.ts: one daily puzzle a line, with the best answer the solver found.
// Puzzles already in the file are kept, so days that people have played never change: raise COUNT to add more.
// To start afresh, empty the file first. Takes a few minutes, on every core.
import { fork } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import { createServer } from 'vite'

const COUNT = 730
const root = new URL('..', import.meta.url).pathname
const file = root + 'src/engine/puzzles.data.ts'

if (process.send) {
  const vite = await createServer({ root, appType: 'custom', logLevel: 'error', server: { middlewareMode: true, ws: false, hmr: false, watch: null } })
  const load = (name) => vite.ssrLoadModule(`/src/engine/${name}.ts`)
  const { makePuzzle } = await load('puzzlemaker')
  const { packPuzzle } = await load('puzzle')
  const dict = await (await load('dictionary')).loadDictionary()
  const lex = new (await load('lexicon')).Lexicon(dict)
  process.on('message', (day) => {
    let puzzle = null
    for (let seed = day * 1000; !puzzle; seed++) puzzle = makePuzzle(seed, dict, lex)
    process.send({ day, line: packPuzzle(puzzle) })
  })
  process.send({})
} else {
  const lines = fs.readFileSync(file, 'utf8').match(/`([^`]*)`/)[1].split('\n').filter(Boolean)
  let next = lines.length
  let left = COUNT - next
  const save = () => fs.writeFileSync(file, `// Made by scripts/build-puzzles.mjs. Do not edit.\nexport const PUZZLES = \`${lines.join('\n')}\`\n`)
  for (let i = 0; i < os.availableParallelism(); i++) {
    const worker = fork(new URL(import.meta.url).pathname)
    worker.on('message', ({ day, line }) => {
      if (line) {
        lines[day - 1] = line
        if (--left % 50 === 0) console.log(`${left} to go`)
        if (!left) save()
      }
      if (next < COUNT) worker.send(++next)
      else worker.disconnect()
    })
    worker.on('exit', (code) => {
      if (code) process.exit(code)
    })
  }
}
