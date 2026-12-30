import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { fixedCourt } from './court-fixture.mjs'

const dir = process.env.RALLY_SCREENSHOTS
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
try {
  const { p, errors } = await fixedCourt(browser, 1120, 680)
  await p.waitForSelector('html[data-xiaolan=ready][data-athlete=stick]', { state: 'attached' })
  const scenes = [
    ['sukuna', 'gojo', 'waixie', 'liuge'],
    ['ma', 'fan', 'sukuna', 'dazuo'],
    ['fan', 'captain', 'gibbon', 'heart'],
  ]
  const results = []
  for (const [index, lineup] of scenes.entries()) {
    await p.evaluate(
      (lineup) => window.courtTest().runTeam({ first: 2, lineup, level: 1 }) && undefined,
      lineup,
    )
    const views = []
    for (const mode of ['auto', 'smooth', 'auto']) {
      const item = await p.evaluate((mode) => {
        const { game, draw, renderer, scene } = window.courtTest()
        document.querySelector('[data-quality="' + mode + '"]').click()
        draw(0)
        const list = renderer.renderLists.get(scene, 0)
        const objects = [...list.opaque, ...list.transparent].map((v) => v.object)
        const names = ['Grip', 'ForehandRubber', 'BackhandRubber', 'ShakeBlade', 'Hinoki', 'XiaoLan_Free']
        const equipment = objects
          .filter((o) => names.includes(o.name))
          .map((o) => o.name)
          .sort()
        const thin = objects.filter(
          (o) => o.name === 'InkContour' && names.slice(0, 3).includes(o.parent.name),
        )
        const gl = renderer.getContext()
        const { width, height } = renderer.domElement
        const pixels = new Uint8Array(width * height * 4)
        gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
        let sum = 0
        for (let i = 0; i < pixels.length; i++) sum += pixels[i]
        return {
          tri: renderer.info.render.triangles,
          draws: renderer.info.render.calls,
          thin: thin.length,
          equipment,
          lineup: game.doubles.athleteIds,
          score: game.score,
          sum,
          width,
          height,
          error: gl.getError(),
        }
      }, mode)
      if (dir) await p.screenshot({ path: dir + '/' + index + '-' + mode + '.png', animations: 'disabled' })
      views.push(item)
    }
    const [standard, smooth, again] = views
    console.log(
      JSON.stringify({
        lineup,
        standard: [standard.tri, standard.draws, standard.thin],
        smooth: [smooth.tri, smooth.draws, smooth.thin],
        restored: [again.tri, again.draws, again.thin],
        error: Math.abs(standard.sum - again.sum),
      }),
    )
    results.push(views)
  }
  assert.deepEqual(errors, [])
  for (const [standard, smooth, again] of results) {
    assert.ok(standard.thin >= 8)
    assert.equal(smooth.thin, 0)
    assert.deepEqual(standard.lineup, smooth.lineup)
    assert.deepEqual(standard.equipment, smooth.equipment)
    assert.deepEqual(standard.score, smooth.score)
    assert.equal(standard.error | smooth.error | again.error, 0)
    assert.ok(smooth.draws <= standard.draws - 12)
    assert.ok(smooth.tri <= standard.tri - 15000)
    assert.ok(smooth.width * smooth.height <= 0.65 * standard.width * standard.height)
    assert.ok(Math.abs(standard.sum - again.sum) < 80)
    assert.deepEqual({ ...again, sum: 0 }, { ...standard, sum: 0 })
  }
} finally {
  await browser.close()
}
