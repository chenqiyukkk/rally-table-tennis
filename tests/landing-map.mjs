import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { chromium } from 'playwright-core'
import { fixedCourt } from './court-fixture.mjs'

const dir = process.env.RALLY_SCREENSHOTS
const inspect = process.argv.includes('--inspect')
if (dir) await mkdir(dir, { recursive: true })
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
try {
  const { p, errors } = await fixedCourt(browser, 1280, 720)
  const snap = async (name) => {
    if (dir) await p.screenshot({ path: dir + '/' + name + '.png', animations: 'disabled' })
  }
  await p.evaluate(() => {
    const { game: g, replay, draw } = window.courtTest()
    g.reset(1)
    replay.reset()
    const capture = () => replay.tape.capture(g, 0.15)
    capture()
    for (let i = 0; i < 11; i++) {
      g.ready()
      capture()
      g.start(0.3)
      capture()
      for (let shot = 1; shot <= 4; shot++) {
        g.phase = 'play'
        g.rally = shot
        g.receiver = shot % 2 ? -g.server : g.server
        g.last = shot === 1 ? '发球' : '反手相持'
        Object.assign(g.ball, { x: 0, y: 1.1, z: -0.5 * g.receiver, vx: 0, vy: 0, vz: g.receiver * 9 })
        capture()
        const hit = {
          landingShot: shot,
          x: Math.sin(i * 3 + shot) * 0.66,
          z: g.receiver * (0.2 + ((i + 3 * shot) % 11) * 0.109),
          surface: 'table',
        }
        if (shot === 4 && i % 3 === 0) Object.assign(hit, { surface: 'net', z: 0 })
        if (shot === 4 && i % 3 === 1) Object.assign(hit, { surface: 'out', z: g.receiver * 1.62 })
        if (shot === 3 && i % 3 === 2) Object.assign(hit, { surface: 'edge', x: 0.767 })
        replay.tape.place(hit)
        Object.assign(g.ball, { x: hit.x, z: hit.z, y: 0.78 })
        capture()
      }
      g.point(1, '漏接')
      if (g.timeout) g.tick(g.timeout.remaining + 0.1)
      capture()
      capture()
    }
    draw(0)
  })
  assert.ok(await p.isVisible('#recapMap'), 'scored contacts should open a placement map')
  const layout = async (id, label) => {
    for (const [width, height, touch] of [
      [1280, 720, false],
      [800, 600, false],
      [390, 844, true],
      [844, 390, true],
      [568, 320, true],
      [320, 568, true],
    ]) {
      await p.setViewportSize({ width, height })
      await p.evaluate((t) => document.documentElement.classList.toggle('touch-play', t), touch)
      const defects = await p.evaluate((id) => {
        const panel = document.getElementById(id)
        return [
          panel,
          ...panel.querySelectorAll('button, strong, h2, #mapReadout, #recapTotal, canvas, #mapMetric'),
        ]
          .filter((e) => {
            if (!e.offsetWidth) return false
            const r = e.getBoundingClientRect()
            return (
              e.scrollHeight > e.clientHeight + 2 ||
              e.scrollWidth > e.clientWidth + 2 ||
              r.top < -1 ||
              r.bottom > innerHeight + 1 ||
              r.left < 0 ||
              r.right > innerWidth + 1
            )
          })
          .map((e) => [e.id || e.innerText, e.scrollWidth - e.clientWidth, e.scrollHeight - e.clientHeight])
      }, id)
      if (inspect) console.log(width, label, defects)
      else assert.deepEqual(defects, [], width + ' ' + label + ' ' + JSON.stringify(defects))
      await snap(width + '-' + label)
    }
    await p.setViewportSize({ width: 1280, height: 720 })
    await p.evaluate(() => document.documentElement.classList.remove('touch-play'))
  }
  await layout('matchResult', 'result')
  await p.click('#recapMap')
  assert.equal(await p.locator('#mapWho option').count(), 2)
  assert.equal(await p.innerText('#mapCount'), '22')
  await layout('landingDialog', 'map')
  await p.selectOption('#mapPhase', 'serve')
  const serves = Number(await p.innerText('#mapCount'))
  assert.ok(serves > 0 && serves < 11)
  await p.selectOption('#mapWho', '1')
  assert.equal(Number(await p.innerText('#mapCount')), 11 - serves)
  await p.selectOption('#mapPhase', 'rally')
  assert.equal(Number(await p.innerText('#mapCount')), 11 + serves)
  await p.selectOption('#mapPhase', 'all')
  await p.locator('#mapCanvas').click({ position: { x: 120, y: 100 } })
  const first = await p.innerText('#mapReadout')
  await p.click('#mapNext')
  assert.notEqual(await p.innerText('#mapReadout'), first)
  await p.keyboard.press('ArrowLeft')
  assert.equal(await p.innerText('#mapReadout'), first)
  const target = Number(first.match(/第 (\d+) 分/)[1]) - 1
  const shot = Number(first.match(/第 (\d+) 拍/)[1])
  const time = await p.evaluate(
    ({ target, shot }) => window.courtTest().replay.tape.placements[target * 4 + shot - 1][0],
    { target, shot },
  )
  await p.click('#playLanding')
  assert.equal(await p.inputValue('#replayPoint'), String(target))
  const seek = Number(await p.inputValue('#replaySeek'))
  assert.ok(seek <= time && time - seek <= 0.44)
  await layout('replayDialog', 'replay')
  await p.click('#replayMap')
  assert.equal(await p.innerText('#replayPlay'), '播放')
  assert.equal(await p.innerText('#mapReadout'), first)
  await p.keyboard.press('Escape')
  await p.waitForSelector('#landingDialog', { state: 'hidden' })
  assert.ok(await p.isVisible('#replayClose'))
  await p.click('#replayClose')
  await p.click('#recapMap')
  await p.evaluate(() => window.courtTest().replay.reset())
  assert.equal(await p.isHidden('#landingDialog'), true)
  assert.deepEqual(errors, [])
  console.log(
    '44 contacts, 6 screen sizes, side and phase filters, pointer/keyboard selection, chapter jump, resume and reset passed.',
  )
} finally {
  await browser.close()
}
