// Reopen the same highlight and toggle the practice shortcut. Closing the
// preview must not keep an extra GL context via a shared player's resources.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { fixedCourt } from './court-fixture.mjs'

const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
try {
  const { p, errors, paint } = await fixedCourt(browser, 1024, 700)
  await p.waitForSelector('html[data-xiaolan=ready]', { state: 'attached' })
  const client = await p.context().newCDPSession(p)
  await client.send('Performance.enable')
  await p.evaluate(() => {
    const { game: g, draw, dt, replay } = window.courtTest()
    const orig = HTMLCanvasElement.prototype.getContext
    const refs = new WeakMap()
    window.contexts = []
    HTMLCanvasElement.prototype.getContext = function (type, ...params) {
      const gl = orig.call(this, type, ...params)
      if (gl && type.startsWith('webgl') && !refs.has(gl)) {
        refs.set(gl, window.contexts.length)
        window.contexts.push(new WeakRef(gl))
      }
      return gl
    }
    g.score = [8, 10]
    g.server = -1
    g.ready()
    g.cpuStyle = 0
    g.beginToss()
    for (let i = 0; i < 800 && g.phase !== 'over'; i++) {
      for (let j = 0; j < 5 && g.phase !== 'over'; j++) g.tick(dt)
      replay.tape.capture(g, 5 * dt)
    }
    draw(0)
  })
  async function measure() {
    await client.send('HeapProfiler.collectGarbage')
    const m = Object.fromEntries(
      (await client.send('Performance.getMetrics')).metrics.map((o) => [o.name, o.value]),
    )
    const sample = await p.evaluate(() => {
      const { scene, renderer } = window.courtTest()
      const resources = new Set()
      scene.traverse((o) => {
        for (const item of [o.geometry, ...[o.material].flat(), o.material?.map])
          if (item) resources.add(item)
      })
      let listeners = 0,
        max = 0
      for (const item of resources) {
        const n = item._listeners?.dispose?.length || 0
        listeners += n
        max = Math.max(n, max)
      }
      const alive = window.contexts.filter((v) => v.deref())
      return {
        listeners,
        max,
        created: window.contexts.length,
        retained: alive.length,
        live: alive.filter((v) => !v.deref().isContextLost()).length,
        gpu: [renderer.info.memory.geometries, renderer.info.memory.textures],
      }
    })
    return { ...sample, nodes: m.Nodes, heap: Math.round((m.JSHeapUsedSize / 1048576) * 10) / 10 }
  }
  const snapshots = []
  const times = []
  for (let n = 0; n < 12; n++) {
    const ms = await p.evaluate(() => {
      const t = performance.now()
      document.querySelector('#saveReplay').click()
      return Math.round(performance.now() - t)
    })
    times.push(ms)
    assert.ok(await p.isVisible('#replayDialog'))
    await p.selectOption('#replayPoint', '0')
    assert.ok(await p.isVisible('#replayDrill'))
    if (n % 3 === 0) {
      await p.click('#replayDrill')
      await paint()
      assert.ok(await p.isVisible('#campBoard'))
      await p.click('#campEdit')
      assert.ok(await p.isVisible('#replayDialog'))
    }
    await p.click('#replayClose')
    assert.ok(await p.isVisible('#matchResult'))
    await paint()
    if (n % 3 === 2 || n === 0) {
      snapshots.push(await measure())
      console.log(n + 1, snapshots.at(-1))
    }
  }
  console.log('open in ms', times)
  assert.deepEqual(errors, [])
  const first = snapshots[1],
    last = snapshots.at(-1)
  assert.equal(last.created, 1, 'reopening should reuse a single renderer')
  assert.equal(last.retained, 1)
  assert.ok(
    last.max <= first.max + 1 && last.listeners <= first.listeners + 2,
    'replay disposal callbacks accumulate',
  )
  assert.ok(last.heap < first.heap + 10, 'growing JS heap')
  assert.ok(last.nodes < first.nodes + 80, 'growing DOM')
  assert.deepEqual(last.gpu, first.gpu)
  const signature = async (theme, style) =>
    p.evaluate(
      ({ theme, style }) => {
        const { stands } = window.courtTest()
        document.documentElement.dataset.renderStyle = style
        stands.setTheme(theme)
        document.querySelector('#saveReplay').click()
        const ctx = document.getElementById('replayCanvas').getContext('2d')
        const image = ctx.getImageData(0, 0, 960, 540).data
        if (theme === 'night' && style === 'anime') {
          const base = (window.initialImage ??= image)
          let max = 0,
            changed = 0,
            sum = 0
          for (let i = 0; i < image.length; i++)
            if (base[i] !== image[i]) {
              changed++
              const diff = Math.abs(image[i] - base[i])
              max = Math.max(max, diff)
              sum += diff
            }
          window.pixelError = { max, changed, sum }
        }
        let h = 17
        for (let i = 0; i < image.length; i += 31) h = (Math.imul(h, 31) + image[i]) >>> 0
        document.querySelector('#replayClose').click()
        return h
      },
      { theme, style },
    )
  const checkReplay = async () => {
    const sig = await signature('night', 'anime')
    assert.equal(sig, initial)
    assert.deepEqual(
      await p.evaluate(() => window.pixelError),
      { max: 0, changed: 0, sum: 0 },
      'first frame after recreation',
    )
  }
  const initial = await signature('night', 'anime')
  const alt = await signature('christmas', 'cel')
  assert.notEqual(initial, alt)
  assert.notEqual(alt, await signature('classic', 'classic'))
  assert.equal(initial, await signature('night', 'anime'), 'restored venue and style')
  const court = async () =>
    p.evaluate(() => {
      const { draw, renderer } = window.courtTest()
      draw(0)
      const gl = renderer.getContext()
      const a = new Uint8Array(512 * 280 * 4)
      gl.readPixels(202, 200, 512, 280, gl.RGBA, gl.UNSIGNED_BYTE, a)
      const ref = (window.firstSurface ??= a)
      let max = 0,
        changed = 0
      for (let i = 0; i < a.length; i++)
        if (a[i] !== ref[i]) {
          max = Math.max(max, Math.abs(a[i] - ref[i]))
          changed++
        }
      return { max, changed, error: gl.getError() }
    })
  await court()
  const checkCourt = async (label) => {
    const { max, changed, error } = await court()
    console.log(label, { max, changed, error })
    assert.ok(!error && max <= 1 && changed <= 50, label)
  }
  await checkCourt('repeat draw')
  for (let i = 0; i < 3; i++) {
    await p.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide')))
    await checkCourt('live shared meshes after preview release')
    const after = await measure()
    console.log('released', i, after)
    assert.equal(after.live, 0)
    assert.equal(after.retained, 0, 'obsolete contexts after teardown')
    await checkReplay()
    await p.evaluate(async () => {
      const gl = window.contexts.at(-1).deref()
      await new Promise((resolve) => {
        gl.canvas.addEventListener('webglcontextlost', () => resolve(), { once: true })
        gl.getExtension('WEBGL_lose_context').loseContext()
      })
    })
    await checkCourt('match during replay context loss')
    await checkReplay()
  }
  await p.evaluate(() => {
    document.querySelector('#saveReplay').click()
    const schedule = window.setTimeout
    window.setTimeout = (f, ms, ...args) => {
      if (ms === 60000) window.releasePreview = f
      return schedule(f, ms, ...args)
    }
    document.querySelector('#replayClose').click()
    window.setTimeout = schedule
    document.querySelector('#rematch').click()
    const { game: g, draw } = window.courtTest()
    g.beginToss()
    draw(0)
    window.releasePreview()
  })
  assert.equal((await measure()).live, 1, 'defer shared resource disposal in a live game')
  await p.evaluate(() => {
    document.querySelector('#homeButton').click()
    window.releasePreview()
    window.releasePreview = null
  })
  assert.equal((await measure()).live, 0, 'release on an idle menu')
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
