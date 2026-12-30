// Exercise the rendered match skin, including the compact LOD used at lower resolutions.
import { chromium } from 'playwright-core'
import { build } from 'esbuild'
import assert from 'node:assert/strict'

const bundle = await build({
  entryPoints: ['tests/xiaolan-poses.js'],
  bundle: true,
  loader: { '.glb': 'binary' },
  write: false,
})
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
try {
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.setContent('<!doctype html><body></body>')
  if (process.argv.includes('--anime'))
    await page.evaluate(() => {
      document.documentElement.dataset.renderStyle = 'anime'
    })
  await page.addScriptTag({ content: bundle.outputFiles[0].text })
  await page.waitForSelector('html[data-athlete=stick][data-opponent=stick][data-xiaolan=ready]', {
    state: 'attached',
  })
  const ready = await page.evaluate(() => window.checkReady())
  console.table(
    ready.map((r) =>
      Object.fromEntries(
        Object.entries(r).map(([k, x]) => [k, typeof x === 'number' ? Math.round(10 * x) / 10 : x]),
      ),
    ),
  )
  for (const r of ready) {
    assert.ok(r.guard < 10 && r.read < 13, 'rubber lies flat while waiting for input')
    assert.ok(r.serve < 16, 'rubber lies flat before the service draw')
    assert.ok(r.lean < 22 && r.neck < 13, 'head projects beyond the receiving stance')
    assert.ok(r.hookLean < 33 && r.serviceNeck < 16, 'hunched service setup')
  }
  const build = await page.evaluate(() => window.checkBuild())
  console.table(build)
  for (const s of build) {
    assert.ok(s.near >= 333 && s.far <= 345, 'shoulder span (mm)')
    assert.ok(s.guard < 1 && s.axis < 9, 'quadriceps no longer centred on the hip-knee axis')
    assert.ok(s.hookWrist < 32, 'hook toss wrist broke from the forearm')
    assert.ok(s.tracking > 0.12 && s.blink > 0.8 && s.smile > 0.4, 'incomplete expressions')
  }
  const reports = await page.evaluate(() => window.checkXiaoLan())
  console.table(reports)
  const hands = await page.evaluate(() => window.checkHands())
  console.table(hands)
  for (const h of hands) {
    assert.equal(h.boundaries, 0, 'open surface in the hand')
    assert.equal(h.detached, 0, 'disconnected fingers')
    assert.ok(h.first && h.toss && h.swapped && h.restored && h.release > 0.8)
  }
  assert.equal(reports.length, 4)
  assert.deepEqual(errors, [])
  for (const r of reports) {
    assert.equal(r.poses, 1192)
    assert.ok(r.headError < 0.01, 'head diverged from the visible centre (mm)')
    assert.ok(r.chinError < 1, 'the jaw stretched while turning (mm)')
    assert.ok(r.narrowest > 0.65, 'the neck collapsed inside the collar')
    assert.ok(r.longest < 2.6, 'the neck skin was pulled away from the chest')
  }
} finally {
  await browser.close()
}
