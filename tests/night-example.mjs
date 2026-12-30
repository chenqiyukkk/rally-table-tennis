import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { readFile } from 'node:fs/promises'
import { MatchTape } from '../src/replay.js'
import { pointIndex } from '../src/recap.js'
import { lostReturns } from '../src/replay-drill.js'

const dir = process.env.RALLY_SCREENSHOTS
const root = resolve(process.argv[2] || '.')
const file = pathToFileURL(join(root, 'index.html')).href
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
const errors = []
const check = (p) => p.on('pageerror', (e) => errors.push(e.message))
try {
  const p = await browser.newPage({ hasTouch: true, isMobile: true, offline: true, reducedMotion: 'reduce' })
  p.setDefaultTimeout(12000)
  check(p)
  let requests = 0
  p.on('request', (r) => {
    assert.ok(!/^https?:/.test(r.url()), 'local replay cannot depend on a server')
    if (r.url().includes('night-match.js')) requests++
  })
  await p.goto(file + '#try=library')
  await p.waitForSelector('#libraryAuto:enabled')
  assert.ok(await p.isVisible('#libraryExample'), 'sample rally should be available on a new install')
  for (const [width, height] of [
    [1280, 720],
    [800, 600],
    [320, 568],
    [360, 640],
    [390, 844],
    [568, 320],
    [844, 390],
  ]) {
    await p.setViewportSize({ width, height })
    const issues = await p.locator('#replayLibrary').evaluate((d) =>
      [d, ...d.querySelectorAll('.library-heading,button,h2')]
        .filter((e) => {
          const r = e.getBoundingClientRect()
          return (
            r.right > innerWidth + 1 ||
            r.left < -1 ||
            r.bottom > innerHeight + 1 ||
            e.scrollWidth > e.clientWidth + 1 ||
            e.scrollHeight > e.clientHeight + 2
          )
        })
        .map((e) => [
          e.id || e.className || e.tagName,
          e.scrollWidth,
          e.clientWidth,
          e.scrollHeight,
          e.clientHeight,
        ]),
    )
    assert.deepEqual(issues, [], JSON.stringify({ width, issues }))
    if (dir) await p.screenshot({ path: join(dir, width + '-demo.png') })
  }
  assert.equal(requests, 0)
  assert.ok(await p.isVisible('#libraryHighlight'), 'empty recent list should offer a playable rally')
  await p.tap('#libraryHighlight')
  await p.waitForSelector('#replayDialog[open]')
  assert.equal(await p.inputValue('#replayPoint'), '13')
  assert.match(await p.innerText('#replayPoint option:checked'), /18 拍/)
  assert.equal(await p.innerText('#replayDrill'), '练这球')
  await p.tap('#replayClose')
  await p.waitForSelector('#libraryAuto:enabled')
  await p.tap('#libraryPinned')
  await p.waitForSelector('#libraryPinned[aria-pressed=true]')
  assert.ok(await p.isHidden('#libraryHighlight'))
  await p.tap('#libraryRecent')
  await p.waitForSelector('#libraryAuto:enabled')
  await p.tap('#libraryExample')
  await p.waitForSelector('#replayDialog[open]')
  assert.ok(requests >= 1)
  assert.equal(await p.locator('#replayPoint option').count(), 16)
  assert.equal(await p.innerText('#replayDrill'), '练失分')
  await p.tap('#replayMap')
  assert.deepEqual(await p.locator('#mapWho option').evaluateAll((xs) => xs.map((x) => x.value)), [
    'home',
    'away',
    '0',
    '2',
    '1',
    '3',
  ])
  await p.tap('#mapClose')
  await p.selectOption('#replayPoint', '0')
  assert.equal(await p.innerText('#replayDrill'), '练这球')
  await p.tap('#replayDrill')
  await p.waitForSelector('#campEdit')
  assert.match(await p.innerText('#campName'), /来球加练/)
  await p.tap('#campEdit')
  await p.waitForSelector('#replayDialog[open]')
  assert.equal(await p.inputValue('#replayPoint'), '0')
  const [dl] = await Promise.all([p.waitForEvent('download'), p.tap('#replaySave')])
  const tape = await MatchTape.open(new Blob([await readFile(await dl.path())]))
  const index = pointIndex(tape)
  assert.ok(index.complete)
  assert.equal(index.points.length, 15)
  assert.deepEqual(index.points.at(-1).score, [11, 4])
  assert.deepEqual(
    index.points.slice(0, 2).map((x) => x.hits),
    [6, 11],
  )
  assert.equal(
    index.rackets.reduce((a, r) => a + r.hits, 0),
    120,
  )
  assert.ok(lostReturns(tape, index).length)
  await p.tap('#replayClose')
  await p.waitForSelector('#replayLibrary[open] #libraryAuto:enabled')
  for (const id of ['#libraryRecent', '#libraryPinned'])
    assert.equal(await p.getAttribute(id, 'data-count'), '0')
  await p.close()
  // A pending or failed example must not block the user's files, and
  // must never hijack another game after the library was dismissed.
  const q = await browser.newPage()
  check(q)
  q.setDefaultTimeout(10000)
  await q.addInitScript(() =>
    Object.defineProperty(window, 'indexedDB', {
      get() {
        throw Error('blocked')
      },
    }),
  )
  let count = 0,
    delayed
  await q.route('http://localhost/**', async (r) => {
    const name = new URL(r.request().url()).pathname.slice(1)
    if (name === 'index.html')
      return r.fulfill({
        contentType: 'text/html; charset=utf-8',
        body: (await readFile(join(root, name), 'utf8')).replace(
          '<head>',
          '<head><meta name="rally-desktop-preview" content="1">',
        ),
      })
    if (name === 'assets/night-match.js') {
      count++
      if (count === 1) return r.fulfill({ status: 404 })
      if (count === 2) await new Promise((r) => (delayed = r))
    }
    if (/^(style\.css|rally\.js|assets\/[\w-]+\.(webp|mp3|png|js))$/.test(name))
      return r.fulfill({ path: join(root, name) })
    return r.fulfill({ status: 404 })
  })
  await q.goto('http://localhost/index.html#try=library')
  await q.waitForSelector('.library-empty')
  await q.click('#libraryExample')
  await q.waitForFunction(() => document.getElementById('libraryNote').textContent.includes('示范局'))
  assert.ok(await q.isEnabled('#openRecording'))
  await q.click('#libraryExample')
  await q.waitForSelector('#libraryExample:disabled')
  await q.click('#closeLibrary')
  await q.click('#homeSolo')
  assert.equal(count, 2)
  delayed()
  await q.waitForSelector('#libraryExample:enabled', { state: 'attached' })
  assert.ok(await q.isVisible('#soloMenu[open]'))
  assert.ok(await q.isHidden('#replayDialog'))
  await q.click('#soloBack')
  await q.click('#homeReplay')
  await q.click('#libraryExample')
  await q.waitForSelector('#replayDialog[open]')
  await q.close()

  // Shipping HTTP pages have neither preview flag. Check the actual paths
  // used in the release links without letting a test open a real room.
  const site = await browser.newPage()
  check(site)
  let examples = 0
  const sockets = []
  const requestsSent = []
  await site.routeWebSocket('wss://rally.test/pvp', (ws) => {
    sockets.push(ws.url())
    ws.onMessage((data) => {
      const { op } = JSON.parse(data)
      requestsSent.push(op)
      if (op === 'rank-list') ws.send(JSON.stringify({ ranks: [] }))
    })
  })
  await site.route('https://rally.test/**', (r) => {
    const name = new URL(r.request().url()).pathname.slice(1) || 'index.html'
    if (name === 'assets/night-match.js') examples++
    if (/^(index\.html|style\.css|rally\.js|assets\/[\w-]+\.(webp|mp3|png|js))$/.test(name))
      return r.fulfill({ path: join(root, name) })
    return r.fulfill({ status: 404 })
  })
  site.setDefaultTimeout(15000)
  const enter = async (hash, panel) => {
    await site.goto('about:blank')
    await site.goto('https://rally.test/' + hash)
    await site.waitForSelector(panel + '[open]')
  }
  await enter('#try=invalid', '#updateDialog')
  assert.ok(await site.isVisible('#updateDialog[open]'), 'unknown links should keep the announcement')
  await site.click('#acceptUpdate')
  await site.click('#homeReplay')
  await site.waitForSelector('#libraryAuto:enabled')
  assert.ok(await site.isVisible('#libraryExample'), 'the public build must offer the example')
  assert.equal(examples, 0)
  const saved = { lineup: ['ma', 'fan', 'gibbon', 'dazuo'], first: 3, level: 2 }
  await site.evaluate((v) => localStorage.setItem('rally.partners.v1', JSON.stringify(v)), saved)
  await enter('#try=duo', '#partnerSetup')
  assert.ok(await site.isHidden('#updateDialog'))
  assert.ok(await site.isVisible('#partnerSetup[open]'))
  assert.match(await site.innerText('[data-slot="2"]'), /宿傩/)
  assert.equal(await site.getAttribute('[data-first="2"]', 'aria-pressed'), 'true')
  assert.ok(await site.isHidden('#scoreboard'))
  assert.deepEqual(await site.evaluate(() => JSON.parse(localStorage.getItem('rally.partners.v1'))), saved)
  assert.deepEqual(sockets, [], 'direct team links should not read a hidden leaderboard')
  await site.click('#partnerStart')
  await site.waitForSelector('#scoreboard')
  assert.deepEqual(sockets, [], 'a practice game should not open a network session')
  await enter('#try=library', '#replayLibrary')
  await site.waitForSelector('#libraryAuto:enabled')
  assert.ok(await site.isHidden('#updateDialog'))
  assert.equal(examples, 0)
  await site.click('#libraryHighlight')
  await site.waitForSelector('#replayDialog[open]')
  assert.equal(examples, 1)
  assert.equal(await site.inputValue('#replayPoint'), '13')
  assert.deepEqual(sockets, [])
  await enter('#try=rival', '#partnerSetup')
  assert.deepEqual(sockets, [])
  await site.click('#partnerBack')
  await site.waitForFunction(() => document.getElementById('rankBoardStatus').textContent.includes('还没人'))
  assert.deepEqual(requestsSent, ['rank-list'], 'returning to the leaderboard should load it once')
  await site.close()
  assert.deepEqual(errors, [])
  console.log(
    'Sample: 7 layouts, offline on-demand open, 15 points, 120 shots, 4 players, map, drill, file export and recovery without storage.',
  )
} finally {
  await browser.close()
}
