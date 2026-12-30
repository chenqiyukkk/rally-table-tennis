// Exercise the shipped game, including file:// play. Pixel samples come from
// each canvas itself, so a different menu label cannot pass the visual check.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { Game } from '../src/game.js'
import { MatchTape } from '../src/replay.js'
import { dt } from '../src/physics.js'
import { dismissUpdate } from './dismiss-update.mjs'

const entry = new URL(process.env.RALLY_TEST_URL || '../index.html', import.meta.url)
const browser = await chromium.launch({
  channel: process.env.RALLY_BROWSER_CHANNEL || 'chrome',
  args: ['--enable-unsafe-swiftshader'],
})
const errors = []
const storageKey = 'rally.renderStyle'
const scene = '#court canvas'
const home = '#homeRenderStyle'
const selector = (mode) => '#renderStyle button[data-style="' + mode + '"]'

async function start(options) {
  const page = await browser.newPage({ ...options, reducedMotion: 'reduce' })
  page.setDefaultTimeout(20000)
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (
      m.type() === 'error' ||
      /GL_INVALID|INVALID_OPERATION|INVALID_VALUE|Shader Error|GL_OUT_OF_MEMORY/i.test(m.text())
    )
      errors.push(m.text())
  })
  await page.addInitScript(() => {
    // Pause between frames as in browser.mjs to make serving independent of
    // GPU speed. A draw and a read must run within the same browser turn.
    let now,
      id = 0
    const callbacks = new Map()
    window.requestAnimationFrame = (fn) => {
      callbacks.set(++id, fn)
      return id
    }
    window.cancelAnimationFrame = (id) => callbacks.delete(id)
    window.advance = (n, resync) => {
      if (resync) now = Math.max(now ?? 0, performance.now())
      now ??= performance.now()
      for (let i = 0; i < n; i++) {
        now += 1000 / 30
        for (const [id, fn] of [...callbacks]) if (callbacks.delete(id)) fn(now)
      }
    }
  })
  return page
}

async function checkMode(page, style) {
  assert.equal(await page.locator('html').getAttribute('data-render-style'), style)
  assert.equal(await page.locator(scene).getAttribute('data-render-style'), style)
  assert.equal(await page.locator(selector(style)).getAttribute('aria-pressed'), 'true')
  const prefix = style === 'classic' ? 'assets/' : 'assets/' + style + '-'
  assert.equal(await page.getAttribute('.blue-shot', 'src'), prefix + 'ma-shot.webp')
  assert.equal(await page.getAttribute('.red-shot', 'src'), prefix + 'fan-shot.webp')
  assert.equal(await page.getAttribute('#homePortrait', 'src'), prefix + 'ma.webp')
}

async function visit(page, mode, preview) {
  const url = new URL(entry)
  if (preview) url.searchParams.set('style', preview)
  await page.goto(url.href)
  await dismissUpdate(page)
  await page.locator('#homeMenu[open] ' + home).waitFor()
  await page
    .locator('html[data-athlete="stick"][data-opponent="stick"][data-xiaolan="ready"]')
    .waitFor({ state: 'attached' })
  await checkMode(page, mode)
}

async function pixels(page, target = scene, select) {
  const samples = await page.locator(target).evaluate((canvas, select) => {
    // Pause-menu switches should draw immediately, without any simulation ticks.
    // The roster preview uses performance.now() and throttles to 24 fps.
    if (select) document.querySelector(select).click()
    else if (canvas.id === 'characterModel') window.advance(2, true)
    else window.advance(1)
    if (canvas.id !== 'replayCanvas') {
      const gl = canvas.getContext('webgl2')
      if (!gl || gl.isContextLost() || gl.getError() !== gl.NO_ERROR) throw Error('WebGL context error')
    }
    const image = document.createElement('canvas')
    image.width = 128
    image.height = 72
    const ctx = image.getContext('2d')
    ctx.drawImage(canvas, 0, 0, image.width, image.height)
    return [...ctx.getImageData(0, 0, image.width, image.height).data]
  }, select)
  const red = samples.filter((_, i) => i % 4 === 0)
  assert.ok(Math.max(...red) - Math.min(...red) > 100, target + ' frame is blank')
  return samples
}

function compare(a, b, label, restore = false) {
  let count = 0
  for (let i = 0; i < a.length; i += 4) {
    if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 30) count++
  }
  const percent = (400 * count) / a.length
  console.log(label, percent.toFixed(1) + '% of samples changed')
  if (restore) assert.ok(percent < 0.5, label + ' drifted when toggling back')
  else assert.ok(percent > 2, label + ' did not materially change')
}

async function recording() {
  const game = new Game(),
    tape = new MatchTape()
  game.start(0.3)
  for (let i = 0; i < 60; i++) {
    if (game.canServe) {
      game.press(1)
      game.release(1)
    }
    for (let j = 0; j < 4; j++) game.tick(dt)
    tape.capture(game, 1 / 60)
  }
  assert.ok(tape.finish(game) && game.rally > 0)
  return {
    name: 'serve.rally',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from(await tape.file().arrayBuffer()),
  }
}

async function replay(page, tape) {
  await page.setInputFiles('#replayFile', tape)
  await page.locator('#replayDialog[open]').waitFor()
  assert.ok(await page.isEnabled('#replaySeek'), await page.innerText('#replayStatus'))
  await page.locator('#replaySeek').evaluate((el) => {
    el.value = '0.55'
    el.dispatchEvent(new Event('input', { bubbles: true }))
  })
  const picture = await pixels(page, '#replayCanvas')
  await page.click('#replayClose')
  return picture
}

// Probe the players independently of the arena, reusing the same WebGL
// context as we switch between the custom match skin and the base model.
async function roster(page) {
  await page.click('#homeCharacters')
  const pictures = []
  for (const id of ['ma', 'fan']) {
    await page.click('[data-profile="' + id + '"]')
    pictures.push(await pixels(page, '#characterModel'))
    await page.click('#backCharacters')
  }
  await page.click('#closeCharacters')
  return pictures
}

try {
  const page = await start({ viewport: { width: 1280, height: 720 } })
  await visit(page, 'anime')
  const drawn = await roster(page)
  const tape = await recording()
  const animeReplay = await replay(page, tape)
  await page.click(home)
  await checkMode(page, 'cel')
  const previous = await roster(page)
  compare(drawn[0], previous[0], 'XiaoLan, new vs previous')
  compare(drawn[1], previous[1], 'Orange, new vs previous')
  const celReplay = await replay(page, tape)
  compare(animeReplay, celReplay, 'Replay, same tape in anime and cel')
  await page.click(home)
  await checkMode(page, 'classic')
  const original = await roster(page)
  compare(drawn[0], original[0], 'XiaoLan portrait')
  compare(drawn[1], original[1], 'Orange portrait')
  compare(celReplay, await replay(page, tape), 'Replay, same tape and timestamp')
  await visit(page, 'classic')
  await visit(page, 'cel', 'cel')
  assert.equal(await page.evaluate((key) => localStorage.getItem(key), storageKey), 'classic')
  await visit(page, 'classic')
  await page.click(home)
  await visit(page, 'anime')
  await page.click('#homeSolo')
  await page.click('#soloPractice')
  const key = (cmd) => page.keyboard.press(cmd)
  const step = (n = 1) => page.evaluate((n) => window.advance(n), n)
  const mode = async (style, theme) => {
    await key('Escape')
    await page.locator('#menu[open]').waitFor()
    await page.click(selector(style))
    await checkMode(page, style)
    await page.click('#arenaTheme button[data-arena="' + theme + '"]')
    await page.click('#resume')
    return pixels(page)
  }
  await step(2)
  assert.equal(await page.getAttribute(scene, 'data-view'), 'third')
  await key('Escape')
  await page.locator('#menu[open]').waitFor()
  assert.equal(await page.getAttribute('#arenaTheme [aria-pressed="true"]', 'data-arena'), 'night')
  const before = await pixels(page, scene, selector('classic'))
  const changed = await pixels(page, scene, selector('cel'))
  const illustrated = await pixels(page, scene, selector('anime'))
  const after = await pixels(page, scene, selector('classic'))
  compare(illustrated, changed, 'Paused, anime vs cel')
  compare(before, changed, 'Paused switch')
  compare(before, after, 'Paused switch back', true)
  await page.locator('#menu[open] #resume').click()
  const cel = await mode('cel', 'classic')
  const anime = await mode('anime', 'classic')
  compare(anime, cel, 'Third person, anime vs cel')
  const classic = await mode('classic', 'classic')
  compare(cel, classic, 'Third person, classic arena')
  const winter = await mode('classic', 'christmas')
  compare(winter, classic, 'Classic, winter vs. classic arena')
  const night = await mode('classic', 'night')
  compare(night, winter, 'Riverside vs winter')
  compare(night, classic, 'Riverside vs classic arena')
  assert.equal(await page.evaluate(() => localStorage.getItem('rally.arena.v1')), 'night')
  const nightAnime = await mode('anime', 'night')
  compare(nightAnime, night, 'Riverside, anime vs classic')
  compare(nightAnime, anime, 'Anime, riverside vs classic arena')
  await mode('classic', 'christmas')
  await key('v')
  const first = await pixels(page)
  assert.equal(await page.getAttribute(scene, 'data-view'), 'first')
  const firstCel = await mode('cel', 'christmas')
  compare(firstCel, first, 'First person, winter arena')
  const firstAnime = await mode('anime', 'christmas')
  compare(firstAnime, firstCel, 'First person, anime vs cel in winter')
  assert.equal(await page.getAttribute(scene, 'data-view'), 'first')
  await key('v')
  await key('e')
  await key('e')
  await step(3)
  assert.equal(await page.innerText('#kind'), '勾手发球')
  const ready = await pixels(page)
  await key('Space')
  await step()
  await page.mouse.click(640, 360)
  await step(5)
  compare(ready, await pixels(page), 'Hook serve in motion')
  for (let i = 0; i < 60 && !(await page.innerText('#shot')).startsWith('1 拍'); i++) await step()
  assert.match(await page.innerText('#shot'), /^1 拍/)
  await page.close()

  const phone = await start({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true })
  await visit(phone, 'classic', 'classic')
  await phone.evaluate((key) => {
    const set = Storage.prototype.setItem
    Storage.prototype.setItem = function (k, v) {
      if (k === key) throw new DOMException('Storage blocked', 'QuotaExceededError')
      return set.call(this, k, v)
    }
  }, storageKey)
  await phone.tap(home)
  await checkMode(phone, 'anime')
  await phone.tap('#homeSolo')
  await phone.tap('#soloPractice')
  await pixels(phone)
  await checkMode(phone, 'anime')
  await phone.close()
  assert.deepEqual(errors, [])
  console.log('Render style switches, persistence, replay, serve and touch passed')
} finally {
  if (errors.length) console.error(errors)
  await browser.close()
}
