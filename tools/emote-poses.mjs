import { chromium } from 'playwright-core'
import { build } from 'esbuild'
import { writeFile } from 'node:fs/promises'

// Use a single sheet in the editor. Hovering scrubs a row without starting
// another 3D renderer. The larger preview uses the player's own live rig.
const bundle = await build({
  stdin: {
    resolveDir: process.cwd(),
    contents: `
    import * as T from 'three'
    import { makeAthlete } from './src/athlete.js'
    import { emotes } from './src/emotes.js'
    const scene = new T.Scene()
    const pose = makeAthlete(scene, false)
    const key = new T.DirectionalLight(0xfff6ee, 2.6)
    key.position.set(-2, 4, -3)
    const rim = new T.DirectionalLight(0x93dcff, 3.8)
    rim.position.set(1, 3, 3)
    scene.add(key, rim, new T.HemisphereLight(0xffffff, 0xc9e3ff, 1.75))
    const camera = new T.OrthographicCamera(-1.09, 1.09, 1.09, -1.09, 0.1, 12)
    const renderer = new T.WebGLRenderer({ antialias: true, alpha: true })
    const size = 144, frames = 20
    renderer.setSize(size * 2, size * 2)
    const canvas = document.createElement('canvas')
    canvas.width = frames * size
    canvas.height = Object.keys(emotes).length * size
    const ctx = canvas.getContext('2d')
    ctx.imageSmoothingQuality = 'high'
    const p = { x: 0, z: 2, vx: 0, vz: 0, phase: 0, grip: 1, wind: 0 }
    const ball = { x: 0, y: 1.39, z: 0.2, vy: 0, vz: 0 }
    window.sheet = () => {
      for (const [row, {id, duration}] of Object.values(emotes).entries()) {
        const angle = { bow: 0.94, beckon: -0.48, listen: -0.52, flex: 0.24 }[id] ?? 0.12
        camera.position.set(4 * Math.sin(angle), 1.44, 1.9 - 4 * Math.cos(angle))
        camera.lookAt(0, 0.96, 1.9)
        for (let col = 0; col < frames; col++) {
          const age = duration * col / frames
          p.emote = { id, age }
          pose(p, ball, row * 3 + age, false, false, 0, 0, 0, null, null, null, 1, 'ma')
          renderer.render(scene, camera)
          ctx.drawImage(renderer.domElement, col * size, row * size, size, size)
        }
      }
      return canvas.toDataURL('image/webp', 0.93)
    }
    `,
  },
  bundle: true,
  loader: { '.glb': 'binary' },
  write: false,
})
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
try {
  const page = await browser.newPage()
  await page.addScriptTag({ content: bundle.outputFiles[0].text })
  await page.waitForSelector('html[data-athlete]', { state: 'attached' })
  const url = await page.evaluate(() => window.sheet())
  await writeFile('assets/emote-poses.webp', Buffer.from(url.split(',')[1], 'base64'))
} finally {
  await browser.close()
}
