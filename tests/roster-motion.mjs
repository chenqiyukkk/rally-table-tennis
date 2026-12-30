import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { build } from 'esbuild'

const { outputFiles } = await build({
  entryPoints: ['tests/roster-poses.js'],
  bundle: true,
  loader: { '.glb': 'binary' },
  write: false,
})
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
try {
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addScriptTag({ content: outputFiles[0].text })
  await page.waitForSelector('html[data-athlete][data-opponent][data-xiaolan="ready"]', { state: 'attached' })
  const report = await page.evaluate(() => window.rosterMotion())
  assert.deepEqual(errors, [])
  const columns = [
    'span',
    'minimum',
    'guard',
    'read',
    'held',
    'neck',
    'hook',
    'wrist',
    'impact',
    'arm',
    'sleeve',
    'delta',
  ]
  const byPlayer = {}
  for (const r of report) {
    const row = (byPlayer[r.id] ??= {})
    for (const key of columns)
      row[key] =
        Math.round(
          100 *
            (key === 'minimum' ? Math.min(row[key] ?? Infinity, r[key]) : Math.max(row[key] ?? 0, r[key])),
        ) / 100
  }
  console.table(byPlayer)
  console.log(
    'Total sampled frames',
    report.reduce((s, r) => s + r.frames, 0),
  )
  assert.equal(report.length, 48)
  for (const r of report) {
    const frame = JSON.stringify(r)
    assert.ok(r.span <= 345 && r.minimum >= 333, 'Unfitted shoulders ' + frame)
    assert.ok(r.guard < 10 && r.read < 13 && r.held < 16, 'Guard or service grip ' + frame)
    assert.ok(r.neck < 13, 'Neck beyond shoulder line ' + frame)
    assert.ok(r.hook < 32, 'Hook free wrist ' + frame)
    assert.ok(r.wrist < 0.1 && r.impact < 0.1, 'Grip or ball lost ' + frame)
    assert.ok(r.sleeve < 0.1, 'Skin and joints detached ' + frame)
    assert.ok(r.delta < 0.1, 'Joint motion differs from XiaoLan ' + frame)
    if (r.id === 'gibbon') assert.ok(r.arm > 650, 'Lost long arm reach ' + frame)
  }
} finally {
  await browser.close()
}
