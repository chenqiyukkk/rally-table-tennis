import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'

const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
try {
  const page = await browser.newPage({ viewport: { width: 1080, height: 720 } })
  const errors = []
  page.on('pageerror', (e) => {
    errors.push(e.message)
    console.log(e)
  })
  page.setDefaultTimeout(6000)
  // Step the real game in 50 ms frames so mouse input does not depend on GPU speed.
  await page.addInitScript(() => {
    const callbacks = []
    window.requestAnimationFrame = (cb) => callbacks.push(cb)
    window.step = (n) => {
      window.now ??= performance.now() + 200
      while (n--) {
        window.now += 1000 / 20
        callbacks.splice(0).forEach((f) => f(window.now))
      }
    }
  })
  const step = (n) => page.evaluate((n) => window.step(n), n)
  const text = (s) => page.locator(s).textContent()
  const click = (s) => page.locator(s).click()
  const down = (button) => page.mouse.down({ button })
  const up = (button) => page.mouse.up({ button })
  await page.goto(new URL('../index.html', import.meta.url).href)
  await page.locator('html[data-athlete="stick"][data-opponent="stick"]').waitFor({ state: 'attached' })
  await click('#homeCharacters')
  await click('[data-profile=waixie]')
  await step(2)
  assert.ok(await page.locator('#skillList kbd').isHidden())
  assert.equal(await text('#skillList .passive b'), '高额韧性')
  await click('#useCharacter')
  await click('#homeCamp')
  await click('#campAlternate')
  await click('#campSpeed [data-value="0"]')
  await click('#campInterval [data-value="0"]')
  await page.locator('#campCount').fill('2')
  await click('#campStart')
  await page.evaluate(() => {
    Math.random = () => 0.5
  })
  await page.mouse.move(540, 360)
  await step(1)
  for (const [i, wrong, right, hand] of [
    [1, 'right', 'left', '正手'],
    [2, 'left', 'right', '反手'],
  ]) {
    await page.keyboard.press('Space')
    await step(6)
    assert.ok((await text('#campTask')).includes(i === 1 ? '右长' : '左长'))
    await down(wrong)
    await step(5)
    const power = parseInt(await text('#percent'))
    assert.ok((await text('#powerText')).includes(i === 1 ? '反手' : '正手'))
    assert.ok(power > 30)
    if (i === 2) {
      await up(wrong)
      await step(2)
    }
    await down(right)
    if (i === 1) await up(wrong)
    await step(1)
    // First switch with both buttons held, then switch after the wrong button is up.
    assert.ok(parseInt(await text('#percent')) >= power)
    assert.ok((await text('#powerText')).includes(hand))
    await step(11)
    await up(right)
    await step(22)
    assert.ok((await text('#pointReason')).includes(hand))
    assert.ok((await text('#campRecord')).includes('上台 ' + i))
    await step(26)
  }
  assert.equal(await text('#campRate'), '100%')
  assert.deepEqual(errors, [])
  console.log('外协 passed both held and released corrections in Chrome. Both returns landed.')
} finally {
  await browser.close()
}
