// Render the actual offline mesh, shaders and skeleton. No game state hooks.
import { chromium } from 'playwright-core'
import { build } from 'esbuild'
import assert from 'node:assert/strict'

const bundle = await build({
  entryPoints: ['tests/poses.js'],
  bundle: true,
  loader: { '.glb': 'binary' },
  write: false,
})
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 856 } })
  page.on('pageerror', (e) => console.error(e))
  await page.setContent(
    '<!doctype html><html lang="zh-CN"><body style="margin:0;background:#101c2c"></body></html>',
  )
  await page.addScriptTag({ content: bundle.outputFiles[0].text })
  await page.waitForSelector('html[data-athlete="stick"][data-opponent="stick"]', {
    state: 'attached',
    timeout: 8000,
  })
  const report = await page.evaluate(() => window.verifyAthletes())
  console.log(report)
  assert.equal(report.strikes, 60)
  assert.ok(report.contactError < 0.0001)
  assert.ok(report.wristError < 0.0001)
  assert.ok(report.footError < 0.0001)
  assert.ok(report.maxArmLength < 0.59)
  assert.ok(report.readyError < 0.01)
  if (process.env.CAPTURE) await page.screenshot({ path: 'assets/stroke-preview.jpg', quality: 94 })
  const serves = await page.evaluate(() => window.verifyServes())
  console.log('Serve combinations checked:', serves.length)
  assert.equal(serves.length, 32)
  if (process.env.CAPTURE)
    await page.screenshot({ path: 'assets/serve-preview.jpg', fullPage: true, quality: 92 })
  for (const r of serves) {
    if (r.kind === 0) assert.ok(r.sideways > 0.99 && r.returned > 0.9, JSON.stringify(r))
    assert.ok(r.contact < 0.0001)
    assert.ok(r.bend < 90 && r.jump < 90 && r.length < 580, JSON.stringify(r))
    assert.ok(r.top < 0 ? r.normalY > 0.85 : r.normalY < -0.19)
  }
} finally {
  await browser.close()
}
