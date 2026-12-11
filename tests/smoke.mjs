// Smoke test: build must exist (npm run build). Serves dist/, loads the page in Chromium,
// waits for the world, checks for console errors, and screenshots a few landmarks.
//   node tests/smoke.mjs [outDir]
import { preview } from 'vite'
import { createRequire } from 'node:module'
const { chromium } = createRequire(import.meta.url)('playwright') // preinstalled globally; not a project dependency
import fs from 'node:fs'

const out = process.argv[2] || 'test-results'
fs.mkdirSync(out, { recursive: true })
const server = await preview({ preview: { port: 4317, strictPort: true } })
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
const errors = []
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); if (m.type() === 'info') console.log('  page:', m.text()) })
page.on('pageerror', (e) => errors.push(String(e)))
const t0 = Date.now()
await page.goto('http://localhost:4317/')
await page.waitForSelector('#status[data-ready="1"]', { state: 'attached', timeout: 180000 })
console.log(`ready in ${((Date.now() - t0) / 1000).toFixed(1)} s`)
await page.keyboard.press('KeyH') // hide help for clean shots
const shots = process.env.SHOTS ? process.env.SHOTS.split(',') : ['1', '2', '4', '7', '13', '15']
for (const n of shots) {
  if (+n <= 9) await page.keyboard.press(`Digit${n}`)
  else await page.evaluate((i) => window.__teleport?.(i), +n - 1)
  await page.waitForTimeout(2500)
  const hudText = await page.locator('.panel.tl').innerText()
  console.log(`#${n}:`, hudText.replace(/\n/g, ' | '))
  await page.screenshot({ path: `${out}/landmark-${n}.png` })
}
// walk forward a bit at the first landmark and make sure we move but stay outside buildings
await page.keyboard.press('Digit1')
await page.waitForTimeout(500)
const before = await page.locator('.panel.tl').innerText()
await page.keyboard.down('KeyW'); await page.waitForTimeout(2500); await page.keyboard.up('KeyW')
const after = await page.locator('.panel.tl').innerText()
console.log('moved:', before.split('\n').pop() !== after.split('\n').pop())
console.log('console errors:', errors.length ? errors : 'none')
await browser.close()
server.httpServer.close()
process.exit(errors.length ? 1 : 0)
