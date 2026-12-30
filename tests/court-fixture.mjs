// The driver is appended to an in-memory build, never to the game distributed
// to players. Use it to examine a single, fixed point with no clock drift.
import { readFile } from 'node:fs/promises'
import { build } from 'esbuild'
import { dismissUpdate } from './dismiss-update.mjs'

let source
async function testBuild() {
  const { outputFiles } = await build({
    stdin: {
      contents:
        (await readFile('src/main.js', 'utf8')) +
        '\nimport { SeatBot as TestDriver } from "./partner-practice.js"\n' +
        'window.courtTest = () => ({game, draw, dt, renderer, scene, stands, camera, replay, hud, frame, paused, localStep, localTable, look,' +
        'runTeam(settings) { selectedId=settings.lineup[0]; beginPartners(settings); return new TestDriver(localTable.match,0,1) },' +
        'resetTime(now) { last=now; acc=0 }})',
      resolveDir: process.cwd() + '/src',
    },
    bundle: true,
    minify: !process.env.RALLY_PROFILE,
    write: false,
    loader: { '.glb': 'binary' },
  })
  return outputFiles[0].text
}

export async function fixedCourt(browser, width, height, touch = false, options = {}) {
  source ??= await testBuild()
  const p = await browser.newPage({
    viewport: { width, height },
    hasTouch: touch,
    isMobile: touch,
    reducedMotion: 'reduce',
    ...options,
  })
  p.setDefaultTimeout(15000)
  const errors = []
  p.on('pageerror', (e) => {
    errors.push(e.message)
    console.error(e.message)
  })
  await p.addInitScript(() => {
    window.requestAnimationFrame = () => 0
    Math.random = () => 0.5
  })
  await p.route('http://localhost/**', (r) => {
    const file = new URL(r.request().url()).pathname.slice(1)
    if (file === 'rally.js') return r.fulfill({ contentType: 'text/javascript', body: source })
    if (/^(index\.html|style\.css|assets\/[a-zA-Z0-9_-]+\.(webp|mp3|jpg))$/.test(file))
      return r.fulfill({ path: file })
    return r.fulfill({ status: 404 })
  })
  await p.goto('http://localhost/index.html?touch=' + Number(touch))
  await dismissUpdate(p)
  await p.click('#homeQuick')
  const paint = () => p.evaluate(() => window.courtTest().draw(0.016))
  await paint()
  return { p, errors, paint }
}
