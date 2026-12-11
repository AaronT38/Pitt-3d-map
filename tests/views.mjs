// Screenshot arbitrary viewpoints given in local metres: node tests/views.mjs outDir views.json
// views.json: [{name, x, z, lookX, lookZ, alt?, pitch?, mode?}]
import { preview } from 'vite'
import { createRequire } from 'node:module'
import fs from 'node:fs'
const { chromium } = createRequire(import.meta.url)('playwright')
const [out, viewsFile] = process.argv.slice(2)
const views = JSON.parse(fs.readFileSync(viewsFile))
const meta = JSON.parse(fs.readFileSync('public/data/meta.json'))
const o = meta.origin
fs.mkdirSync(out, { recursive: true })
const server = await preview({ preview: { port: 4318, strictPort: true } })
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
await page.goto('http://localhost:4318/')
await page.waitForSelector('#status[data-ready="1"]', { state: 'attached', timeout: 180000 })
await page.keyboard.press('KeyH')
for (const v of views) {
  const heading = (Math.atan2(v.lookX - v.x, -(v.lookZ - v.z)) * 180) / Math.PI
  const l = { name: v.name, lon: o.lon + v.x / o.mPerDegLon, lat: o.lat - v.z / o.mPerDegLat, heading, pitch: v.pitch || 0, mode: v.mode || (v.alt ? 'drone' : 'walk'), alt: v.alt }
  await page.evaluate((l) => window.__goto(l), l)
  await page.waitForTimeout(1500)
  await page.screenshot({ path: `${out}/${v.name}.png` })
}
console.log('errors:', errors.length ? errors : 'none')
await browser.close(); server.httpServer.close()
