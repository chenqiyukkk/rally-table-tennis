// Two real Chrome clients and the local WebSocket server. No live rooms or rankings.
import { chromium } from 'playwright-core'
import { spawn } from 'node:child_process'
import assert from 'node:assert/strict'

import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname } from 'node:path'

const origin = 'http://127.0.0.1:5173'
const types = {
  '.html': 'text/html; charset=utf-8',
  '.webp': 'image/webp',
  '.js': 'text/javascript',
  '.css': 'text/css',
}
const web = createServer(async (req, res) => {
  const path = new URL(req.url, origin).pathname.slice(1)
  if (!/^(index\.html|rally\.js|style\.css|assets\/[a-z-]+\.webp)$/.test(path))
    return res.writeHead(404).end()
  res.setHeader('Content-Type', types[extname(path)])
  res.end(await readFile(path))
})
await new Promise((resolve) => web.listen(5173, '127.0.0.1', resolve))
const server = spawn(process.execPath, ['server/index.js'], {
  env: { ...process.env, RALLY_ORIGIN: origin },
  windowsHide: true,
  stdio: 'inherit',
})
const errors = []
const browser = await chromium.launch({
  channel: 'chrome',
  args: [
    '--enable-unsafe-swiftshader',
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
  ],
})
try {
  const pages = await Promise.all(
    [0, 1].map(async () => {
      const page = await browser.newPage({ viewport: { width: 1050, height: 670 } })
      page.setDefaultTimeout(8500)
      page.on('pageerror', (e) => errors.push(e.message))
      await page.goto(origin + '/index.html')
      return page
    }),
  )
  const [host, guest] = pages
  await host.click('#homeCharacters')
  const shapes = new Set()
  for (const [id, ratings] of [
    ['ma', [82, 97, 81, 75, 72, 88]],
    ['fan', [100, 65, 86, 94, 78, 72]],
    ['captain', [84, 94, 85, 92, 65, 80]],
    ['waixie', [64, 93, 99, 84, 60, 100]],
    ['heart', [91, 96, 74, 89, 68, 82]],
    ['xiaozhan', [87, 84, 95, 68, 70, 96]],
  ]) {
    await host.click('[data-profile="' + id + '"]')
    const chart = host.locator('#attributeChart')
    assert.ok(await chart.isVisible())
    assert.deepEqual((await chart.locator('tspan').allTextContents()).map(Number), ratings)
    assert.equal(Number(await host.innerText('#ratingTotal')), ratings.reduce((a, b) => a + b))
    const plotted = await chart.evaluate(svg => {
      const shape = svg.querySelector('#attributeShape').points
      const ring = svg.querySelector('#ratingRing').points
      return Array.from(shape, ({ x, y }, i) => Math.round(100 * Math.hypot(x, y) / Math.hypot(ring[i].x, ring[i].y)))
    })
    assert.deepEqual(plotted, ratings)
    shapes.add(await host.getAttribute('#attributeShape', 'points'))
  }
  assert.equal(shapes.size, 6)
  await host.click('[data-profile="captain"]')
  await host.click('#rotateRight')
  await host.click('#useCharacter')
  await host.reload()
  assert.equal(await host.innerText('#homeCharacterName'), '队长')
  await host.click('#homeSolo')
  assert.equal(await host.getAttribute('[data-athlete-id="captain"]', 'aria-pressed'), 'true')
  await host.click('#soloBack')
  await host.click('#homePvp')
  await guest.click('#homePvp')
  await guest.click('#roomCharacters')
  await guest.click('[data-profile="fan"]')
  await guest.click('#useCharacter')
  assert.equal(server.exitCode, null, 'local test port 18763 must be available')
  await host.click('#createRoom')
  await host.waitForSelector('#shareCode')
  await guest.fill('#roomCode', await host.innerText('#shareCode'))
  await guest.click('#joinRoom button')
  await Promise.all(
    pages.map((p) => p.waitForFunction(() => document.getElementById('opponent').textContent === '对手')),
  )
  await guest.waitForFunction(() => document.getElementById('theirAthlete').textContent === '队长')
  assert.equal(await host.innerText('#theirAthlete'), '小橙')
  const stats = async (p, prefix) =>
    (await p.locator('#' + prefix + 'Resources b').allTextContents()).map(Number)
  assert.deepEqual(await stats(host, 'my'), [80, 65])
  assert.deepEqual(await stats(guest, 'my'), [72, 78])
  assert.ok(await guest.isDisabled('#timeoutButton'))
  assert.equal(await guest.isVisible('#skillButton'), false)
  await host.keyboard.press('e')
  await host.keyboard.press('e')
  await host.waitForSelector('#hookOption')
  await host.keyboard.press('b')
  await host.waitForSelector('#hideServe:checked')
  const serve = async () => {
    await host.waitForSelector('#hookOption')
    await host.keyboard.press('Space')
    await host.mouse.click(500, 340)
    await guest.waitForSelector('#challengeServe')
  }
  await serve()
  await guest.keyboard.press('j')
  for (const p of pages) {
    await p.waitForSelector('#toast')
    assert.match(await p.innerText('#pointReason'), /黄牌警告/)
    assert.equal(await p.innerText('#me'), '0')
  }
  await host.waitForSelector('#hookOption')
  assert.match(await guest.innerText('#serveCards'), /对方 1/)
  await serve()
  await guest.keyboard.press('j')
  await host.waitForFunction(() => document.getElementById('them').textContent === '1')
  await guest.waitForFunction(() => document.getElementById('me').textContent === '1')
  await host.waitForSelector('#hookOption')
  await guest.keyboard.press('t')
  for (const page of pages) await page.waitForSelector('#timeoutPanel')
  assert.equal(await guest.innerText('#timeoutTitle'), '我方战术暂停')
  assert.equal(await host.innerText('#timeoutTitle'), '对手战术暂停')
  assert.equal(await guest.innerText('#myReserve'), '暂停 0')
  assert.equal(await host.innerText('#myReserve'), '暂停 1')
  assert.deepEqual(await stats(host, 'their'), await stats(guest, 'my'))
  await host.keyboard.press('Space')
  await host.keyboard.press('t')
  await host.waitForSelector('#timeoutPanel', { state: 'hidden', timeout: 11000 })
  await host.waitForSelector('#hookOption')
  assert.ok(await host.isEnabled('#timeoutButton'))
  assert.ok(await guest.isDisabled('#timeoutButton'))
  await host.keyboard.press('c')
  await host.waitForFunction(() => document.getElementById('skillStatus').textContent === '本分已生效')
  await serve()
  // Let this one through so the two-point cooldown is deterministic.
  await host.waitForFunction(() => document.getElementById('skillStatus').textContent === '冷却 2 回合')
  await guest.waitForSelector('#spin')
  assert.deepEqual(
    await host.locator('#me,#them').allTextContents(),
    (await guest.locator('#me,#them').allTextContents()).reverse(),
  )
  await guest.keyboard.press('q')
  await guest.keyboard.press('q')
  await guest.waitForSelector('#hookOption')
  assert.equal(await guest.isChecked('#hideServe'), false)
  // Re-enter a fresh room with both passive specialists and verify each view.
  await Promise.all(pages.map((page) => page.reload()))
  for (const [page, id, name] of [[host, 'heart', '大心脏'], [guest, 'xiaozhan', '削球手']]) {
    await page.click('#homePvp')
    await page.click('#roomCharacters')
    await page.click('[data-profile="' + id + '"]')
    assert.equal(await page.innerText('#skillName'), name)
    assert.ok(await page.isHidden('#skillKey'))
    await page.click('#useCharacter')
    await page.locator('#homePortrait, .blue-shot').evaluateAll(images => Promise.all(images.map(img => img.decode())))
  }
  await host.click('#createRoom')
  await host.waitForSelector('#shareCode')
  await guest.fill('#roomCode', await host.innerText('#shareCode'))
  await guest.click('#joinRoom button')
  await host.waitForFunction(() => document.getElementById('theirAthlete').textContent === '削站')
  await guest.waitForFunction(() => document.getElementById('theirAthlete').textContent === '大心脏')
  assert.deepEqual(await stats(host, 'their'), [96, 70])
  assert.deepEqual(await stats(guest, 'their'), [82, 68])
  assert.match(await host.innerText('#skillStatus'), /响应 -4%.*偏差 \+6%/)
  assert.match(await guest.innerText('#skillStatus'), /出台下切.*35%/)
  for (const page of pages) assert.ok(await page.isDisabled('#skillButton'))
  assert.deepEqual(errors, [])
  console.log(
    'Roster, persistence, two live local seats, challenge, warning, penalty, skill and service rotation passed.',
  )
} finally {
  web.close()
  server.kill()
  await browser.close()
}
