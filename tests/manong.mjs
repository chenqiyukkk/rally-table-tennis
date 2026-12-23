// Drive a real game at exact points in the rally without adding any test
// interfaces to the published client or submitting results to a real board.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { build } from 'esbuild'
import { chromium } from 'playwright-core'
import { dismissUpdate } from './dismiss-update.mjs'

const { outputFiles } = await build({
  stdin: {
    contents: (await readFile('src/main.js', 'utf8')) +
      '\nwindow.testGame=()=>game;window.paint=draw;window.advance=ms=>frame(last+ms);window.testCamera=camera',
    resolveDir: process.cwd() + '/src',
  },
  bundle: true, write: false, loader: { '.glb': 'binary' },
})
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 760 }, reducedMotion: 'no-preference' })
  const errors = []
  page.on('pageerror', e => { errors.push(e.message); console.error(e) })
  page.setDefaultTimeout(12000)
  await page.addInitScript(() => { window.requestAnimationFrame = () => 0 })
  await page.route('http://localhost/**', route => {
    const file = new URL(route.request().url()).pathname.slice(1)
    if (file === 'rally.js') return route.fulfill({ contentType: 'application/javascript', body: outputFiles[0].text })
    if (/^(index\.html|style\.css|assets\/[a-z-]+\.(webp|mp3))$/.test(file)) return route.fulfill({ path: file })
    return route.fulfill({ status: 404 })
  })
  await page.routeWebSocket(/\/pvp$/, ws => ws.onMessage(() => ws.send('{"ranks":[]}')))
  const capture = async name => {
    if (process.env.CAPTURE) await page.screenshot({ path: '.deploy/hell-' + name + '.png' })
  }
  await page.goto('http://localhost/index.html')
  assert.deepEqual(errors, [])
  await dismissUpdate(page)
  await page.click('#homeSolo')
  await page.click('[data-level="3"]')
  await capture('menu')
  await page.click('#soloPractice')
  await page.evaluate(() => window.paint())
  assert.equal(await page.innerText('#theirAthlete'), '码农')
  assert.deepEqual(await page.locator('#theirResources b').allTextContents(), ['100', '100'])
  await capture('ready')
  await page.evaluate(() => {
    const g = window.testGame()
    Math.random = () => 0.08
    Object.assign(g, {
      phase: 'play', rally: 3, receiver: -1, remaining: 0, elapsed: 0.3,
      plan: { hand: 1, delay: 0.1, charge: 0.9, aim: 0.6 }, samples: [],
    })
    Object.assign(g.ball, { x: -0.39, y: 1.1, z: -1.5 })
    g.human.x = 0
    g.tryReturn()
    window.advance(77)
    window.advance(57)
  })
  assert.match(await page.innerText('#shot'), /会心/)
  await capture('critical')
  await page.evaluate(() => {
    const g = window.testGame()
    g.manong.shockNext = true
    g.score = [1, 0]
    g.point(1, '未能接到来球')
    window.paint(0.35)
  })
  assert.match(await page.innerText('#hellPassive'), /泣血.*−3.*−3/)
  assert.match(await page.innerText('#hellActive'), /下回合震荡/)
  assert.ok(await page.isHidden('#shockShade'))
  await capture('drain')
  await page.evaluate(() => {
    const g = window.testGame()
    g.ready()
    Math.random = () => 0.5
    g.start()
    g.tick(0.23)
    window.paint()
  })
  assert.ok(await page.isVisible('#shockShade'))
  assert.equal(await page.innerText('#hellActive'), '本回合震荡')
  await capture('shock')
  const rotation = () => page.evaluate(() => {
    window.paint()
    return window.testCamera.quaternion.toArray()
  })
  const shake = await rotation()
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const stable = await rotation()
  assert.notDeepEqual(shake, stable)
  assert.ok(await page.isVisible('#shockShade'))
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.evaluate(() => {
    const g = window.testGame()
    g.point(1, '未能接到来球')
    window.paint(0.5)
    for (const anim of document.querySelector('#inversion').getAnimations({subtree:true})) anim.finish()
  })
  assert.ok(await page.isHidden('#shockShade'))
  assert.equal(await page.innerText('#scoreBefore'), '3 ∶ 0')
  assert.equal(await page.innerText('#scoreAfter'), '0 ∶ 3')
  assert.equal(await page.innerText('#me'), '0')
  assert.equal(await page.innerText('#them'), '3')
  await capture('swap')
  await page.evaluate(() => { window.testGame().tick(2.2); window.paint() })
  assert.ok(await page.isHidden('#inversion'))
  assert.equal(await page.innerText('#hellActive'), '乾坤已用')
  await page.click('#homeButton')
  await page.click('#homeSolo')
  await page.click('[data-level="2"]')
  await page.click('#soloPractice')
  await page.evaluate(() => window.paint())
  assert.ok(await page.isHidden('#hellStatus'))
  assert.notEqual(await page.innerText('#theirAthlete'), '码农')
  assert.deepEqual(errors, [])
  console.log('Verified 码农, critical flight, drain, shock, reduced motion, score swap and difficulty cleanup.')
} finally {
  await browser.close()
}
