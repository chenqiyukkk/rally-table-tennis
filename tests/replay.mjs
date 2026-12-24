// Run the normal court and replay UI. Only the in-memory test bundle exposes
// the simulation, so a slow GPU cannot make us miss the match-point serve.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { setTimeout as delay } from 'node:timers/promises'
import { build } from 'esbuild'
import { chromium } from 'playwright-core'
import { MatchTape } from '../src/replay.js'
import { dismissUpdate } from './dismiss-update.mjs'

const { outputFiles } = await build({
  stdin: {
    contents: (await readFile('src/main.js', 'utf8')) + '\nwindow.courtForTest = () => ({ game, draw, dt })',
    resolveDir: process.cwd() + '/src',
  },
  bundle: true,
  minify: true,
  write: false,
  loader: { '.glb': 'binary' },
})
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, reducedMotion: 'reduce' })
  if (process.env.REPLAY_WEBM) {
    await page.addInitScript(() => {
      window.VideoEncoder = undefined
      const supports = MediaRecorder.isTypeSupported.bind(MediaRecorder)
      MediaRecorder.isTypeSupported = (mime) => mime.startsWith('video/webm') && supports(mime)
    })
  }
  const errors = []
  page.setDefaultTimeout(20000)
  page.on('pageerror', (e) => {
    errors.push(e.message)
    console.error(e)
  })
  await page.route('http://localhost/**', (route) => {
    const file = new URL(route.request().url()).pathname.slice(1)
    if (file === 'rally.js')
      return route.fulfill({ contentType: 'text/javascript', body: outputFiles[0].text })
    if (/^(index\.html|style\.css|assets\/[\w-]+\.(webp|jpg|mp3))$/.test(file))
      return route.fulfill({ path: file })
    return route.fulfill({ status: 404 })
  })

  async function matchPoint(humanServes) {
    const result = await page.evaluate((humanServes) => {
      const { game: g, draw, dt } = window.courtForTest()
      const random = Math.random
      try {
        Math.random = () => 0.35
        // The two scorelines select opposite servers. Let actual ball
        // physics, CPU returns and unreceived shots settle the last point.
        g.score = [humanServes ? 7 : 8, 10]
        g.server = humanServes ? 1 : -1
        g.ready()
        draw(0.05)
        let accumulator = 0
        const step = () => {
          accumulator += g.rate / 15
          while (accumulator >= dt) {
            g.tick(dt)
            accumulator -= dt
          }
          draw(1 / 15)
        }
        for (let i = 0; i < 240 && g.phase !== 'over'; i++) {
          if (g.phase === 'ready' && !g.timeout) {
            g.beginToss()
            if (g.server === 1) {
              for (let n = 0; n < 4; n++) step()
              g.releaseToss()
              g.press(1)
            }
          }
          step()
        }
        return { phase: g.phase, score: g.score, rally: g.rally }
      } finally {
        Math.random = random
      }
    }, humanServes)
    assert.equal(result.phase, 'over')
    assert.ok(result.rally > 0)
    await page.waitForSelector('#matchResult[open] #saveReplay')
    await page.click('#saveReplay')
    await page.waitForSelector('#replayDialog[open] #replayCanvas')
    assert.deepEqual(await page.locator('#replayCanvas').evaluate((c) => [c.width, c.height]), [960, 540])
    return result.score
  }
  async function download(selector, extension) {
    const [item] = await Promise.all([page.waitForEvent('download'), page.click(selector)])
    assert.match(item.suggestedFilename(), extension)
    const bytes = await readFile(await item.path())
    return { name: item.suggestedFilename(), bytes }
  }
  const seek = page.locator('#replaySeek')
  const duration = async () => Number(await seek.getAttribute('max'))
  async function capture(name) {
    if (!process.env.CAPTURE) return
    await seek.evaluate((input) => {
      input.valueAsNumber = Number(input.max) * 0.4
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await page.screenshot({ path: '.deploy/' + name + '.png' })
  }
  async function saveTape(score) {
    const file = await download('#replaySave', /\.rally$/i)
    assert.equal(file.bytes.subarray(0, 6).toString(), 'RALLY1')
    const tape = await MatchTape.open(new Blob([file.bytes]))
    assert.ok(Math.abs(tape.duration - (await duration())) < 0.1)
    assert.deepEqual(tape.sample(tape.duration).score, score)
    const samples = Array.from({ length: tape.count }, (_, i) => tape.sample(tape.row(i)[0]))
    assert.ok(samples.some((frame) => frame.phase === 'toss'))
    assert.ok(samples.some((frame) => frame.phase === 'play' && frame.rally > 0))
    return { file, samples }
  }
  async function verifyVideo({ name, bytes }) {
    const type = name.toLowerCase().endsWith('.mp4') ? 'video/mp4' : 'video/webm'
    await page.route('http://localhost/exported-video', (r) => r.fulfill({ body: bytes, contentType: type }))
    const decoded = await page.evaluate(async () => {
      const url = URL.createObjectURL(await (await fetch('/exported-video')).blob())
      const video = document.createElement('video')
      video.src = url
      video.muted = true
      let timeout
      try {
        // Decode the bytes that actually reached the download, independent
        // of the preview canvas or the encoder's output metadata.
        await new Promise((resolve, reject) => {
          timeout = setTimeout(() => reject(new Error('Video playback stalled')), 15000)
          video.onerror = () => reject(new Error(video.error.message))
          video.ontimeupdate = () => {
            if (video.currentTime > 0.2) resolve()
          }
          video.play().catch(reject)
        })
        const canvas = document.createElement('canvas')
        const ctx = canvas.getContext('2d')
        ctx.drawImage(video, 0, 0, 96, 54)
        const { data } = ctx.getImageData(0, 0, 96, 54)
        const pixels = new Uint32Array(data.buffer)
        return { width: video.videoWidth, height: video.videoHeight, colors: new Set(pixels).size }
      } finally {
        clearTimeout(timeout)
        video.pause()
        URL.revokeObjectURL(url)
      }
    })
    assert.deepEqual([decoded.width, decoded.height], [960, 540])
    assert.ok(decoded.colors > 50, 'Exported frames must contain a rendered match')
  }

  await page.goto('http://localhost/index.html')
  await dismissUpdate(page)
  await page.click('#homeSolo')
  await page.click('#soloPractice')
  const score = await matchPoint(true)
  const length = await duration()
  assert.ok(length > 1)
  const playing = () => page.waitForFunction(() => document.getElementById('replaySeek').valueAsNumber > 0.05)
  await playing()
  await page.click('#replayPlay')
  const pausedAt = await seek.inputValue()
  await delay(160)
  assert.equal(await seek.inputValue(), pausedAt, 'Pause must stop playback')
  await seek.press('Home')
  assert.equal(Number(await seek.inputValue()), 0)
  const opening = await page.locator('#replayCanvas').screenshot()
  await seek.press('End')
  assert.ok(Math.abs(Number(await seek.inputValue()) - length) < 0.1)
  const ending = await page.locator('#replayCanvas').screenshot()
  assert.ok(!ending.equals(opening), 'Seeking must change the replay image')
  await seek.press('Home')
  await page.click('#replayPlay')
  await playing()
  const first = await saveTape(score)
  assert.ok(first.samples.some((frame) => frame.score[0] === 7 && frame.human.swing))
  await capture('v230-preview')
  await page.click('#replayExport')
  await page.waitForSelector('#replayDownload', { timeout: 120000 })
  const video = await download('#replayDownload', /\.(mp4|webm)$/i)
  if (process.env.REPLAY_WEBM) assert.match(video.name, /\.webm$/i)
  await verifyVideo(video)
  await page.click('#replayClose')
  await page.click('#rematch')
  assert.deepEqual(await page.evaluate(() => window.courtForTest().game.score), [0, 0])
  const newScore = await matchPoint(false)
  assert.ok(await page.isHidden('#replayDownload'), 'Old video must be cleared on a rematch')
  const next = await saveTape(newScore)
  assert.ok(next.samples.some((frame) => frame.ai.swing))
  assert.ok(
    next.samples.every((frame) => frame.score[0] !== 7),
    'Rematch contains the previous game',
  )
  await page.click('#replayClose')
  await page.click('#resultHome')

  // A fresh document has no previous recording in memory.
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('http://localhost/index.html?touch=1')
  await dismissUpdate(page)
  const [picker] = await Promise.all([page.waitForEvent('filechooser'), page.click('#homeReplay')])
  assert.equal(await picker.element().getAttribute('id'), 'replayFile')
  await picker.setFiles({
    name: first.file.name,
    mimeType: 'application/octet-stream',
    buffer: first.file.bytes,
  })
  await page.waitForSelector('#replayDialog[open] #replayCanvas')
  assert.ok(Math.abs((await duration()) - length) < 0.1)
  await playing()
  await capture('v230-replay-port')
  await page.setViewportSize({ width: 844, height: 390 })
  await capture('v230-replay-land')
  await page.click('#replayClose')
  assert.ok(await page.isVisible('#homeMenu[open]'))
  assert.deepEqual(errors, [])
  console.log(
    'Replay passed: seek, pause, .rally round trip, new match reset and 960×540 video playback.',
    video.name,
  )
} finally {
  await browser.close()
}
