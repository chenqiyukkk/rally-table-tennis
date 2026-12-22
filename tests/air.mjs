import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

// Run a real machine feed and use only the displayed prompt to time the input.
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript(() => {
    const callbacks = []
    window.requestAnimationFrame = (f) => callbacks.push(f)
    window.step = (n) => {
      window.now ??= performance.now() + 100
      while (n--) {
        window.now += 1000 / 20
        callbacks.splice(0).forEach((f) => f(window.now))
      }
    }
  })
  const el = (id) => page.locator('#' + id)
  const step = (n) => page.evaluate((n) => window.step(n), n)
  const key = (k) => page.keyboard.press(k)
  const snap = async (name) => {
    if (process.env.CAPTURE) await page.screenshot({ path: '.deploy/air-' + name + '.jpg', quality: 90 })
  }
  await page.goto(new URL('../index.html', import.meta.url).href)
  await page.locator('html[data-athlete="stick"][data-opponent="stick"]').waitFor({ state: 'attached' })
  await page.evaluate(() => {
    Math.random = () => 0.5
  })
  await el('homeCamp').click()
  for (const [zone, button, label] of [
    [8, 'left', '大力扣杀'],
    [6, 'right', '跳跃反手弧圈'],
  ]) {
    await el('campGrid [data-value="' + zone + '"]').click()
    await el('campSpeed [data-value="3"]').click()
    await el('campInterval [data-value="0"]').click()
    await el('campCount').fill('2')
    await el('campStart').click()
    await step(1)
    assert.ok(await el('smashCue').isHidden())
    await key('Space')
    await step(1)
    assert.equal(await el('smashTitle').textContent(), '扣杀机会')
    await step(21)
    await snap(button + '-wait')
    for (let i = 0; i < 18 && (await el('smashCue').getAttribute('data-phase')) !== 'go'; ++i) await step(1)
    assert.equal(await el('smashTitle').textContent(), '现在起跳')
    assert.match(await el('smashAction').textContent(), button === 'left' ? /左键扣杀/ : /右键弧圈/)
    await snap(button + '-go')
    await step(3)
    await key('Space')
    await page.mouse.click(640, 360, { button })
    await step(4)
    assert.equal(await el('smashTitle').textContent(), '空中击球')
    assert.equal(await el('movement').textContent(), '跳跃')
    await snap(button + '-air')
    for (let i = 0; i < 10 && !(await el('shot').textContent()).includes(label); ++i) await step(1)
    assert.ok((await el('shot').textContent()).includes(label), await el('shot').textContent())
    assert.ok(await el('smashCue').isHidden())
    await snap(button + '-contact')
    await step(13)
    assert.match(await el('campRecord').textContent(), /上台 1/)
    console.log(label, await el('campRecord').textContent())
    await key('t')
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
