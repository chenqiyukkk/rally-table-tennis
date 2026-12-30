// CAPTURE=1 writes two optional review sheets. Build in memory, never touch rally.js.
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { build } from 'esbuild'
import { chromium } from 'playwright-core'

const bundle = await build({
  entryPoints: ['tests/equipment-grip.js'],
  bundle: true,
  loader: { '.glb': 'binary' },
  write: false,
})
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
try {
  const page = await browser.newPage()
  page.on('pageerror', e => console.error(e))
  await page.setContent('<!doctype html><html lang="zh-CN"><body></body></html>')
  const style = process.argv.includes('--anime') ? 'anime' : process.argv.includes('--cel') ? 'cel' : 'classic'
  const cel = style !== 'classic'
  if (cel) await page.evaluate(mode => { document.documentElement.dataset.renderStyle = mode }, style)
  await page.addScriptTag({ content: bundle.outputFiles[0].text })
  if (cel) await page.waitForSelector('html[data-xiaolan="ready"]', { state: 'attached', timeout: 8000 })
  await page.waitForSelector('html[data-athlete="stick"][data-opponent="stick"]', { state: 'attached' })
  const { runs, screens } = await page.evaluate(capture => window.verifyEquipmentGrip(capture), !!process.env.CAPTURE)
  if (screens) {
    const destination = process.env.CAPTURE_DIR || tmpdir()
    await mkdir(destination, { recursive: true })
    for (const [key, url] of Object.entries(screens)) {
      const path = join(destination, 'equipment-grip-' + key + '.png')
      await writeFile(path, Buffer.from(url.split(',')[1], 'base64'))
      console.log(path)
    }
  }
  const rallies = runs.filter(r => !r.label.includes('/'))
  for (const key of ['impact', 'wristError', 'jump', 'turn', 'forward', 'tip']) {
    const rows = key === 'tip' || key === 'forward' ? rallies : runs
    const sign = key === 'tip' || key === 'forward' ? 1 : -1
    const worst = rows.toSorted((a, b) => sign * (a[key] - b[key]))[0]
    console.log(key, worst[key], worst.id, worst.label, worst[key + 'At'] ?? '')
  }
  assert.ok(rallies.some(r => r.id === 'liuge' && r.label === '直板反手攻'))
  assert.ok(new Set(runs.map(r => r.id)).size >= 9)
  for (const r of runs) {
    assert.ok(r.front && r.impact < 1e-4 && r.wristError < 1e-4, JSON.stringify(r))
    // A heavy underspin service opens the blade almost flat.
    assert.ok(r.forward > (r.label.includes('/') ? 0.17 : 0.55) && r.tip > 0.1, JSON.stringify(r))
    if (r.label.includes('/')) continue
    assert.ok(r.jump < 0.11 && r.turn < 0.35, JSON.stringify(r))
    if (r.label === '反手推挡') assert.ok(Math.abs(r.finishRise) < 0.1, JSON.stringify(r))
    if (r.label === '直板反手攻') assert.ok(r.finishRise > 0.14, JSON.stringify(r))
  }
  console.log('Japanese penhold rallies and serves:', rallies.length, runs.length - rallies.length)
} finally {
  await browser.close()
}
