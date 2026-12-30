import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { fixedCourt } from './court-fixture.mjs'

const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
const dir = process.env.RALLY_SCREENSHOTS
try {
  const { p, errors } = await fixedCourt(browser, 1280, 720, false, { reducedMotion: 'no-preference' })
  const snap = async (name) => {
    if (dir) await p.screenshot({ path: dir + '/' + name + '.png' })
  }
  await p.evaluate(() => {
    const { game: g, stands, scene, replay, draw, dt } = window.courtTest()
    const coords = () => {
      const mesh = scene.getObjectByName('Arena_' + stands.theme).getObjectByName('NetBinding')
      const q = mesh.geometry.attributes.position
      const values = []
      for (let i = 0; i < q.count; i++) values.push(q.getZ(i))
      return Math.max(...values.map(Math.abs))
    }
    window.serveNet = (theme) => {
      stands.setTheme(theme)
      g.reset()
      replay.reset()
      g.phase = 'play'
      g.rally = 2
      g.remaining = 1
      g.receiver = -1
      g.samples = []
      g.elapsed = 0
      Object.assign(g.ball, { x: 0.27, y: 0.92, z: 0.002, vx: 0, vy: 0, vz: -12 })
      draw(0.016)
      const rest = coords()
      g.tick(dt)
      draw(0.022)
      return { rest, moved: coords(), hits: replay.tape.netHits.length }
    }
    window.netDepth = coords
  })
  for (const theme of ['night', 'classic', 'christmas']) {
    const state = await p.evaluate((theme) => window.serveNet(theme), theme)
    assert.ok(state.rest < 0.00251 && state.moved > 0.014, JSON.stringify(state))
    assert.equal(state.hits, 1)
    await snap(theme + '-flex')
    const measured = await p.evaluate(() => {
      const { stands, replay } = window.courtTest()
      const hit = replay.tape.netHits[0]
      stands.setTime(hit.time + 0.022, hit)
      const played = window.netDepth()
      stands.setTime(0, null)
      return { played, rest: window.netDepth() }
    })
    assert.equal(measured.played, state.moved)
    assert.equal(measured.rest, state.rest)
  }
  await p.evaluate(() => window.serveNet('night'))
  await p.click('#pause')
  await p.check('#calmCamera')
  assert.ok(await p.evaluate(() => window.netDepth() < 0.00251))
  await p.click('#resume')
  const calm = await p.evaluate(() => window.serveNet('night'))
  assert.equal(calm.rest, calm.moved)
  assert.equal(calm.hits, 1, 'player camera choices cannot drop contact data from the replay')
  assert.deepEqual(errors, [])
  console.log('Net cloth and tape respond in all three halls. Seeking and reduced-motion reset passed.')
} finally {
  await browser.close()
}
