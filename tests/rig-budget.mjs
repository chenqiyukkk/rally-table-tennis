import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { build } from 'esbuild'
import { chromium } from 'playwright-core'

const bundle = await build({
  stdin: {
    resolveDir: process.cwd() + '/tests',
    contents:
      (await readFile('tests/poses.js', 'utf8')) +
      '\nwindow.fixture={T,scene,player,cpu,athletes,handedness}',
  },
  bundle: true,
  loader: { '.glb': 'binary' },
  write: false,
})
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
try {
  const p = await browser.newPage()
  await p.setContent('<!doctype html><body></body>')
  await p.addScriptTag({ content: bundle.outputFiles[0].text })
  await p.waitForFunction(() => window.fixture?.scene.getObjectByName('Bip01_R_Hand'))
  const result = await p.evaluate(() => {
    const { T, scene, player, cpu, athletes, handedness } = window.fixture
    const matrices = []
    const prototype = T.Object3D.prototype
    const original = prototype.updateWorldMatrix
    let calls = 0,
      peak = 0,
      poses = 0
    prototype.updateWorldMatrix = function (...args) {
      calls++
      return original.apply(this, args)
    }
    try {
      for (const style of ['classic', 'cel', 'anime']) {
        document.documentElement.dataset.renderStyle = style
        for (const side of [1, -1])
          for (const id of ['ma', 'dazuo', 'gojo', 'sukuna'])
            for (const hand of [1, -1]) {
              const update = side === 1 ? player : cpu
              const root = scene.children.filter((o) => o.isGroup)[side === 1 ? 0 : 1]
              const p = {
                x: side * 0.17,
                z: side * 2.5,
                vx: 0.42,
                vz: -0.3,
                phase: 0.18,
                grip: hand,
                wind: 0,
              }
              const hit = {
                x: p.x + (hand > 0 ? 0.41 : -0.14) * side * handedness(id),
                y: 0.35,
                z: 2.11 * side,
                label: '放高球',
                power: 0.46,
                hand,
                time: 3,
              }
              const ball = { ...hit, vz: -4 * side, vy: 1 }
              for (const time of [2.4, 2.81, 2.96, 3, 3.08, 3.27]) {
                p.crouch = time < 2.9 ? 0.15 : 0.7
                p.swing = time > 2.9 ? hit : null
                const before = calls
                update({ ...p }, ball, time, false, false, 0, 0, 0, null, null, null, athletes[id].track, id)
                peak = Math.max(peak, calls - before)
                poses++
                scene.updateMatrixWorld(true)
                root.traverse((o) => {
                  if (o.name.startsWith('Bip01') || o.name === 'Racket')
                    matrices.push(...o.matrixWorld.elements)
                })
              }
            }
      }
    } finally {
      prototype.updateWorldMatrix = original
    }
    return { matrices, calls, poses, peak }
  })
  const { matrices, calls, poses, peak } = result
  assert.ok(matrices.length > 16 * 12 * poses)
  assert.ok(matrices.every(Number.isFinite))
  const digest = createHash('sha256')
    .update(Buffer.from(new Float64Array(matrices).buffer))
    .digest('hex')
  console.log(JSON.stringify({ poses, peak, calls, transforms: matrices.length / 16, digest }))
  assert.ok(peak < 140, 'avoid re-walking the whole chain at each joint')
} finally {
  await browser.close()
}
