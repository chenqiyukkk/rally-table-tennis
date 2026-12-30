// Full controlled matches in the game loop. Exercise every HUD and pose
// update, submitting selected frames to WebGL to keep CI usable on CPU GPUs.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { fixedCourt } from './court-fixture.mjs'

const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
const dir = process.env.RALLY_SCREENSHOTS
const cases = [
  ['ma', 'gojo', 'sukuna', 'waixie'],
  ['sukuna', 'dazuo', 'gojo', 'captain'],
  ['gojo', 'sukuna', 'gojo', 'sukuna'],
  ['fan', 'liuge', 'heart', 'gibbon'],
  ['captain', 'xiaozhan', 'waixie', 'ma'],
]
const rounds = Number(process.argv[2] || 2)
const fast = process.argv.includes('--fast')
const frames = process.argv.includes('--all-frames')
const touch = process.argv.includes('--touch')
const effects = process.argv.includes('--effects')
const limit = Number(process.env.TEST_LINEUPS || cases.length)
try {
  const { p, errors } = await fixedCourt(browser, touch ? 390 : 960, touch ? 844 : 600, touch, {
    reducedMotion: effects ? 'no-preference' : 'reduce',
  })
  await p.waitForSelector('html[data-xiaolan=ready]', { state: 'attached' })
  const cdp = await p.context().newCDPSession(p)
  await cdp.send('Performance.enable')
  const metrics = async () =>
    Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((v) => [v.name, v.value]))
  const sampled = []
  for (let pass = 0; pass < rounds; pass++) {
    for (const [index, lineup] of cases.slice(0, limit).entries()) {
      const before = await metrics()
      if (process.env.RALLY_PROFILE) {
        await cdp.send('Profiler.enable')
        await cdp.send('Profiler.start')
      }
      const result = await p.evaluate(
        ({ lineup, index, pass, fast, frames, effects }) => {
          let seed = 9401 + index
          // Creating new Three.js objects consumes RNG for UUIDs. A warmed
          // scene consumes fewer of them. Isolate the input planner and rules
          // so the second pass exercises the exact same points as the first.
          const gameRandom = () => ((seed = Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
          let visual = 183705421 + pass * 19 + index
          const sceneRandom = () => ((visual = Math.imul(1664525, visual) + 1013904223) >>> 0) / 4294967296
          Math.random = sceneRandom
          const { runTeam, resetTime, renderer } = window.courtTest()
          const start = performance.now()
          const me = runTeam({ lineup, level: 1, first: [2, 0, 3, 1, 2][index] })
          const { game: g, localTable, frame, replay } = window.courtTest()
          const { match } = localTable
          const advance = localTable.advance.bind(localTable)
          localTable.advance = (elapsed) => {
            Math.random = gameRandom
            try {
              advance(elapsed)
            } finally {
              Math.random = sceneRandom
            }
          }
          const stats = {
            pass,
            index,
            frames: 0,
            draws: 0,
            contacts: 0,
            critical: 0,
            casts: 0,
            rallies: 0,
            maxCalls: 0,
            maxTriangles: 0,
            reads: 0,
            readMs: 0,
            cpuMs: 0,
            drawMs: 0,
            readbacks: 0,
            errors: [],
          }
          const check = (ok, field) => {
            if (!ok && stats.errors.length < 5)
              stats.errors.push({ frame: stats.frames, field, phase: g.phase, score: g.score, label: g.last })
          }
          const active = new Set(),
            read = localTable.read.bind(localTable)
          localTable.read = () => {
            const t = performance.now()
            const packet = read()
            stats.reads++
            stats.readMs += performance.now() - t
            for (const e of packet.events) if (e[0] === 'skillCast') stats.casts++
            return packet
          }
          const render = renderer.render.bind(renderer)
          const pixels = new Uint8Array(16 * 16 * 4)
          const gl = renderer.getContext()
          let lastHit = -1,
            previous = ''
          renderer.render = (scene, camera) => {
            const changed = previous !== g.phase
            previous = g.phase
            const hit = g.phase === 'play' && lastHit !== g.rally
            lastHit = g.phase === 'play' ? g.rally : -1
            if (hit) {
              stats.contacts++
              stats.rallies = Math.max(stats.rallies, g.rally)
              if (g.ball.critical) stats.critical++
            }
            // On other frames update the same world transforms used by labels
            // and camera tracking. A periodic GPU frame checks all draw commands.
            const submit =
              frames ||
              stats.frames === 1 ||
              g.phase === 'over' ||
              (hit && (g.ball.critical || !fast)) ||
              (!fast && changed) ||
              stats.frames % (fast ? 275 : 60) === 0
            if (!submit) {
              camera.updateMatrixWorld()
              scene.updateMatrixWorld()
              return
            }
            const t = performance.now()
            render(scene, camera)
            // Fence selected draws and check that real court pixels survived
            // the effect. Composited HTML labels never contribute to this read.
            if (effects && ((hit && g.ball.critical) || stats.frames % 275 === 0)) {
              pixels.fill(0)
              gl.readPixels(
                (gl.drawingBufferWidth >> 1) - 8,
                (gl.drawingBufferHeight >> 1) - 8,
                16,
                16,
                gl.RGBA,
                gl.UNSIGNED_BYTE,
                pixels,
              )
              check(
                pixels.some((v, i) => i % 4 !== 3 && v > 12),
                'blank court',
              )
              stats.readbacks++
            }
            stats.drawMs += performance.now() - t
            stats.draws++
            stats.maxCalls = Math.max(stats.maxCalls, renderer.info.render.calls)
            stats.maxTriangles = Math.max(stats.maxTriangles, renderer.info.render.triangles)
            const list = renderer.renderLists.get(scene, 0)
            for (const group of [list.opaque, list.transparent, list.transmissive])
              for (const item of group)
                check(
                  item.object.matrixWorld.elements.every(Number.isFinite),
                  'transform ' + item.object.name,
                )
            check(camera.projectionMatrix.elements.every(Number.isFinite), 'projection')
          }
          const fps = 30
          resetTime(0)
          try {
            for (let i = 1; i <= fps * 1000; i++) {
              stats.frames = i
              Math.random = gameRandom
              me.think()
              Math.random = sceneRandom
              frame((i * 1000) / fps)
              if (g.phase === 'play') active.add(g.doubles.active)
              check(g.doubles.active === match.active, 'seat')
              check(g.score[0] === match.score[0] && g.score[1] === match.score[1], 'score')
              check(Number.isFinite(g.ball.x + g.ball.y + g.ball.z), 'ball')
              if (document.getElementById('matchResult').open) break
            }
            check(g.phase === 'over', 'termination')
            check(active.size === 4, 'missing rotation')
            check(replay.tape.finished && !replay.tape.full, 'recording')
            check(renderer.getContext().getError() === 0, 'webgl')
          } finally {
            renderer.render = render
          }
          stats.score = g.score
          stats.cpuMs = Math.round(performance.now() - start - stats.drawMs)
          stats.readMs = Math.round(stats.readMs)
          stats.drawMs = Math.round(stats.drawMs)
          stats.memory = [
            renderer.info.memory.geometries,
            renderer.info.memory.textures,
            renderer.info.programs.length,
          ]
          return stats
        },
        { lineup, index, pass, fast, frames, effects },
      )
      if (process.env.RALLY_PROFILE) {
        const { profile } = await cdp.send('Profiler.stop')
        const names = new Map(),
          parents = new Map(),
          totals = new Map(),
          self = new Map()
        for (const n of profile.nodes) {
          const f = n.callFrame
          names.set(n.id, (f.functionName || '(inline)') + '@' + (f.lineNumber + 1))
          for (const child of n.children ?? []) parents.set(child, n.id)
        }
        for (const id of profile.samples) {
          let node = id
          const name = names.get(id)
          self.set(name, (self.get(name) ?? 0) + 1)
          const chain = new Set()
          while (node && !chain.has(node)) {
            chain.add(node)
            const label = names.get(node)
            totals.set(label, (totals.get(label) ?? 0) + 1)
            node = parents.get(node)
          }
        }
        console.log(
          profile.samples.length +
            ' samples\n' +
            [...totals]
              .sort((a, b) => b[1] - a[1])
              .slice(0, 49)
              .map(([key, total]) => [key, self.get(key) ?? 0, total].join(' '))
              .join('\n'),
        )
        await cdp.send('Profiler.disable')
      }
      const after = await metrics()
      result.layouts = after.LayoutCount - before.LayoutCount
      result.restyles = after.RecalcStyleCount - before.RecalcStyleCount
      result.layoutMs = Math.round(1000 * (after.LayoutDuration - before.LayoutDuration))
      result.styleMs = Math.round(1000 * (after.RecalcStyleDuration - before.RecalcStyleDuration))
      console.log(JSON.stringify(result))
      assert.deepEqual(errors, [])
      assert.deepEqual(result.errors, [])
      assert.ok(result.draws > 2)
      if (effects) assert.ok(result.readbacks >= result.critical)
      if (index === 0) assert.ok(result.critical > 0)
      if (dir && pass === 0) await p.screenshot({ path: dir + '/series-' + index + '.png' })
      if (pass)
        for (const k of ['score', 'frames', 'contacts', 'critical', 'casts', 'rallies', 'draws'])
          assert.deepEqual(result[k], sampled[index][k], k + ' of ' + lineup)
      else sampled.push(result)
      if (pass && index === Math.min(limit, cases.length) - 1) {
        const peak = sampled.at(-1).memory
        for (let i = 0; i < peak.length; i++)
          assert.ok(
            result.memory[i] <= peak[i] + 3,
            'repeat lineups should reuse resources ' + peak + ' vs ' + result.memory,
          )
      }
    }
  }
} finally {
  await browser.close()
}
