import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { fixedCourt } from './court-fixture.mjs'

const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
const dir = process.env.RALLY_SCREENSHOTS
try {
  const failures = []
  for (const touch of [false, true]) {
    const { p, errors } = await fixedCourt(browser, 390, 844, touch)
    const shot = async (name) =>
      dir && p.screenshot({ path: dir + '/' + name + '.png', animations: 'disabled' })
    for (const [width, height] of [
      [390, 844],
      [320, 568],
      [600, 820],
      [480, 1080],
    ]) {
      await p.setViewportSize({ width, height })
      const frames = await p.evaluate(
        ({ width, height }) => {
          dispatchEvent(new Event('resize'))
          const { game: g, draw, camera } = window.courtTest()
          const frames = []
          for (const id of ['ma', 'dazuo'])
            for (let kind = 0; kind < 4; kind++) {
              g.athleteId = id
              g.server = 1
              g.kind = kind
              g.ready()
              const p = g.human
              const project = (x, y, z) =>
                camera.position.clone().set(x, y, z).project(camera).toArray().slice(0, 2)
              const scan = (label) => {
                draw(0)
                const edges = [
                  project(p.x - 0.43, 0.16, p.z),
                  project(p.x + 0.43, 0.16, p.z),
                  project(p.x, 1.67, p.z),
                  project(g.ball.x, g.ball.y, g.ball.z),
                  ...[-0.7625, 0.7625].flatMap((x) => [-1.37, 1.37].map((z) => project(x, 0.76, z))),
                ].map((row) => row.map((n) => +n.toFixed(3)))
                const extreme = Math.max(...edges.flat().map(Math.abs))
                const boot = Math.max(
                  ...[-0.42, 0.42].map(
                    (offset) => (1 - project(p.x + offset, 0, p.z + 0.27)[1]) * height * 0.5,
                  ),
                )
                const bar = document.getElementById('servePanel').getBoundingClientRect().top
                const covered = label === 'ready' && bar > 0 && boot > bar
                frames.push({
                  id,
                  kind,
                  width,
                  height,
                  label,
                  edges,
                  extreme,
                  yaw: g.moveYaw,
                  boot,
                  bar,
                  covered,
                })
              }
              scan('ready')
              g.start(0.9)
              g.ball.y = 2.8
              g.ball.vy = -0.4
              scan('toss')
            }
          g.phase = 'point'
          g.clock = 1.1
          g.ball.x = -1
          draw(0)
          const before = camera.projectionMatrix.toArray()
          g.ball.x = 60
          draw(0)
          if (camera.projectionMatrix.toArray().some((v, i) => v !== before[i]))
            frames.push({ label: 'off-court ball' })
          g.athleteId = 'ma'
          g.kind = 0
          g.ready()
          draw(0)
          return frames
        },
        { width, height },
      )
      if (width === 390 || width === 600) await shot((touch ? 'touch-' : 'desktop-') + width)
      for (const item of frames) {
        if (!Number.isFinite(item.extreme) || item.extreme > 1.001 || (touch && item.covered))
          failures.push({ ...item, touch })
      }
    }
    await p.setViewportSize({ width: 1160, height: 720 })
    const readings = await p.evaluate(() => {
      dispatchEvent(new Event('resize'))
      const { game: g, dt, draw } = window.courtTest()
      g.server = -1
      g.ready()
      g.cpuStyle = 0
      g.beginToss()
      for (let i = 0; i < 1200 && (g.phase !== 'play' || g.elapsed < 0.28); i++) g.tick(dt)
      const row = () => {
        draw(0)
        return ['spinSpeed', 'spinType', 'liveSpeed', 'liveRotation', 'counter'].map(
          (id) => document.getElementById(id).textContent,
        )
      }
      Object.assign(g.launch.stroke, { top: -120, side: 0 })
      Object.assign(g.ball, { top: 70, side: 0 })
      g.remaining = 1
      const serve = row()
      g.remaining = 0
      const bounced = row()
      return { serve, bounced }
    })
    await shot((touch ? 'touch' : 'desktop') + '-bounced')
    if (
      !/出手.*19/.test(readings.serve[0]) ||
      !/实时.*11/.test(readings.serve[2]) ||
      !/落台后.*11/.test(readings.bounced[0]) ||
      !/上旋/.test(readings.bounced[1]) ||
      !/压拍/.test(readings.bounced[4])
    )
      failures.push({ readings })
    assert.deepEqual(errors, [])
    await p.close()
  }
  if (failures.length)
    console.log(
      JSON.stringify(failures.filter((f) => f.covered).slice(0, 2)),
      JSON.stringify(failures.slice(0, 3)),
      JSON.stringify(failures.at(-1)),
    )
  assert.equal(failures.length, 0)
  console.log(
    '128 narrow-screen frames: both hands, four serve angles, ready and high toss. Post-bounce spin cue followed live rotation.',
  )
} finally {
  await browser.close()
}
