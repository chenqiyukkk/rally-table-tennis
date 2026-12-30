import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { mkdir } from 'node:fs/promises'
import { fixedCourt } from './court-fixture.mjs'
const dir = process.env.RALLY_SCREENSHOTS
if (dir) await mkdir(dir, { recursive: true })
const inspect = process.argv.includes('--inspect')
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
try {
  for (const touch of [false, true]) {
    const { p, errors, paint } = await fixedCourt(browser, touch ? 390 : 1366, touch ? 844 : 768, touch)
    const click = (id) => (touch ? p.tap('#' + id) : p.click('#' + id))
    const snap = async (name) => {
      if (dir) await p.screenshot({ path: dir + '/' + name + '.png', animations: 'disabled' })
    }
    const sizes = touch
      ? [
          [320, 568],
          [568, 320],
          [844, 390],
          [390, 844],
        ]
      : [
          [1280, 720],
          [800, 600],
          [1366, 768],
        ]
    const layout = async (id) => {
      for (const [width, height] of sizes) {
        await p.setViewportSize({ width, height })
        if (id === 'court')
          await p.evaluate(() => {
            const { frame, resetTime } = window.courtTest()
            resetTime(1)
            frame(1)
          })
        if (id === 'court') {
          // Let the layout observer sample the controls after rotation.
          await p.evaluate(
            () =>
              new Promise((ok) => {
                const ro = new ResizeObserver(() => {
                  ro.disconnect()
                  ok()
                })
                ro.observe(document.body)
              }),
          )
          await paint()
        }
        const broken = await p.evaluate((id) => {
          const panel = document.getElementById(id)
          const items =
            id === 'court'
              ? [
                  ...document.querySelectorAll(
                    '#teamMeter,#doublesTurn,#teamValue,#teamSkill,#teamName,#action,#turnOrder,#turnNow,#turnNext',
                  ),
                ]
              : [panel, ...panel.querySelectorAll('button,span,small,kbd')]
          const bad = items
            .filter((e) => {
              if (!e.offsetWidth) return false
              const b = e.getBoundingClientRect()
              return (
                e.scrollWidth > e.clientWidth + 2 ||
                e.scrollHeight > e.clientHeight + 2 ||
                b.left < -0.5 ||
                b.top < -0.5 ||
                b.bottom > innerHeight + 0.5 ||
                b.right > innerWidth + 0.5
              )
            })
            .map((e) => [
              e.id || e.innerText,
              e.scrollWidth - e.clientWidth,
              e.scrollHeight - e.clientHeight,
              e.getBoundingClientRect().toJSON(),
            ])
          if (id === 'court' && document.getElementById('teamMeter').clientHeight > 27)
            bad.push(['team meter wraps', document.getElementById('teamMeter').clientHeight])
          if (id === 'court') {
            const overlap = (a, b) =>
              a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom
            const fixed = [
              ...document.querySelectorAll(
                '#scoreboard,#rally,#pointerHint,#timing,body>header nav,#touchStick,#touchBackhand,#touchForehand,#servePanel',
              ),
            ].filter((node) => node.offsetWidth > 0)
            for (const tag of document.querySelectorAll('#doublesTags span:not([hidden])'))
              for (const zone of fixed)
                if (overlap(tag.getBoundingClientRect(), zone.getBoundingClientRect()))
                  bad.push([tag.textContent, zone.id])
            if (!document.getElementById('doublesTags').querySelector('span:not([hidden])'))
              bad.push(['all labels hidden'])
          }
          return bad
        }, id)
        await snap(width + '-' + id)
        if (inspect) console.log(id, width, broken)
        else assert.deepEqual(broken, [], JSON.stringify({ id, width, broken }))
      }
    }
    await click('homeButton')
    await click('homeSolo')
    await click('soloPartners')
    assert.ok(await p.isVisible('#partnerShared'), 'second human should be optional')
    await p.click('[data-slot="2"]')
    await p.click('[data-pick="sukuna"]')
    await p.click('[data-first="2"]')
    await layout('partnerSetup')
    await click('partnerShared')
    assert.ok(await p.isVisible('#teamSetup'))
    assert.match(await p.innerText('#teamKeys'), /I.*J.*K.*L/s)
    await layout('teamSetup')
    await click('teamStart')
    await paint()
    const state = () =>
      p.evaluate(() => {
        const { game: g, localTable: t, camera, paused } = window.courtTest()
        const a = t.match.games[0],
          b = t.match.games[2]
        return {
          shared: g.sharedCourt,
          devices: t.bots.map((v) => v.seat),
          first: [...a.keys],
          second: [...b.keys],
          pad: t.friend.padIndex,
          camera: [...camera.position.toArray(), ...camera.quaternion.toArray()],
          phase: g.phase,
          active: g.doubles.active,
          paused,
          charging: [a.charging, b.charging],
          aim: [a.motion.aim, b.motion.aim],
          fired: !!g.ball.critical,
        }
      })
    const step = (n = 1) =>
      p.evaluate((n) => {
        const { localStep, draw } = window.courtTest()
        for (let i = 0; i < n; i++) localStep(1 / 60)
        draw(0.016)
      }, n)
    assert.equal((await state()).shared, true)
    assert.deepEqual((await state()).devices, [1, 3])
    assert.match(await p.innerText('#turnNow'), /2P.*发球/)
    await layout('court')
    const initial = await state()
    await p.evaluate(() => (window.courtTest().look.camera.x = 0.8))
    await paint()
    assert.deepEqual((await state()).camera, initial.camera)
    await p.keyboard.down('KeyJ')
    await p.keyboard.down('KeyD')
    const s = await state()
    assert.deepEqual(s.first, ['KeyD'])
    assert.deepEqual(s.second, ['KeyA'])
    await p.keyboard.up('KeyD')
    await p.keyboard.up('KeyJ')
    await p.keyboard.down('ArrowUp')
    await step(15)
    assert.equal((await state()).charging[0], null)
    assert.notEqual((await state()).charging[1], null)
    assert.match(await p.innerText('#stage'), /2P/)
    await snap(touch ? 'phone-charge' : 'desktop-charge')
    await p.evaluate(() => window.dispatchEvent(new Event('blur')))
    assert.ok(await p.isVisible('#menu'))
    assert.deepEqual((await state()).charging, [null, null])
    await p.keyboard.up('ArrowUp')
    await click('teamHelp')
    await click('teamStart')
    assert.ok(await p.isVisible('#menu'))
    await click('resume')
    await step(2)
    assert.equal((await state()).phase, 'ready')
    await p.keyboard.press('ArrowDown')
    await p.keyboard.down('ArrowUp')
    await step(15)
    await p.keyboard.up('ArrowUp')
    await step(2)
    assert.equal((await state()).phase, 'toss')
    await p.keyboard.down('ArrowLeft')
    await step(4)
    await p.keyboard.up('ArrowLeft')
    await p.evaluate(() => {
      const { game: g, localStep, draw } = window.courtTest()
      for (let i = 0; i < 120 && g.phase === 'toss'; i++) localStep(1 / 60)
      draw(0.016)
    })
    const hit = await state()
    assert.equal(hit.phase, 'play')
    assert.equal(hit.active, 3)
    assert.ok(hit.fired)
    await snap(touch ? 'phone-opener' : 'desktop-opener')
    await p.evaluate(() => window.dispatchEvent(new Event('blur')))
    await click('restart')
    assert.ok(await p.isVisible('#partnerSetup'))
    await p.evaluate(() => {
      const make = (index) => ({
        index,
        mapping: 'standard',
        connected: true,
        axes: [0, 0, 0, 0],
        buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
      })
      window.pads = [make(0), make(1)]
      Object.defineProperty(navigator, 'getGamepads', { value: () => window.pads })
    })
    await click('partnerShared')
    await p.selectOption('#teamDevice', '1')
    await snap(touch ? 'phone-controllers' : 'desktop-controllers')
    await click('teamStart')
    await paint()
    assert.equal((await state()).pad, 1)
    const poll = () => p.evaluate(() => window.courtTest().frame(performance.now()))
    await poll()
    await p.evaluate(() => {
      window.pads[1].axes = [0, 0, 0.72, -0.6]
      window.pads[1].buttons[0].pressed = true
    })
    await poll()
    assert.notEqual((await state()).charging[1], null)
    assert.equal((await state()).charging[0], null)
    assert.ok((await state()).aim[1] > 0.3)
    assert.equal((await state()).aim[0], 0)
    await p.evaluate(() => {
      window.pads[0].axes[0] = 0.72
    })
    await poll()
    assert.ok((await state()).first.includes('KeyD'))
    assert.notEqual((await state()).charging[1], null, 'switching 1P to gamepad cannot cancel 2P toss')
    await p.evaluate(() => {
      window.pads[0].axes[0] = 0
    })
    await p.keyboard.press('KeyA')
    assert.notEqual((await state()).charging[1], null, 'returning to mouse cannot cancel the other toss')
    await p.evaluate(() => {
      window.pads[1] = null
    })
    await poll()
    assert.equal((await state()).paused, true)
    assert.equal((await state()).pad, null)
    assert.deepEqual((await state()).charging, [null, null])
    assert.match(await p.innerText('#teamHelp'), /断开/)
    await click('resume')
    await p.keyboard.down('ArrowUp')
    await step(3)
    assert.notEqual((await state()).charging[1], null)
    await p.keyboard.up('ArrowUp')
    const servers = await p.evaluate(() => {
      const { localStep, game: g, draw, replay } = window.courtTest()
      const turns = new Set()
      for (let i = 0; i < 21000 && g.phase !== 'over'; i++) {
        if (g.phase === 'ready') {
          const seat = g.doubles.active
          turns.add(seat)
          if (seat === 0 || seat === 2) {
            const code = seat === 0 ? 'Space' : 'ArrowUp'
            for (const type of ['keydown', 'keyup']) window.dispatchEvent(new KeyboardEvent(type, { code }))
          }
        }
        localStep(0.05)
        replay.tape.capture(g, 0.05)
      }
      for (let i = 0; i < 12; i++) draw(0.1)
      return [...turns].sort()
    })
    assert.deepEqual(servers, [0, 1, 2, 3])
    assert.equal((await state()).phase, 'over')
    assert.match(await p.innerText('#resultStage'), /同屏双打/)
    await click('saveReplay')
    await p.selectOption('#replayAngle', 'top')
    assert.equal(await p.isEnabled('#replayPlay'), true)
    await snap(touch ? 'phone-review' : 'desktop-review')
    await click('replayClose')
    await click('rematch')
    await paint()
    assert.equal((await state()).shared, true)
    assert.equal((await state()).active, 3)
    await p.evaluate(() => window.dispatchEvent(new Event('blur')))
    await click('restart')
    await click('partnerStart')
    await paint()
    assert.ok(await p.isHidden('#teamMeter'))
    assert.equal(await p.evaluate(() => !!window.courtTest().localTable.friend), false)
    assert.deepEqual(errors, [])
    await p.close()
  }
  console.log(
    'Shared doubles: seven layouts, two humans, held-key pause, critical partner serve, camera, two pads, disconnect and AI return.',
  )
} finally {
  await browser.close()
}
