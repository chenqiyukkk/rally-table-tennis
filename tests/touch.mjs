import assert from 'node:assert/strict'
import { setTimeout as delay } from 'node:timers/promises'
import { chromium } from 'playwright-core'

// Use Chrome's actual touch events on the bundled game, advancing the
// simulation independently of GPU speed. No calls into the game internals.
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
try {
  const page = await browser.newPage({
    viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, reducedMotion: 'reduce',
  })
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  page.setDefaultTimeout(15000)
  await page.addInitScript(() => {
    const queue = []
    window.requestAnimationFrame = f => queue.push(f)
    window.step = n => {
      window.now ??= performance.now() + 200
      while (n--) {
        window.now += 50
        queue.splice(0).forEach(f => f(window.now))
      }
    }
  })
  await page.goto(new URL('../index.html', import.meta.url).href)
  await page.waitForSelector('html.touch-play[data-athlete="stick"]', { state: 'attached' })
  await page.evaluate(() => { Math.random = () => 0.5 })
  const session = await page.context().newCDPSession(page)
  const touch = (type, ...touchPoints) => session.send('Input.dispatchTouchEvent', { type, touchPoints })
  const point = async (id, dx = 0, dy = 0, pointer = 1) => {
    const b = await page.locator('#' + id).boundingBox()
    assert.ok(b, id)
    return { id: pointer, x: b.x + b.width / 2 + dx, y: b.y + b.height / 2 + dy }
  }
  const tap = id => page.tap('#' + id)
  const step = (n = 1) => page.evaluate(n => window.step(n), n)
  const sync = () => page.evaluate(() => { window.now = performance.now() })
  const content = id => page.textContent('#' + id)
  const snap = async label => {
    if (process.env.CAPTURE) await page.screenshot({ path: '.deploy/mobile-' + label + '.png' })
  }
  async function checkTargets(ids) {
    const covered = await page.evaluate(ids => ids.filter(id => {
      const el = document.getElementById(id)
      const b = el.getBoundingClientRect()
      return b.width < 30 || b.height < 30 || b.left < 0 || b.top < 0 ||
        b.right > innerWidth || b.bottom > innerHeight ||
        !el.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2))
    }), ids)
    assert.deepEqual(covered, [], JSON.stringify(page.viewportSize()))
  }
  await snap('home')
  await tap('homeSolo')
  await tap('soloPractice')
  await step()
  const common = ['touchStick', 'touchCrouch', 'touchJump', 'touchCenter']
  assert.ok(await page.isVisible('html.swipe-play #touchStick'))
  assert.ok(await page.isHidden('#touchForehand') && await page.isHidden('#touchBackhand'))
  for (const [width, height] of [[390,844], [568,320], [844,390]]) {
    await page.setViewportSize({ width, height })
    await step()
    await checkTargets([...common, 'pause', 'homeButton', 'start'])
    const pad = await point('touchStick')
    assert.ok(pad.x < width / 2 && pad.y > height / 2, 'Stick belongs at bottom left')
  }
  // Starting below the stroke area must not arm a serve when crossing into it.
  await touch('touchStart', { id: 1, x: 610, y: 338 })
  await touch('touchMove', { id: 1, x: 610, y: 166 })
  await delay(420)
  await step()
  assert.ok(await page.isVisible('#start') && await page.isHidden('#timing'))
  await touch('touchEnd')
  // Keep the left thumb moving throughout a one-finger upper-right serve.
  const walking = await point('touchStick', 24)
  const right = { id: 2, x: 610, y: 166 }
  await touch('touchStart', walking, right)
  await step(2)
  assert.equal(await content('movement'), '并步')
  await delay(420)
  await step()
  assert.equal(await content('shot'), '我方发球')
  assert.match(await content('powerText'), /正手/)
  await Promise.all([touch('touchMove', walking, { ...right, y: 92 }), touch('touchEnd')])
  for (let i = 0; i < 48 && await content('shot') === '我方发球'; i++) await step()
  assert.match(await content('shot'), /(正手|侧身)发球.*上旋/)
  assert.equal(await content('movement'), '准备姿势')
  await tap('homeButton')
  await tap('homeSettings')
  await tap('useButtons')
  await tap('closeControls')
  await tap('homeSolo')
  await tap('soloPractice')
  await sync()
  await step()
  const pad = [...common, 'touchForehand', 'touchBackhand']
  for (const [width, height] of [[844,390], [568,320], [320,568], [390,844], [768,1024], [667,375]]) {
    await page.setViewportSize({ width, height })
    await step()
    await checkTargets([...pad, 'pause', 'homeButton', 'view', 'prev', 'next', 'start'])
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width)
  }
  await touch('touchStart', await point('touchStick'), await point('next', 0, 0, 2))
  await touch('touchEnd')
  await step()
  assert.equal(await content('kind'), '反手发球')
  await touch('touchStart', await point('touchCrouch'))
  await step(2)
  assert.equal(await content('movement'), '下蹲')
  await touch('touchCancel')
  await step(8)
  assert.equal(await content('movement'), '准备姿势')
  await touch('touchStart', await point('start'))
  await step(3)
  assert.match(await content('stage'), /松手抛球/)
  await touch('touchCancel')
  await step()
  assert.ok(await page.isVisible('#start'))
  const stick = await point('touchStick', 32), serve = await point('start', 0, 0, 2)
  await touch('touchStart', stick, serve)
  await step(4)
  await touch('touchMove', { ...stick, x: stick.x - 32 }, serve)
  await page.evaluate(() => window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 999 })))
  await step()
  assert.match(await content('stage'), /松手抛球/)
  await snap('charge')
  await touch('touchEnd')
  await step()
  assert.equal(await content('shot'), '我方发球')
  const back = await point('touchBackhand')
  await touch('touchStart', back)
  for (let i = 0; i < 35 && await content('stage') !== '现在松开'; i++) await step()
  assert.equal(await content('stage'), '现在松开')
  await snap('serve')
  await Promise.all([touch('touchMove', { ...back, y: back.y + 42 }), touch('touchEnd')])
  await step()
  assert.match(await content('shot'), /反手发球.*下旋/)
  await snap('rally')
  assert.equal(await page.evaluate(() => !!document.pointerLockElement), false)
  await touch('touchStart', await point('touchStick', -30), await point('pause', 0, 0, 2))
  await touch('touchEnd')
  await tap('resume')
  await sync()
  await step()
  assert.equal(await page.locator('#touchControls .is-pressed').count(), 0)
  await tap('homeButton')
  await page.setViewportSize({ width: 390, height: 844 })
  await tap('homeTutorial')
  await sync()
  await step()
  await checkTargets([...pad, 'lessonMap', 'lessonPrev', 'lessonNext'])
  const origin = await point('touchStick')
  await touch('touchStart', { ...origin, x: origin.x - 36 })
  await touch('touchMove', { ...origin, x: origin.x + 36 })
  await touch('touchEnd')
  await step()
  assert.match(await content('lessonStatus'), /2 \/ 2/)
  await tap('lessonMap')
  await tap('courseList button:nth-child(4)')
  await sync()
  await step()
  await checkTargets([...pad, 'lessonFeed'])
  await tap('lessonFeed')
  await step(16)
  const fore = await point('touchForehand')
  await touch('touchStart', fore)
  await step(5)
  await snap('lesson-live')
  await Promise.all([touch('touchMove', { ...fore, y: fore.y - 58 }), touch('touchEnd')])
  await step(2)
  assert.match(await content('lessonStatus'), /已击球.*弧圈|已击球.*拉下旋/)
  for (let i = 0; i < 10 && await page.isHidden('#lessonFeed'); i++) await step(6)
  assert.match(await content('lessonStatus'), /有效回球/)
  await tap('homeButton')
  await tap('homeCamp')
  await tap('campSpeed [data-value="3"]')
  await tap('campStart')
  await sync()
  await step()
  await tap('start')
  await step(22)
  for (let i = 0; i < 18 && await content('smashTitle') !== '现在起跳'; i++) await step()
  assert.equal(await content('smashTitle'), '现在起跳')
  await step(3)
  await tap('touchJump')
  await tap('touchForehand')
  await step(4)
  assert.equal(await content('movement'), '跳跃')
  await snap('air')
  await step(9)
  assert.match(await content('shot'), /大力扣杀/)
  assert.deepEqual(errors, [])
  console.log('Mobile controls passed: stick + swipe serve, classic controls, multitouch, spin, drills and jump smash.')
} finally {
  await browser.close()
}
