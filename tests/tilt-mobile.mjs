// Real pointer capture and touchscreen events on the offline bundle. Only
// the sensor and render clock are simulated. Long presses use real timers.
import assert from 'node:assert/strict'
import { setTimeout as delay } from 'node:timers/promises'
import { chromium } from 'playwright-core'

const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
try {
  const page = await browser.newPage({
    viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce',
  })
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  page.setDefaultTimeout(15000)
  await page.addInitScript(() => {
    const queue = []
    window.requestAnimationFrame = fn => queue.push(fn)
    window.advance = (frames, sync) => {
      if (sync) window.now = performance.now()
      while (frames--) {
        window.now += 50
        queue.splice(0).forEach(fn => fn(window.now))
      }
    }
    Object.defineProperty(screen.orientation, 'angle', { value: 0 })
    window.access = 'denied'
    window.requests = []
    DeviceOrientationEvent.requestPermission = async () => {
      window.requests.push(navigator.userActivation.isActive)
      return window.access
    }
    window.gamma = 0
    setInterval(() => {
      dispatchEvent(new DeviceOrientationEvent('deviceorientation', { alpha: 0, beta: 35, gamma: window.gamma }))
    }, 30)
  })
  await page.goto(new URL('../index.html', import.meta.url).href)
  await page.waitForSelector('html.touch-play #homeMenu[open]')
  await page.evaluate(() => { Math.random = () => .5 })
  const session = await page.context().newCDPSession(page)
  const touch = (type, ...touchPoints) => session.send('Input.dispatchTouchEvent', { type, touchPoints })
  const begin = (x, y) => touch('touchStart', { id: 1, x, y })
  const flick = (x, y) => Promise.all([touch('touchMove', { id: 1, x, y }), touch('touchEnd')])
  const tap = id => page.tap('#' + id)
  const text = id => page.textContent('#' + id)
  const step = (frames = 1, sync = false) => page.evaluate(([n, reset]) => window.advance(n, reset), [frames, sync])
  const tiltSettings = async () => {
    await tap('pause')
    await tap('pauseSettings')
    await tap('editTilt')
  }
  async function serve(x, y, hand) {
    await begin(x, y)
    await step(2)
    await delay(440)
    await step()
    assert.equal(await text('shot'), '我方发球')
    assert.match(await text('powerText'), hand)
  }
  async function untilContact() {
    await page.evaluate(() => {
      const shot = document.getElementById('shot')
      for (let i = 0; i < 48 && shot.textContent === '我方发球'; i++) window.advance(1)
    })
    return text('shot')
  }

  // Keep a regression for the classic serve shortcut independent of the
  // default upper-screen swipe scheme exercised in touch.mjs.
  await tap('homeSettings')
  await tap('useButtons')
  await tap('closeControls')
  await tap('homeSolo')
  await tap('soloPractice')
  await step(1, true)
  assert.ok(await page.isVisible('#touchStick'))
  await tap('touchForehand')
  await delay(420)
  await step()
  assert.ok(await page.isVisible('#start'), 'A quick tap must cancel the serve timer')
  assert.ok(await page.isHidden('#timing'))
  const back = await page.locator('#touchBackhand').boundingBox()
  await serve(back.x + back.width / 2, back.y + back.height / 2, /反手/)
  assert.match(await untilContact(), /1 拍.*反手发球/)
  await touch('touchEnd')

  await tiltSettings()
  await tap('enableTilt')
  assert.equal(await page.getAttribute('#tiltPane', 'data-status'), 'denied')
  assert.match(await text('tiltStatus'), /摇杆/)
  assert.equal(await page.locator('html.tilt-play').count(), 0)
  await tap('closeControls')
  await tap('restart')
  await step(1, true)
  assert.ok(await page.isVisible('#touchStick'), 'A denied request must leave the stick usable')
  await tiltSettings()
  await page.evaluate(() => { window.access = 'granted' })
  await tap('enableTilt')
  await page.waitForSelector('html.tilt-play', { state: 'attached' })
  assert.deepEqual(await page.evaluate(() => window.requests), [true, true])
  await page.fill('#tiltSensitivity', '125')
  assert.equal(await text('tiltValue'), '125%')
  await tap('closeControls')
  await tap('resume')
  await step(1, true)

  for (const [width, height] of [[844, 390], [568, 320], [320, 568], [390, 844]]) {
    await page.setViewportSize({ width, height })
    await step()
    await page.waitForSelector('html.tilt-play #tiltPane[data-status=ready]', { state: 'attached' })
    for (const id of ['touchStick', 'touchForehand', 'touchBackhand']) assert.ok(await page.isHidden('#' + id))
    for (const id of ['tiltLeft', 'tiltRight']) {
      const cue = await page.locator('#' + id).boundingBox()
      if (!cue) continue
      assert.equal(cue.x + cue.width / 2 < width / 2, id === 'tiltLeft')
      assert.ok(cue.x >= 0 && cue.y >= 0 && cue.x + cue.width <= width && cue.y + cue.height <= height)
    }
    const blocked = await page.evaluate(() => {
      return ['touchCenter', 'touchCrouch', 'touchJump', 'pause', 'homeButton'].filter(id => {
        const button = document.getElementById(id)
        const r = button.getBoundingClientRect()
        return r.width < 30 || r.height < 30 || r.left < 0 || r.top < 0 || r.right > innerWidth ||
          r.bottom > innerHeight || !button.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
      })
    })
    assert.deepEqual(blocked, [], width + '×' + height)
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width)
  }
  for (const [angle, expected] of [[11, '并步'], [0, '准备姿势']]) {
    await page.evaluate(angle => { window.gamma = angle }, angle)
    await delay(150)
    await step(2, true)
    assert.equal(await text('movement'), expected)
  }

  await page.touchscreen.tap(100, 440)
  await page.touchscreen.tap(290, 440)
  await delay(420)
  await step()
  assert.ok(await page.isHidden('#timing') && await page.isHidden('#rally'))
  await serve(290, 440, /正手/)
  await flick(290, 354)
  // Let the live brush history expire before simulating the ball's descent.
  await delay(240)
  assert.match(await untilContact(), /1 拍.*(正手|侧身)发球.*上旋/)

  await tap('homeButton')
  await tap('homeTutorial')
  await step(1, true)
  async function feed(lesson, frames) {
    await tap('lessonMap')
    await tap('courseList button:nth-child(' + lesson + ')')
    await step(1, true)
    await tap('lessonFeed')
    await step(frames)
  }
  // Neither half should queue a return on a tap, even at contact.
  await feed(3, 19)
  await page.touchscreen.tap(100, 440)
  await page.touchscreen.tap(290, 440)
  await step(6)
  assert.doesNotMatch(await text('lessonStatus'), /已击球|有效回球/)
  await feed(3, 15)
  await begin(100, 440)
  await delay(180)
  await step(4)
  assert.ok(parseInt(await text('percent')) > 0, 'A still finger must be able to charge a flat return')
  await touch('touchEnd')
  await step(4)
  assert.match(await text('lessonStatus'), /已击球.*反手/)
  await feed(4, 18)
  await begin(290, 440)
  await touch('touchMove', { id: 1, x: 290, y: 426 })
  await step()
  assert.match(await text('powerText'), /正手|弧圈|拉下旋/)
  await step(2)
  await flick(290, 354)
  await step(2)
  assert.match(await text('lessonStatus'), /已击球.*(弧圈|拉下旋)/)

  // Precision uses a sticky aiming pad even with tilt movement. It must
  // reflow with the other controls, including after a rotation in the lesson.
  await tap('homeButton')
  await tap('homeCamp')
  await page.tap('#campModes [data-value="precision"]')
  await tap('campStart')
  await step(1,true)
  for(const [width,height] of [[320,568],[568,320],[844,390],[390,844]]) {
    await page.setViewportSize({width,height})
    await step(2,true)
    assert.ok(await page.isVisible('html.tilt-play #touchStick.aim-pad'))
    const pad=await page.locator('#touchStick').boundingBox()
    const problems=await page.evaluate(()=>{
      const a=document.getElementById('touchStick').getBoundingClientRect()
      const others=document.querySelectorAll('#touchJump,#touchCrouch,#touchCenter,#servePanel,#tiltLeft,#tiltRight')
      return Array.from(others).filter(node=>{
        const b=node.getBoundingClientRect()
        return b.width&&a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top
      }).map(node=>node.id)
    })
    if(process.env.RALLY_SCREENSHOTS)await page.screenshot({path:process.env.RALLY_SCREENSHOTS+'/'+width+'-tilt-aim.png'})
    assert.ok(pad.x>=0&&pad.x+pad.width<=width+.5&&pad.y>=0&&pad.y+pad.height<=height+.5,
      'tilt aiming pad offscreen '+JSON.stringify({pad,width,height}))
    assert.deepEqual(problems,[],'tilt layout '+width+': '+problems)
    await page.touchscreen.tap(pad.x+pad.width*.8,pad.y+pad.height*.5)
    assert.match(await page.locator('#touchThumb').evaluate(e=>e.style.transform),/translate\([1-9]/)
  }
  await tap('homeButton')
  await tap('homeQuick')
  await step(1,true)
  assert.ok(await page.isHidden('#touchStick'))
  await tiltSettings()
  await tap('useStick')
  await tap('closeControls')
  await tap('resume')
  await step(1, true)
  assert.ok(await page.isVisible('html.swipe-play #touchStick'))
  assert.ok(await page.isHidden('#touchForehand') && await page.isHidden('#touchBackhand'))
  await page.reload()
  await tap('homeSettings')
  assert.equal(await page.locator('html.swipe-play').count(), 1)
  await tap('editTilt')
  assert.equal(await page.inputValue('#tiltSensitivity'), '125')
  assert.deepEqual(await page.evaluate(() => window.requests), [])
  assert.deepEqual(errors, [])
  console.log('Offline mobile passed: hold-to-serve, tilt permission, movement, layouts, swipe, flat return and saved settings.')
} finally {
  await browser.close()
}
