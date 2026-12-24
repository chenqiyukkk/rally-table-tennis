import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

const browser = await chromium.launch({
  channel: process.env.RALLY_BROWSER_CHANNEL || 'chrome',
  args: ['--enable-unsafe-swiftshader'],
})
try {
  for (const embedded of [true, false]) {
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, reducedMotion: 'reduce' })
    const errors = []
    page.on('pageerror', e => errors.push(e.message))
    page.setDefaultTimeout(12000)
    // Reproduce a WebView painting dialogs in normal document order.
    if (embedded) await page.addInitScript(() => {
      HTMLDialogElement.prototype.showModal = HTMLDialogElement.prototype.show
    })
    await page.goto(new URL('../index.html', import.meta.url).href)
    const click = id => page.locator('#' + id).click()
    const hud = page.locator('body > header:visible, body > footer:visible, #touchControls:visible, #reticle:visible')
    async function checkHome() {
      await page.locator('#homeMenu[open]').waitFor()
      assert.equal(await hud.count(), 0)
      const blocked = await page.locator('#homeMenu button:visible').evaluateAll(buttons =>
        buttons.filter(button => {
          const r = button.getBoundingClientRect()
          return !button.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
        }).map(button => button.id))
      assert.deepEqual(blocked, [])
    }
    await checkHome()
    if (!embedded && await page.locator('#homeDisplay').isVisible()) {
      await click('homeDisplay')
      await page.waitForFunction(() => !!document.fullscreenElement)
      await checkHome()
      await click('homeDisplay')
      await page.waitForFunction(() => !document.fullscreenElement)
    }
    await click('homeSolo')
    assert.equal(await hud.count(), 0)
    await click('soloCharacters')
    assert.equal(await page.evaluate(() =>
      document.elementFromPoint(innerWidth / 2, innerHeight / 2)?.closest('dialog')?.id), 'characters')
    await click('closeCharacters')
    await click('soloPractice')
    for (const id of ['scoreboard', 'homeButton', 'servePanel', 'force']) {
      assert.ok(await page.locator('#' + id).isVisible(), id)
    }
    await click('homeButton')
    await checkHome()
    await click('homeSettings')
    await click('closeControls')
    await click('homeUpdates')
    await click('acceptUpdate')
    await checkHome()
    assert.deepEqual(errors, [])
    console.log(embedded ? 'Embedded dialog fallback passed' : 'Native menu layers passed')
    await page.close()
  }
} finally {
  await browser.close()
}
