// Draws every app icon from one tile. Needs a Chromium: CHROME=/path/to/chrome node scripts/make-icons.mjs
import fs from 'node:fs'
import { chromium } from 'playwright-core'

const root = new URL('..', import.meta.url).pathname
const font = fs.readFileSync(root + 'node_modules/@fontsource/lilita-one/files/lilita-one-latin-400-normal.woff2').toString('base64')
const rays = Array.from({ length: 12 }, (_, i) => `<path d="M256 256L${256 + 600 * Math.cos((i * Math.PI) / 6)} ${256 + 600 * Math.sin((i * Math.PI) / 6)}L${256 + 600 * Math.cos(((i + 0.5) * Math.PI) / 6)} ${256 + 600 * Math.sin(((i + 0.5) * Math.PI) / 6)}z" fill="#3150d4"/>`).join('')
const tile = `<g transform="rotate(-7 256 256)"><rect x="126" y="134" width="260" height="270" rx="44" fill="#101b63"/><rect x="126" y="112" width="260" height="270" rx="44" fill="#d9a94a"/><rect x="126" y="112" width="260" height="246" rx="44" fill="#fff0c9"/><text x="256" y="312" font-family="T" font-size="220" text-anchor="middle" fill="#17103d">V</text></g>`
const back = `<rect width="512" height="512" fill="#2440b8"/>${rays}`
const zoom = (k, inner) => `<g transform="translate(256 256) scale(${k}) translate(-256 -256)">${inner}</g>`

const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--no-sandbox'] })
const page = await browser.newPage()
async function draw(file, size, inner, clip = '') {
  await page.setViewportSize({ width: size, height: size })
  await page.setContent(`<style>@font-face{font-family:T;src:url(data:font/woff2;base64,${font})}body{margin:0}svg{display:block}</style><svg viewBox="0 0 512 512" width="${size}" height="${size}"><clipPath id="c">${clip || '<rect width="512" height="512"/>'}</clipPath><g clip-path="url(#c)">${inner}</g></svg>`)
  await page.evaluate(() => document.fonts.load('20px T').then(() => document.fonts.ready))
  fs.mkdirSync(file.replace(/[^/]+$/, ''), { recursive: true })
  await page.screenshot({ path: file, omitBackground: true })
}
const round = '<circle cx="256" cy="256" r="256"/>'
const soft = '<rect width="512" height="512" rx="110"/>'
await draw(root + 'public/icon-192.png', 192, back + zoom(1.25, tile))
await draw(root + 'public/icon-512.png', 512, back + zoom(1.25, tile))
await draw(root + 'public/icon-maskable-512.png', 512, back + tile)
const res = root + 'android/app/src/main/res/'
for (const [name, k] of [['mdpi', 1], ['hdpi', 1.5], ['xhdpi', 2], ['xxhdpi', 3], ['xxxhdpi', 4]]) {
  await draw(`${res}mipmap-${name}/ic_launcher.png`, 48 * k, back + zoom(1.25, tile), soft)
  await draw(`${res}mipmap-${name}/ic_launcher_round.png`, 48 * k, back + zoom(1.15, tile), round)
  await draw(`${res}mipmap-${name}/ic_launcher_foreground.png`, 108 * k, zoom(0.95, tile))
}
await browser.close()
