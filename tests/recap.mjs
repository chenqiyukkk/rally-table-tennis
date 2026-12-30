import assert from 'node:assert/strict'
import { mkdir, readFile } from 'node:fs/promises'
import { chromium } from 'playwright-core'
import { fixedCourt } from './court-fixture.mjs'
import { MatchTape } from '../src/replay.js'
import { pointIndex } from '../src/recap.js'

const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
const dir = process.env.RALLY_SCREENSHOTS
if (dir) await mkdir(dir, { recursive: true })
const inspect = process.argv.includes('--inspect')
try {
  const { p, errors } = await fixedCourt(browser, 1280, 720)
  const snap = async (name) => {
    if (dir) await p.screenshot({ path: dir + '/' + name + '.png', animations: 'disabled' })
  }
  // Prepare a known 11-7 game through the production recording API.
  await p.evaluate(() => {
    const { game: g, replay, draw } = window.courtTest()
    replay.reset()
    g.reset(1)
    const add = () => replay.tape.capture(g, 0.1)
    add()
    for (const [i, side] of [1, 1, -1, 1, -1, -1, -1, 1, 1, 1, 1, -1, 1, -1, -1, 1, 1, 1].entries()) {
      g.ready()
      add()
      g.start(0.3)
      add()
      const n = i === 13 ? 9 : (i % 5) + 1
      for (let hit = 1; hit <= n; hit++) {
        g.phase = 'play'
        g.rally = hit
        g.receiver = hit % 2 ? -g.server : g.server
        g.last = hit === 1 ? '发球' : '反手相持'
        Object.assign(g.ball, {
          x: 0,
          y: 1.1,
          z: -0.4 * g.receiver,
          vx: 0,
          vy: 0,
          vz: g.receiver * (i === 11 ? 27.5 : 10),
        })
        add()
        g.ball.z = 0.15 * g.receiver
        add()
      }
      g.point(side, '回球出界')
      if (g.timeout) g.tick(g.timeout.remaining + 0.1)
      add()
      add()
    }
    draw(0)
  })
  assert.ok(await p.isVisible('#matchResult'))
  assert.equal(await p.innerText('#resultMine'), '11')
  assert.ok(await p.isVisible('#recap'), 'post-match review panel should be available')
  assert.match(await p.innerText('#recap'), /9 拍/)
  assert.match(await p.innerText('#recap'), /99/)
  assert.match(await p.innerText('#recap'), /18 分/)
  const layout = async (dialog, label) => {
    for (const [width, height, touch] of [
      [1280, 720, false],
      [390, 844, true],
      [844, 390, true],
      [568, 320, true],
      [320, 568, true],
      [800, 600, false],
    ]) {
      await p.setViewportSize({ width, height })
      await p.evaluate((t) => document.documentElement.classList.toggle('touch-play', t), touch)
      const issues = await p.evaluate((id) => {
        const e = document.getElementById(id)
        const list = []
        if (e.scrollWidth > e.clientWidth + 1) list.push('scrollX')
        if (e.scrollHeight > e.clientHeight + 2) list.push('scrollY ' + (e.scrollHeight - e.clientHeight))
        for (const b of e.querySelectorAll('button, a, select, strong, #replayTime')) {
          if (!b.offsetWidth || b.tagName === 'SELECT') continue
          const r = b.getBoundingClientRect()
          if (r.left < 0 || r.right > innerWidth || b.scrollWidth > b.clientWidth + 2)
            list.push(b.id + ' clipped')
        }
        return list
      }, dialog)
      await snap(width + '-' + label)
      if (inspect) console.log(width, label, issues)
      else assert.deepEqual(issues, [], width + ' ' + label + ': ' + issues)
    }
    await p.setViewportSize({ width: 1280, height: 720 })
    await p.evaluate(() => document.documentElement.classList.remove('touch-play'))
  }
  await layout('matchResult', 'recap')
  assert.ok(await p.isHidden('#recapMap'), 'older tapes have no measured contacts')
  assert.ok(await p.isVisible('#togglePlayers'))
  await p.click('#togglePlayers')
  assert.equal(await p.locator('#racketRows button').count(), 2)
  assert.match(await p.innerText('#racketRows'), /99/)
  await layout('matchResult', 'rackets')
  await p.click('#racketRows button:first-child')
  assert.equal(await p.inputValue('#replayPoint'), '11')
  await p.click('#replayClose')
  await p.click('#togglePlayers')
  assert.ok(await p.isVisible('#pointChart'))
  await p.evaluate(() => {
    const frames = new Map()
    let serial = 0,
      now = 0
    window.requestAnimationFrame = (cb) => {
      frames.set(++serial, cb)
      return serial
    }
    window.cancelAnimationFrame = (id) => frames.delete(id)
    window.advanceReplay = (steps) => {
      now = Math.max(now, performance.now())
      for (let i = 1; i <= steps; i++) {
        now += 250
        const queue = Array.from(frames.values())
        frames.clear()
        for (const callback of queue) callback(now)
      }
    }
  })
  await p.focus('#pointChart')
  await p.keyboard.press('Home')
  await p.keyboard.press('ArrowRight')
  assert.match(await p.innerText('#pointReadout'), /第 2 分/)
  await p.keyboard.press('Enter')
  assert.equal(await p.inputValue('#replayPoint'), '1')
  await p.click('#replayClose')
  await p.click('#watchLongest')
  assert.equal(await p.inputValue('#replayPoint'), '13')
  assert.match(await p.innerText('#replayExport'), /这一分/)
  assert.equal(await p.inputValue('#replaySpeed'), '0.5')
  await layout('replayDialog', 'chapter')
  const seek = p.locator('#replaySeek')
  const position = () => seek.evaluate((el) => [+el.min, +el.max, +el.value])
  const [from, to, at] = await position()
  assert.ok(from > 0 && to > from && Math.abs(at - from) < 0.001)
  await p.click('#replayNext')
  assert.equal(await p.inputValue('#replayPoint'), '14')
  assert.ok((await position())[0] >= to)
  await p.click('#replayPrev')
  assert.equal(await p.inputValue('#replayPoint'), '13')
  await p.click('#replayLoop')
  assert.equal(await p.getAttribute('#replayLoop', 'aria-pressed'), 'true')
  await p.evaluate(() => window.advanceReplay(20))
  const afterLoop = (await position())[2]
  assert.ok(afterLoop > from && afterLoop < from + 0.5, 'loop starts at the selected toss again')
  await p.click('#replayLoop')
  await p.evaluate(() => window.advanceReplay(25))
  assert.equal(await p.innerText('#replayPlay'), '播放')
  assert.ok(Math.abs((await position())[2] - to) < 0.001)
  const [file] = await Promise.all([p.waitForEvent('download'), p.click('#replaySave')])
  const bytes = await readFile(await file.path())
  const report = pointIndex(await MatchTape.open(new Blob([bytes])))
  assert.equal(report.points.length, 18, 'lightweight replay always includes the whole tape')
  assert.equal(report.longest, 13)
  assert.equal(report.fastest, 11)
  assert.equal(report.streak, 4)
  assert.equal(report.complete, true)
  assert.ok(Math.abs(report.points[13].from - from) < 1e-4)
  if (!inspect) {
    await p.evaluate(() => {
      document.getElementById('replayExport').click()
      document.getElementById('replayCancel').click()
    })
    await p.waitForSelector('#replayExport:enabled')
    assert.ok(await p.isHidden('#replayDownload'))
    assert.match(await p.innerText('#replayStatus'), /已取消/)
    await p.click('#replayExport')
    await p.waitForSelector('#replayDownload', { timeout: 90000 })
    const video = await p.locator('#replayDownload').evaluate(async (link) => {
      const video = document.createElement('video')
      video.muted = true
      video.src = link.href
      await new Promise((resolve, reject) => {
        video.onloadedmetadata = resolve
        video.onerror = reject
      })
      return {
        duration: video.duration,
        width: video.videoWidth,
        height: video.videoHeight,
        filename: link.download,
      }
    })
    assert.deepEqual([video.width, video.height], [960, 540])
    assert.match(video.filename, /P14\.(mp4|webm)$/)
    assert.ok(Math.abs(video.duration - (to - from)) < 0.08, JSON.stringify(video))
    console.log('Exported point', video)
  }
  await p.selectOption('#replayPoint', '-1')
  assert.equal((await position())[0], 0)
  assert.ok((await position())[1] > to)
  assert.ok(await p.isHidden('#replayDownload'))
  assert.ok(await p.isVisible('#replayExport'))
  await p.click('#replayClose')
  await p.click('#saveReplay')
  assert.equal(await p.inputValue('#replayPoint'), '-1')
  assert.equal(await p.getAttribute('#replayLoop', 'aria-pressed'), 'false')
  await p.click('#replayClose')
  await p.click('#resultHome')
  await p.setInputFiles('#replayFile', {
    name: 'recap.rally',
    mimeType: 'application/octet-stream',
    buffer: bytes,
  })
  await p.waitForSelector('#replayPoint')
  assert.equal(await p.locator('#replayPoint option').count(), 19)
  await p.selectOption('#replayPoint', '17')
  assert.ok(await p.isDisabled('#replayNext'))
  await p.click('#replayClose')
  assert.deepEqual(errors, [])
  console.log('Point navigation, compact layouts, clip boundaries, full tape and reimport passed.')
} finally {
  await browser.close()
}
