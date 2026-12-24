import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { dismissUpdate } from './dismiss-update.mjs'

const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
try {
  const page = await browser.newPage({
    hasTouch: true, isMobile: true, viewport: { width: 844, height: 390 }, reducedMotion: 'reduce',
  })
  const errors = []
  page.on('pageerror', err => errors.push(err.message))
  page.setDefaultTimeout(10000)
  const go = async (savedButtons = false) => {
    await page.goto(new URL(process.env.RALLY_TEST_URL || '../index.html', import.meta.url).href)
    await dismissUpdate(page)
    await page.tap('#homeSettings')
    assert.ok(await page.isVisible('#tiltPane'))
    assert.equal(await page.locator('html.swipe-play').count(), savedButtons ? 0 : 1)
    if (!savedButtons) {
      await page.tap('#editTouch')
      assert.ok(await page.isVisible('[data-control=touchStick]'))
      assert.ok(await page.isHidden(front) && await page.isHidden(rear))
      await page.tap('#editTilt')
      await page.tap('#useButtons')
    }
    await page.tap('#editTouch')
    assert.ok(await page.isVisible('#touchPane'))
    assert.ok(await page.isVisible(front) && await page.isVisible(rear))
  }
  const client = await page.context().newCDPSession(page)
  const drag = async (selector, dx, dy) => {
    const r = await page.locator(selector).boundingBox()
    const x = r.x + r.width / 2, y = r.y + r.height / 2
    const touch = (type, ...touchPoints) => client.send('Input.dispatchTouchEvent', { type, touchPoints })
    await touch('touchStart', { x, y })
    await touch('touchMove', { x: x + dx, y: y + dy })
    await touch('touchEnd')
  }
  const box = async selector => page.locator(selector).evaluate(el => {
    const r = el.getBoundingClientRect()
    return [r.x, r.y, r.width, r.height, Number(getComputedStyle(el).opacity)]
  })
  const front = '[data-control=touchForehand]'
  const rear = '[data-control=touchBackhand]'
  const resize = async (width, height) => {
    await page.setViewportSize({ width, height })
    await page.waitForFunction(([w,h]) => innerWidth === w && innerHeight === h, [width,height])
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
  }
  await go()
  for (const [w,h] of [[320,568],[280,653],[375,667],[390,844],[430,932],[768,1024],[820,1180],
      [1366,1024],[1024,768],[932,430],[812,375],[667,375],[568,320],[510,310],[844,390]]) {
    await resize(w,h)
    const misses = await page.locator('#controlSettings').evaluate(dialog =>
      [...dialog.querySelectorAll('button, input, select')].filter(el => {
        const r = el.getBoundingClientRect()
        if (!r.width || !r.height) return false
        return r.x < 0 || r.y < 0 || r.right > innerWidth || r.bottom > innerHeight ||
          !el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
      }).map(el => el.dataset.control || el.id))
    assert.deepEqual(misses, [], w + '×' + h)
  }
  const orig = await box(front)
  await drag(front, -230, -65)
  assert.equal(await page.inputValue('#layoutTarget'), 'touchForehand')
  await page.fill('#layoutSize', '120')
  await page.fill('#layoutFade', '35')
  const adjusted = await box(front)
  assert.ok(adjusted[0] < orig[0] - 200 && adjusted[2] > orig[2] && adjusted[4] === .65)
  await resize(390,844)
  assert.equal(await page.inputValue('#layoutSize'), '100')
  await drag(rear, -5, -290)
  await page.fill('#layoutFade', '25')
  const portrait = await box(rear)
  assert.ok(portrait[1] < 500 && portrait[4] === .75)
  await resize(844,390)
  assert.deepEqual(await box(front), adjusted)
  await page.tap('#saveLayout')
  await go(true)
  assert.deepEqual(await box(front), adjusted)
  await page.tap('#resetLayout')
  assert.deepEqual(await box(front), orig)
  await page.tap('#closeControls')
  await page.tap('#homeSolo')
  await page.tap('#soloPractice')
  await page.waitForSelector('#touchForehand')
  assert.deepEqual(await box('#touchForehand'), adjusted)
  for (const [w,h] of [[280,653],[320,568],[568,320],[667,375]]) {
    await resize(w,h)
    const [x,,width] = await box('#scoreboard')
    const [left] = await box('#homeButton')
    assert.ok(x + width <= left, 'Score and navigation overlap at ' + w + '×' + h)
  }
  await resize(390,844)
  assert.deepEqual(await box('#touchBackhand'), portrait)
  await page.tap('#pause')
  await page.tap('#pauseSettings')
  await page.tap('#editTouch')
  await page.tap('#resetLayout')
  await page.tap('#saveLayout')
  assert.ok(await page.isVisible('#menu'))
  await page.tap('#resume')
  await page.waitForSelector('#touchBackhand')
  assert.notDeepEqual(await box('#touchBackhand'), portrait)
  await resize(844,390)
  assert.deepEqual(await box('#touchForehand'), adjusted)
  await page.tap('#homeButton')
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('disabled','SecurityError') } })
  })
  await go()
  await page.fill('#layoutFade','50')
  await page.tap('#saveLayout')
  assert.match(await page.textContent('#layoutHint'), /本次游戏已生效/)
  await page.tap('#closeControls')
  assert.deepEqual(errors, [])
  console.log('Touch editor passed: 15 sizes, real drags, size, fade, per-orientation save, reload, discard, reset, private mode.')
} finally { await browser.close() }
