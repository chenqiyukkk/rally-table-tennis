import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { fixedCourt } from './court-fixture.mjs'

const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
const dir = process.env.RALLY_SCREENSHOTS
try {
  const { p, errors } = await fixedCourt(browser, 1280, 720)
  const shot = async (name) => {
    if (dir) await p.screenshot({ path: dir + '/' + name + '.png' })
  }
  await p.click('#homeButton')
  await p.evaluate(() => {
    window.controller = {
      index: 0,
      connected: true,
      mapping: 'standard',
      axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
    }
    window.available = true
    window.pulses = []
    window.controller.vibrationActuator = {
      effects: ['dual-rumble'],
      playEffect(kind, params) {
        window.pulses.push({ kind, ...params })
        return Promise.resolve('complete')
      },
    }
    Object.defineProperty(navigator, 'getGamepads', {
      value() {
        if (window.forbidden) throw new DOMException('Blocked', 'SecurityError')
        return window.available ? [window.controller] : []
      },
    })
    window.stepTime = performance.now() + 100
  })
  const sample = (buttons = [], axes = [0, 0, 0, 0], count = 1) =>
    p.evaluate(
      ({ buttons, axes, count }) => {
        window.controller.axes = axes
        window.controller.buttons.forEach((b, i) => {
          b.value = Number((b.pressed = buttons.includes(i)))
        })
        window.stepTime = Math.max(window.stepTime, performance.now())
        for (let i = 0; i < count; i++) window.courtTest().frame((window.stepTime += 1000 / 60))
        const { game: g, paused } = window.courtTest()
        return {
          mode: document.documentElement.classList.contains('pad-mode'),
          focus: document.activeElement.id,
          phase: g.phase,
          keys: [...g.keys],
          held: g.held?.hand,
          charge: g.charging,
          aim: g.motion.aim,
          up: g.motion.up,
          dash: g.dash?.code,
          kind: g.kind,
          paused,
          hand: g.human.swing?.hand,
          rally: g.rally,
          time: g.time,
          y: g.ball.y,
          vy: g.ball.vy,
        }
      },
      { buttons, axes, count },
    )
  assert.ok(!(await sample()).mode)
  assert.ok(!(await sample([], [0.1, -0.05, 0.08, -0.05])).mode)
  await p.click('#homeMixer')
  assert.ok(await p.isVisible('#hapticLevel'))
  await p.click('#hapticLevel')
  assert.match(await p.innerText('#hapticLevel'), /轻/)
  await shot('mixer')
  for (const [width, height] of [
    [1280, 720],
    [568, 320],
    [390, 844],
    [320, 568],
    [844, 390],
  ]) {
    await p.setViewportSize({ width, height })
    await p.evaluate((w) => document.documentElement.classList.toggle('touch-play', w !== 1280), width)
    await shot('mixer-' + width)
    assert.deepEqual(
      await p.evaluate(() => {
        const d = document.getElementById('audioSettings')
        const rect = d.getBoundingClientRect()
        const list = [d, ...d.querySelectorAll('h2,button,input,output,label')]
        return list
          .filter((e) => {
            const b = e.getBoundingClientRect()
            return (
              b.left < rect.left - 1 ||
              b.right > rect.right + 1 ||
              b.top < rect.top - 1 ||
              b.bottom > rect.bottom + 1 ||
              (e.clientWidth && e.scrollWidth > e.clientWidth + 1) ||
              e.scrollHeight > e.clientHeight + 1
            )
          })
          .map((e) => e.id || e.tagName)
      }),
      [],
      'mixer panel ' + width,
    )
  }
  await p.setViewportSize({ width: 1280, height: 720 })
  await p.evaluate(() => document.documentElement.classList.remove('touch-play'))
  await sample()
  assert.equal((await sample([2])).focus, 'volume-master')
  await sample()
  await sample([14])
  assert.equal(await p.inputValue('#volume-master'), '80')
  await sample()
  assert.equal((await sample([13])).focus, 'volume-court')
  await sample()
  await sample([14])
  assert.equal(await p.inputValue('#volume-court'), '95')
  await sample()
  await p.click('#audioDone')
  await sample()
  const awake = await sample([2])
  assert.ok(awake.mode)
  assert.equal(awake.focus, 'homeQuick')
  await sample()
  assert.ok(
    await p.evaluate(() => {
      const quick = getComputedStyle(document.getElementById('homeQuick'))
      return (
        quick.backgroundImage === 'none' &&
        quick.backgroundColor !== getComputedStyle(document.querySelector('.mode-tile')).backgroundColor
      )
    }),
    'menu highlight follows controller focus',
  )
  await shot('controller-home')
  await p.click('#homeReplay')
  await sample()
  assert.equal((await sample([2])).focus, 'libraryRecent')
  await sample()
  assert.equal((await sample([15])).focus, 'libraryPinned')
  await sample()
  await sample([0])
  assert.equal(await p.getAttribute('#libraryPinned', 'aria-pressed'), 'true')
  await sample()
  await sample([1])
  assert.equal((await sample()).focus, 'homeQuick')
  await sample([14])
  const path = [(await sample()).focus]
  for (let i = 0; i < 6 && path.at(-1) !== 'homeSolo'; i++) {
    await sample([12])
    path.push((await sample()).focus)
  }
  assert.equal(path.at(-1), 'homeSolo', JSON.stringify(path))
  await sample([0])
  assert.equal((await sample([0])).focus, 'soloPractice')
  await sample()
  await sample([1])
  assert.equal((await sample()).focus, 'homeQuick')
  await sample([9])
  await sample([9])
  assert.ok(await p.isHidden('#homeMenu'))
  assert.equal((await sample()).charge, null)
  assert.equal(await p.innerText('#start kbd'), 'A')
  assert.equal((await sample([5])).kind, 1)
  assert.equal((await sample([5])).kind, 1)
  await sample()
  await sample([4])
  await sample()
  const move = await sample([], [0.99, 0, 0, 0], 15)
  assert.ok(move.keys.includes('KeyD'))
  assert.equal(move.dash, 'KeyD')
  assert.equal((await sample()).keys.length, 0)
  assert.ok((await sample([1])).keys.includes('ShiftLeft'))
  await sample()
  const top = await sample([], [0, 0, 0.6, -0.85])
  assert.ok(top.aim > 0.5 && top.up > 0.65, JSON.stringify(top))
  const pinned = await sample()
  assert.equal(top.aim, pinned.aim)
  assert.ok(pinned.up >= 0)
  await sample([2])
  assert.equal((await sample()).aim, 0)
  const wind = await sample([0], undefined, 6)
  assert.notEqual(wind.charge, null)
  const toss = await sample()
  assert.equal(toss.phase, 'toss')
  assert.equal((await sample([7])).held, 1)
  await shot('controller-serve')
  let served
  for (let i = 0; i < 45; i++) {
    served = await sample([7], undefined, 4)
    if (served.phase !== 'toss') break
  }
  assert.equal(served.phase, 'play', JSON.stringify(served))
  assert.equal(served.rally, 1)
  const pulses = await p.evaluate(() => window.pulses)
  assert.equal(pulses.length, 1)
  assert.equal(pulses[0].kind, 'dual-rumble')
  assert.ok(pulses[0].duration > 0 && pulses[0].duration < 45)
  await sample()
  await sample([9])
  assert.ok(await p.isVisible('#menu'))
  await sample()
  await sample([9])
  assert.ok(await p.isHidden('#menu'))
  await sample()
  await sample([9])
  await sample()
  await p.click('#restart')
  await sample()
  await sample([0])
  const charge = await sample([0])
  assert.notEqual(charge.charge, null)
  assert.ok(charge.mode)
  await p.evaluate(() => (window.available = false))
  const lost = await sample()
  assert.equal(lost.charge, null)
  assert.equal(lost.phase, 'ready')
  assert.ok(!lost.mode)
  await p.evaluate(() => (window.available = true))
  await sample([0])
  await sample()
  assert.equal((await sample()).phase, 'ready')
  await sample([0])
  await p.keyboard.down('a')
  const keyboard = await sample([0])
  assert.ok(!keyboard.mode && keyboard.keys.includes('KeyA'))
  assert.equal(keyboard.charge, null)
  assert.equal((await sample()).phase, 'ready')
  await p.keyboard.up('a')
  assert.equal(await p.innerText('#start kbd'), '空格')
  await p.click('#homeButton')
  await p.click('#homeTutorial')
  await sample()
  await sample([15])
  await sample()
  assert.match(await p.innerText('#lessonCue'), /RT/)
  assert.doesNotMatch(await p.innerText('#lessonCue'), /鼠标/)
  await sample([15])
  await sample()
  await sample([15])
  await sample()
  assert.match(await p.innerText('#lessonCue'), /右摇杆/)
  assert.match(await p.innerText('#lessonPanel small'), /Start 暂停/)
  assert.match(await p.innerText('#lessonKeys'), /RT/)
  await shot('pad-lesson')
  await p.keyboard.press('ArrowLeft')
  await sample()
  assert.doesNotMatch(await p.innerText('#lessonCue'), /摇杆/)
  await p.evaluate(() => (window.forbidden = true))
  await sample()
  assert.deepEqual(errors, [])
  console.log(
    'Simulated standard controller: menu, footwork, aim, flick, serve, pause, reconnect and keyboard handoff passed.',
  )
} finally {
  await browser.close()
}
