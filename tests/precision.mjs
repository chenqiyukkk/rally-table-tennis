// Play the shipped bundle using only its controls, including a nine-ball
// record, retry, daily route and return to manually configured practice.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { mkdir } from 'node:fs/promises'

const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
const url = new URL('../index.html', import.meta.url).href
const errors = []
const destination = process.env.RALLY_SCREENSHOTS
if (destination) await mkdir(destination, { recursive: true })
try {
  for (const [width, height, touch] of [
    [390, 844, true],
    [844, 390, true],
    [320, 568, true],
    [568, 320, true],
    [1280, 720, false],
  ]) {
    const page = await browser.newPage({
      viewport: { width, height },
      isMobile: touch,
      hasTouch: touch,
      reducedMotion: 'reduce',
    })
    page.setDefaultTimeout(10000)
    page.on('pageerror', (e) => errors.push(e.message))
    const click = (selector) => page.click(selector)
    const shot = async (tag) => {
      if (destination)
        await page.screenshot({
          path: destination + '/precision-' + width + '-' + tag + '.png',
          animations: 'disabled',
        })
    }
    await page.goto(url + (touch ? '?touch=1' : ''))
    await click('#homeCamp')
    await page.fill('#campCount', '0')
    const tab = '#campModes [data-value="precision"]'
    assert.equal(await page.isVisible(tab), true)
    await click(tab)
    assert.equal(await page.locator('#precisionGrid > *').count(), 9)
    assert.equal(await page.isDisabled('#campCount'), true)
    assert.match(await page.innerText('#campSummary'), /九宫|9 球/)
    await click('#precisionCourses [data-value="daily"]')
    const daily = await page.innerText('#precisionGrid')
    assert.match(await page.innerText('#precisionBest'), /今日/)
    await click('#precisionCourses [data-value="tour"]')
    const check = await page.evaluate(() => {
      const menu = document.querySelector('#campMenu')
      const nodes = [...menu.querySelectorAll('button')].filter((el) => el.clientWidth)
      return {
        widthOK: menu.scrollWidth <= menu.clientWidth + 1,
        labels: nodes.filter((b) => b.scrollWidth > b.clientWidth + 1).map((b) => b.innerText),
      }
    })
    assert.deepEqual(check, { widthOK: true, labels: [] }, String(width))
    await shot('menu')
    if (touch) {
      await click('#precisionCourses [data-value="daily"]')
      assert.equal(daily, await page.innerText('#precisionGrid'))
      await click('#campStart')
      await page.waitForSelector('#campBoard')
      await page.waitForSelector('#touchStick')
      assert.equal(await page.innerText('#touchStep'), '落点瞄准')
      const stick = await page.locator('#touchStick').boundingBox()
      const knob = await page.locator('#touchThumb').boundingBox()
      assert.ok(
        knob.width > stick.width * 0.4 && knob.height > stick.height * 0.4,
        'the aiming pad must have a visible thumb',
      )
      await page.touchscreen.tap(stick.x + stick.width * 0.86, stick.y + stick.height * 0.5)
      const shifted = () => page.locator('#touchThumb').evaluate((el) => el.style.transform)
      assert.match(await shifted(), /translate\([1-9]/, 'release should retain the selected corner')
      await shot('play')
      if (width === 390) {
        const session = await page.context().newCDPSession(page)
        await session.send('Input.dispatchTouchEvent', {
          type: 'touchStart',
          touchPoints: [{ x: width * 0.77, y: height * 0.38, id: 1 }],
        })
        await page.waitForTimeout(390)
        await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
        await page.waitForSelector('#toast')
        assert.match(await page.innerText('#pointReason'), /右/)
        await page.waitForSelector('#servePanel')
        assert.equal(await shifted(), '', 'fresh serve clears pad aim')
      }
      await page.tap('#campEdit')
      await click('#campModes [data-value="machine"]')
      assert.equal(await page.isEnabled('#campCount'), true)
      await page.close()
      continue
    }
    await click('#campStart')
    await page.waitForSelector('#campBoard')
    assert.match(await page.innerText('#campTask'), /中半长/)
    await shot('play')
    for (let i = 1; i <= 9; i++) {
      await page.waitForSelector('#servePanel')
      await page.keyboard.press('r')
      await page.keyboard.press('Space')
      await page.keyboard.press('f')
      await page.waitForFunction((n) => document.getElementById('campProgress').textContent === n + ' / 9', i)
      await page.waitForSelector('#toast')
      if (i === 1) {
        assert.match(await page.innerText('#outcome'), /靶心/)
        await shot('core')
      }
    }
    await page.waitForSelector('#campResult[open]')
    await shot('results')
    assert.match(await page.innerText('#precisionRecord'), /新纪录/)
    assert.equal(await page.locator('#precisionShots > *').count(), 9)
    assert.equal(await page.locator('#campScatter circle').count(), 9)
    const box = await page.locator('#campScatter').boundingBox()
    assert.ok(box.height > box.width * 0.85 && box.height < box.width, 'render the entire table chart')
    assert.equal(await page.innerText('#campExtra'), '310')
    await click('#campAgain')
    await page.waitForSelector('#servePanel')
    assert.match(await page.innerText('#campRecord'), /^0 分/)
    await page.keyboard.press('t')
    assert.match(await page.innerText('#precisionBest'), /310/)
    await page.reload()
    await click('#homeCamp')
    await click(tab)
    assert.match(await page.innerText('#precisionBest'), /310/)
    await click('#campModes [data-value="serve"]')
    await page.fill('#campCount', '1')
    await click('#campStart')
    await page.waitForSelector('#servePanel')
    await page.keyboard.press('Space')
    await page.waitForSelector('#campResult[open]')
    assert.ok(await page.isHidden('#precisionRecord'))
    assert.equal(await page.locator('#campScatter circle').count(), 0)
    await page.close()
  }
  assert.deepEqual(errors, [])
  console.log('Nine-ball circuit, score and scatter plot, best, retry and daily mobile layouts passed.')
} finally {
  await browser.close()
}
