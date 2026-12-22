import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'

const entry = new URL(process.env.RALLY_TEST_URL || '../index.html', import.meta.url)

// Advance the animation clock explicitly to exercise the real keyboard and mouse
// listeners at a reproducible instant, regardless of GPU scheduling.
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e))
  await page.addInitScript(() => {
    const callbacks = []
    const start = AudioBufferSourceNode.prototype.start
    window.contacts = []
    AudioBufferSourceNode.prototype.start = function (...args) {
      const samples = this.buffer.getChannelData(0)
      window.contacts.push(samples.some((s) => Math.abs(s) > 0.1) ? this.buffer : null)
      return start.apply(this, args)
    }
    window.requestAnimationFrame = (cb) => callbacks.push(cb)
    window.step = (n) => {
      window.now ??= performance.now() + 200
      while (n--) {
        window.now += 1000 / 15
        callbacks.splice(0).forEach((f) => f(window.now))
      }
    }
  })
  page.on('console', (m) => {
    if (m.type() === 'error') console.error(m.location().url, m.text())
  })
  await page.goto(entry.href)
  await page.waitForSelector('html[data-athlete="stick"][data-opponent="stick"]', {
    state: 'attached',
    timeout: 6000,
  })
  // Wait for GLTFLoader to allocate unique texture and geometry UUIDs first.
  await page.evaluate(() => {
    Math.random = () => 0.46
  })
  const step = (n) => page.evaluate((n) => window.step(n), n)
  const text = (id) => page.locator('#' + id).innerText()
  const key = (k) => page.keyboard.press(k)
  const checkLock = async (expected) => {
    await page
      .waitForFunction(
        (expected) =>
          (document.pointerLockElement === document.getElementById('court')) === expected &&
          document.getElementById('reticle').hidden !== expected,
        expected,
        { polling: 25, timeout: 3000 },
      )
      .catch(async (err) => {
        throw Error((await text('pointerHint')) + ' ' + err)
      })
    if (expected) {
      const dot = await page.locator('#reticle').boundingBox()
      assert.equal(dot.x + dot.width / 2, 640)
      assert.equal(dot.y + dot.height / 2, 360)
    }
  }
  await page.locator('#homeSolo').click()
  await page.locator('[data-athlete-id="fan"]').click()
  assert.equal(await page.locator('#myAthlete').textContent(), '小橙')
  await page.locator('[data-athlete-id="ma"]').click()
  assert.equal(await page.locator('#myAthlete').textContent(), '小蓝')
  await page.locator('#soloPractice').click()
  await step(1)
  const until = async (fn, n = 45) => {
    for (let i = 0; i < n; i++) {
      if (await fn()) return
      await step(1)
    }
    throw Error(await page.locator('body').innerText())
  }
  const shot = async (n) => (await text('shot')).startsWith(n + ' 拍')
  const capture = async (name) => {
    if (process.env.CAPTURE) await page.screenshot({ path: name + '.jpg', quality: 86 })
  }
  assert.equal(await text('kind'), '侧身发球')
  assert.ok((await page.locator('#scoreboard').boundingBox()).x < 80)
  assert.ok((await page.locator('nav').boundingBox()).y < 80)
  await capture('stance')
  await page.mouse.click(360, 250)
  await checkLock(true)
  await page.keyboard.down('Alt')
  await checkLock(false)
  await page.locator('#next').click()
  await step(1)
  assert.equal(await text('kind'), '反手发球')
  await page.locator('#prev').click()
  await page.keyboard.up('Alt')
  await checkLock(true)
  await page.evaluate(() => window.dispatchEvent(new Event('blur')))
  await checkLock(false)
  for (const name of ['反手发球', '勾手发球', '砍式发球', '侧身发球', '反手发球']) {
    await key('e')
    await step(1)
    assert.equal(await text('kind'), name)
    if (name === '反手发球') await capture('back')
  }
  await key('v')
  await step(1)
  assert.match(await text('view'), /第一人称/)
  await page.mouse.move(640, 360)
  await page.keyboard.down('Space')
  await checkLock(true)
  await step(9)
  assert.ok(parseInt(await text('percent')) > 50)
  assert.match(await text('stage'), /引拍/)
  await page.keyboard.up('Space')
  await step(9)
  await capture('high')
  await page.mouse.down({ button: 'right' })
  await until(async () => (await text('stage')) === '现在松开')
  await capture('window')
  await page.mouse.move(640, 425)
  await page.mouse.move(640, 178)
  await page.mouse.up({ button: 'right' })
  await step(1)
  assert.ok(await shot(1))
  assert.ok(await page.locator('#spinMonitor').isVisible())
  assert.match(await text('liveSpeed'), /转\/秒/)
  await capture('impact')
  assert.match(await text('hint'), /上旋/)
  await key('Escape')
  await checkLock(false)
  assert.ok(await page.locator('#menu').isVisible())
  assert.equal(await text('sensitivityValue'), '25%')
  await page.locator('#sensitivity').press('ArrowLeft')
  assert.equal(await text('sensitivityValue'), '20%')
  await capture('settings')
  await page.locator('#swapMotion').check()
  assert.ok(await page.locator('#swapMotion').isChecked())
  assert.equal(await text('myAthlete'), '小橙')
  await page.locator('#restart').click()
  await key('q')
  await key('v')
  await page.mouse.move(770, 300)
  await step(4)
  await capture('view')
  await page.mouse.move(640, 360)
  await key('r')
  await key('Space')
  await until(async () => (await text('stage')) === '现在点击击球')
  await step(3)
  await capture('low')
  await page.mouse.click(640, 360)
  await step(1)
  assert.ok(await shot(1))
  await until(() => shot(2))
  await page.mouse.down()
  await until(() => shot(3))
  await page.mouse.up()
  // Two distinct bounce samples and at least one bat sample must play.
  assert.ok(await page.evaluate(() => window.contacts.every(Boolean) && new Set(window.contacts).size >= 3))
  assert.match(await text('hint'), /km\/h/)
  await key('h')
  assert.ok(await page.locator('#guide dd').first().isVisible())
  await page.locator('#difficulty button').first().click()
  await page.locator('#resume').click()
  await checkLock(true)
  // A deep defensive lob may still be airborne after 45 slow frames.
  await until(async () => Number(await text('me')) + Number(await text('them')) > 0, 90)
  assert.equal(Number(await text('me')) + Number(await text('them')), 1)
  // Complete the second point with an unhit toss to rotate service to the AI.
  await until(async () => await page.locator('#start').isVisible())
  await key('Space')
  await step(45)
  await until(async () => (await page.locator('#start').isVisible()) && (await text('action')) === '准备接发')
  await key('Space')
  await step(4)
  assert.ok(await page.locator('#readServe').isVisible())
  assert.match(await text('spinSpeed'), /转/)
  // Local CPU serves use the full-screen receiving camera. The inset
  // is reserved for online opponents, whose clock cannot be slowed.
  assert.equal(await page.locator('#court canvas').getAttribute('data-view'), 'receive')
  assert.ok(await page.locator('#closeup').isHidden())
  await capture('receive')
  await key('d')
  await key('d')
  await step(2)
  assert.equal(await text('movement'), '交叉步')
  await key('Escape')
  await page.locator('#restart').click()
  await step(1)
  await key('Space')
  await step(1)
  await page.mouse.click(630, 367)
  await step(1)
  assert.match(await text('stage'), /已预击/)
  await until(() => shot(1))
  await page.reload()
  await page.locator('#homeSolo').click()
  await page.locator('#soloPractice').click()
  await key('Escape')
  assert.equal(await text('sensitivityValue'), '20%')
  await page.locator('#sensitivity').press('Home')
  assert.equal(await text('sensitivityValue'), '0%')
  await page.reload()
  await page.locator('#homeSolo').click()
  await page.locator('#soloPractice').click()
  await step(1)
  const start = await page.locator('#start').boundingBox()
  await page.mouse.move(start.x + 10, start.y + 10)
  await page.mouse.down()
  await checkLock(true)
  await step(3)
  await page.mouse.up()
  await step(1)
  assert.match(await text('stage'), /上升中/)
  await page.keyboard.down('Alt')
  await checkLock(false)
  await page.mouse.click(640, 360)
  await page.keyboard.up('Alt')
  await checkLock(true)
  await step(1)
  assert.doesNotMatch(await text('stage'), /已预击/)
  await page.evaluate(() => window.dispatchEvent(new Event('blur')))
  await checkLock(false)
  assert.ok(await page.locator('#menu').isVisible())
  await page.reload()
  await page.locator('#homeSolo').click()
  await page.locator('#soloPractice').click()
  await page.evaluate(() => {
    document.getElementById('court').requestPointerLock = () => Promise.reject(new Error('denied'))
  })
  await key('Space')
  await step(1)
  assert.match(await text('pointerHint'), /普通鼠标模式/)
  await page.mouse.click(640, 360)
  await step(1)
  assert.match(await text('stage'), /已预击/)
  await page.goto(new URL('compare.html', entry).href)
  await page.waitForSelector('html[data-athlete="stick"][data-opponent="stick"]', { state: 'attached' })
  await step(2)
  await page.locator('#hit').click()
  assert.match(await text('phase'), /触球/)
  await page.locator('#prev').click()
  assert.match(await text('phase'), /发力/)
  await page.locator('#markers').click()
  assert.equal(await page.locator('#markers').getAttribute('aria-pressed'),'true')
  await page.locator('[data-step="0"]').click()
  assert.match(await text('phase'), /引拍/)
  await page.locator('#hit').click()
  await page.locator('#prev').click()
  await page.locator('#next').click()
  await page.locator('#time').press('Home')
  for (let i = 0; i < 5; i++) await page.locator('#next').click()
  await capture('compare')
  await page.locator('[data-mode="banana"]').click()
  await page.locator('[data-step="0"]').click()
  assert.match(await text('phase'), /架肘引拍/)
  assert.equal(await page.locator('#angle').inputValue(), '48')
  await page.locator('#hit').click()
  assert.match(await text('phase'), /触球/)
  await page.locator('#prev').click()
  assert.match(await text('phase'), /拧转/)
  await page.locator('[data-mode="dive"]').click()
  await page.locator('[data-step="3"]').click()
  assert.match(await text('phase'), /撑地/)
  await page.locator('[data-step="turn"]').click()
  assert.match(await text('phase'), /转身/)
  await page.locator('[data-step="4"]').click()
  assert.match(await text('phase'), /起身/)
  await page.locator('[data-mode="back"]').click()
  await page.locator('#angle').selectOption('0')
  await page.locator('#hit').click()
  await capture('comparison-back')
  const court = await page.locator('#court').boundingBox()
  await page.mouse.move(court.x + 140, court.y + 100)
  await page.mouse.down()
  await page.mouse.move(court.x + 280, court.y + 100, { steps: 4 })
  await page.mouse.up()
  assert.equal(await page.locator('#angle').inputValue(), 'custom')
  await page.locator('#speed').selectOption('.125')
  await page.locator('[data-mode="serve"]').click()
  await page.locator('#hit').click()
  await page.locator('#play').click()
  await step(10)
  assert.match(await text('phase'), /随挥/)
  assert.deepEqual(errors, [])
  console.log(
    'Chrome checks passed for %s including serves, pointer lock, rally, scoring and motion comparison.',
    entry.href,
  )
} finally {
  await browser.close()
}
