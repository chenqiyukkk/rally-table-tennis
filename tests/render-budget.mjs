import { chromium } from 'playwright-core'
import { mkdir } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { fixedCourt } from './court-fixture.mjs'

const dir = process.env.RALLY_SCREENSHOTS
if (dir) await mkdir(dir, { recursive: true })
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
try {
  const { p, errors } = await fixedCourt(browser, 1280, 720)
  await p.waitForSelector('html[data-xiaolan=ready]', { state: 'attached' })
  const inspect = process.argv.includes('--inspect')
  const sample = (profile, look, theme) =>
    p.evaluate(
      ([profile, look, theme]) => {
        const { game: g, scene, camera, renderer, draw, stands } = window.courtTest()
        document.querySelector('#renderStyle [data-style="' + look + '"]').click()
        stands.setTheme(theme)
        g.athleteId = profile
        g.ready()
        draw()
        draw()
        const list = renderer.renderLists.get(scene, 0)
        const unique = new Set(
          [...list.opaque, ...list.transparent, ...list.transmissive].map((item) => item.geometry),
        )
        let vertices = 0,
          bytes = 0,
          nails = 0
        for (const geometry of unique) {
          vertices += geometry.attributes.position.count
          for (const attribute of [...Object.values(geometry.attributes), geometry.index])
            bytes += attribute?.array.byteLength ?? 0
        }
        const group = scene.getObjectByName('SukunaNails')
        group?.traverseVisible((o) => {
          if (o.isMesh && o.name !== 'InkContour') nails++
        })
        return {
          profile,
          look,
          theme,
          calls: renderer.info.render.calls,
          triangles: renderer.info.render.triangles,
          vertices,
          bytes,
          nails,
          allocated: renderer.info.memory.geometries,
          textures: renderer.info.memory.textures,
          programs: renderer.info.programs.length,
        }
      },
      [profile, look, theme],
    )
  const cases = [
    ['ma', 'anime', 'night'],
    ['sukuna', 'anime', 'night'],
    ['gojo', 'anime', 'night'],
    ['fan', 'cel', 'classic'],
    ['ma', 'classic', 'classic'],
    ['ma', 'anime', 'christmas'],
  ]
  let end
  const first = []
  for (let pass = 0; pass < 3; pass++) {
    for (const args of cases) {
      const s = await sample(...args)
      if (!pass) {
        first.push(s)
        console.log(JSON.stringify(s))
        if (dir) await p.screenshot({ path: dir + '/' + args.join('-') + '.png', animations: 'disabled' })
      }
      if (pass && !inspect) {
        assert.ok(
          s.allocated <= end.allocated + 2 &&
            s.textures <= end.textures + 2 &&
            s.programs <= end.programs + 1,
          'unbounded allocation on switching back to ' + args,
        )
      }
      if (!pass) end = s
    }
  }
  if (!inspect) {
    // Replace a 2-triangle panel and 12-triangle box with the anchored
    // 48-column cloth (576) and moving top binding (388).
    const cordDelta = 576 + 388 - 2 - 12
    assert.equal(first[0].triangles, 190326 + cordDelta, 'only the dynamic net expands the night court')
    assert.ok(first[0].vertices < 105000, 'avoid expanding shared vertices')
    assert.equal(first[1].nails, 1, 'one animated hand detail batch')
    assert.ok(first[1].calls <= 94, 'avoid one fill and outline per fingernail')
  }
  assert.deepEqual(errors, [])
  console.log('Render budgets and repeated switches passed.')
} finally {
  await browser.close()
}
