// Two real Chrome clients and the local WebSocket server. No live rooms or rankings.
import { chromium } from 'playwright-core'
import { spawn } from 'node:child_process'
import assert from 'node:assert/strict'
import { lockPicks } from './pvp-picks.mjs'
import { dismissUpdate } from './dismiss-update.mjs'

import { createInterface } from 'node:readline'
import { once } from 'node:events'
import { mkdtempSync, rmSync, rmdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const state=mkdtempSync(join(tmpdir(),'rally-characters-'))

const server = spawn(process.execPath, ['tools/preview-mobile.mjs', '--loopback'], {
  env: { ...process.env, RALLY_TEST_STATE: state },
  windowsHide: true,
  stdio: ['ignore', 'pipe', 'inherit'],
})
const lines = createInterface({ input: server.stdout })
let origin
for await (const line of lines) if (line.startsWith('http://127.0.0.1:')) {
  origin = new URL(line).origin
  break
}
assert.ok(origin, 'local test server did not start')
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
      await dismissUpdate(page)
      return page
    }),
  )
  const [host, guest] = pages
  await host.click('#homeCharacters')
  assert.equal(await host.locator('[data-profile="striker"]').count(), 0)
  const shapes = new Set()
  const icons = new Set()
  for (const [id, ratings] of [
    ['ma', [82, 97, 81, 75, 72, 88]],
    ['fan', [100, 65, 86, 94, 78, 72]],
    ['captain', [84, 94, 85, 92, 65, 80]],
    ['waixie', [64, 93, 99, 84, 60, 100]],
    ['heart', [91, 96, 74, 89, 68, 82]],
    ['xiaozhan', [87, 84, 95, 68, 70, 96]],
    ['gibbon', [52, 98, 92, 90, 75, 93]],
    ['dazuo', [88, 95, 80, 87, 67, 83]],
    ['liuge', [97, 94, 76, 86, 66, 81]],
    ['gojo', [75, 75, 75, 75, 75, 75]],
    ['sukuna', [70, 85, 80, 90, 60, 65]],
    ['manong', [100, 100, 100, 100, 100, 100]],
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
    const paths = await host.locator('#skillList article .skill-icon').evaluateAll(
      nodes => nodes.map(node => node.tagName === 'IMG' ? node.src : node.querySelector('path').getAttribute('d')),
    )
    assert.equal(paths.length, await host.locator('#skillList article').count())
    for (const path of paths) icons.add(path)
    if (id === 'dazuo') {
      assert.deepEqual(await host.locator('#skillList article b').allTextContents(), ['天生的左手将', '哟西！'])
      assert.equal(await host.innerText('#skillList .active kbd'), 'C')
      assert.equal(await host.innerText('#skillList .active small'), '冷却 3 回合')
    }
    if (id === 'liuge') {
      assert.equal(await host.innerText('#skillList .passive b'), '日直精通')
      assert.match(await host.innerText('#skillList'), /需装备日式直板[\s\S]*55%[\s\S]*反手攻/)
      assert.ok(await host.isHidden('#skillList kbd'))
    }
    await host.click('#backCharacters')
  }
  assert.equal(shapes.size, 12)
  assert.equal(icons.size, 20)
  await host.click('[data-profile="captain"]')
  assert.deepEqual(await host.locator('#skillList .passive b').allTextContents(), ['天生的左手将', '真假难辨'])
  assert.match(await host.innerText('#skillList'), /勾手发球.*不会直接判罚/)
  assert.match(await host.innerText('#skillList'), /5 次鹰眼质疑/)
  assert.match(await host.innerText('#skillList'), /联机.*触拍后向随机方向弹出.*人机.*80%/)
  await host.click('#rotateRight')
  await host.click('#useCharacter')
  await host.reload()
  assert.equal(await host.innerText('#homeCharacterName'), '队长')
  await host.click('#homeSolo')
  assert.match(await host.innerText('#soloName'), /队长/)
  await host.click('#soloBack')
  await host.click('#homePvp')
  await guest.click('#homePvp')
  for (const [i,p] of pages.entries()){
    await p.fill('#playerName','球员'+i)
    await p.click('#register')
    await p.waitForSelector('#roomOptions')
  }
  await guest.click('#roomCharacters')
  await guest.click('[data-profile="fan"]')
  await guest.click('#useCharacter')
  assert.equal(server.exitCode, null)
  await host.click('#createRoom')
  await host.waitForSelector('#shareCode')
  await guest.fill('#roomCode', await host.innerText('#shareCode'))
  await guest.click('#joinRoom button')
  await host.waitForSelector('#pickCharacter')
  assert.match(await host.innerText('#pickName'), /队长/)
  await host.click('#pickCharacter')
  await host.click('[data-profile=manong]')
  assert.ok(await host.isDisabled('#useCharacter'))
  await host.click('#backCharacters')
  await host.click('[data-profile=captain]')
  assert.ok(await host.isEnabled('#useCharacter'))
  assert.match(await host.innerText('#skillList'), /藏锋[\s\S]*触拍后向随机方向弹出/)
  await host.click('#useCharacter')
  for (const p of pages) await lockPicks(p)
  await host.waitForFunction(()=>document.getElementById('opponent').textContent==='球员1')
  await guest.waitForFunction(() => document.getElementById('theirAthlete').textContent === '队长')
  assert.equal(await host.innerText('#theirAthlete'), '小橙')
  assert.match(await host.innerText('#serveCards'), /我方 2.*对方 5/)
  assert.match(await guest.innerText('#serveCards'), /我方 5.*对方 2/)
  const stats = async (p, prefix) =>
    (await p.locator('#' + prefix + 'Resources b').allTextContents()).map(Number)
  assert.deepEqual(await stats(host, 'my'), [80, 65])
  assert.deepEqual(await stats(guest, 'my'), [72, 78])
  assert.ok(await guest.isDisabled('#timeoutButton'))
  assert.equal(await guest.isVisible('#skillButton'), false)
  assert.ok(await host.isVisible('footer #skillButton .skill-icon'))
  assert.equal(await host.locator('#scoreboard .skill-icon').count(), 0)
  assert.ok(await host.locator('#skillButton').evaluate(el => el.getBoundingClientRect().top > innerHeight * .75))
  await host.keyboard.press('e')
  await host.keyboard.press('e')
  await host.waitForSelector('#hookOption')
  assert.match(await host.innerText('#hookOption'), /对手可质疑/)
  assert.equal(await host.locator('#skillExtras .skill-icon').count(), 2)
  await host.keyboard.press('b')
  await host.waitForSelector('#hideServe:checked')
  await guest.waitForSelector('#court canvas[data-view=first]')
  assert.ok(await guest.isDisabled('#view'))
  await guest.keyboard.press('v')
  const serve = async () => {
    await host.waitForSelector('#hookOption')
    await host.keyboard.press('Space')
    await host.mouse.click(500, 340)
    await guest.waitForSelector('#challengeServe')
  }
  await serve()
  assert.equal(await guest.innerText('#reviewLeft'), '5 / 5')
  assert.equal(await guest.locator('#closeup').count(), 0)
  assert.equal(await guest.innerText('#challengeServe kbd'), '空格')
  await guest.keyboard.press('Space')
  for (const p of pages) {
    await p.waitForSelector('#reviewPanel')
    assert.equal(await p.textContent('#me'), '0')
    assert.equal(await p.getAttribute('#court canvas', 'data-view'), 'review')
    assert.match(await p.innerText('#reviewAngle'), /^(接发视角|触球定格)$/)
  }
  await guest.waitForSelector('#reviewPanel:is([data-result=fault],[data-result=legal])')
  const verdict = await guest.getAttribute('#reviewPanel', 'data-result')
  await host.waitForSelector('#reviewPanel[data-result=' + verdict + ']')
  if (verdict === 'fault') {
    assert.match(await guest.innerText('#reviewTitle'), /确认遮挡/)
    await host.waitForFunction(() => document.getElementById('them').textContent === '1')
    await guest.waitForFunction(() => document.getElementById('me').textContent === '1')
  } else {
    assert.equal(await guest.innerText('#reviewTitle'), '未判遮挡')
    assert.match(await guest.innerText('#reviewDetail'), /剩余 4 次/)
    await guest.waitForSelector('#serveCall')
    assert.equal(await guest.innerText('#callTitle'), '继续比赛')
    await guest.waitForFunction(() => document.getElementById('them').textContent === '1')
  }
  await host.waitForSelector('#hookOption')
  assert.ok(await guest.isEnabled('#timeoutButton'))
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
  await host.waitForFunction(() => document.getElementById('skillStatus').textContent === '触拍弹飞已就绪')
  await Promise.all(pages.map(async (page, seat) => {
    const cast = page.locator('.skill-cast[data-side="' + (seat ? 'rival' : 'mine') + '"]')
    await cast.waitFor()
    assert.equal(await cast.locator('strong').textContent(), seat ? '对手队长' : '我方队长')
    assert.equal(await cast.locator('b').textContent(), '藏锋')
    assert.equal(await cast.locator('.skill-icon').count(), 1)
    assert.equal(await cast.locator('span').textContent(), '触拍后随机弹飞')
    if (process.env.CAPTURE) {
      await page.waitForTimeout(300)
      await page.screenshot({ path: '.deploy/captain-' + seat + '.jpg' })
    }
  }))
  await host.keyboard.press('e')
  await host.waitForFunction(() => document.getElementById('kind').textContent === '砍式发球')
  await host.keyboard.press('Space')
  await host.mouse.click(500, 340)
  await guest.waitForFunction(() => document.getElementById('hint').textContent.includes('藏锋'))
  for (const id of ['readServe', 'spinMonitor']) assert.ok(await guest.isHidden('#' + id))
  assert.equal(await guest.getAttribute('#court canvas', 'data-view'), 'third')
  assert.ok(await guest.isEnabled('#view'))
  assert.ok(await guest.isVisible('#challengeServe'))
  assert.doesNotMatch(await guest.innerText('#shot'), /旋/)
  assert.ok(await host.isVisible('#spinMonitor'))
  // Let this one through so the two-point cooldown is deterministic.
  await host.waitForFunction(() => document.getElementById('skillStatus').textContent === '冷却 2 回合')
  assert.ok(await host.isDisabled('#skillButton'))
  await Promise.all(pages.map(page => page.waitForSelector('.skill-cast', { state: 'detached' })))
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
    await page.click('#login')
    await page.click('#roomCharacters')
    await page.click('[data-profile="' + id + '"]')
    assert.equal(await page.innerText('#skillList .passive b'), name)
    assert.ok(await page.isHidden('#skillList kbd'))
    await page.click('#useCharacter')
    await page.locator('#homePortrait, .blue-shot').evaluateAll(images => Promise.all(images.map(img => img.decode())))
  }
  await host.click('#createRoom')
  await host.waitForSelector('#shareCode')
  await guest.fill('#roomCode', await host.innerText('#shareCode'))
  await guest.click('#joinRoom button')
  for (const p of pages) await lockPicks(p)
  await host.waitForFunction(() => document.getElementById('theirAthlete').textContent === '削站')
  await guest.waitForFunction(() => document.getElementById('theirAthlete').textContent === '大心脏')
  assert.deepEqual(await stats(host, 'their'), [96, 70])
  assert.deepEqual(await stats(guest, 'their'), [82, 68])
  assert.match(await host.innerText('#skillStatus'), /响应 -4%.*偏差 \+6%/)
  assert.match(await guest.innerText('#skillStatus'), /出台下切.*35%/)
  for (const page of pages) assert.ok(await page.isDisabled('#skillButton'))
  // The receiver can shout before the server touches the ball.
  await Promise.all(pages.map((page) => page.reload()))
  for (const page of pages) {
    await page.click('#homePvp')
    await page.click('#login')
    await page.waitForSelector('#roomOptions')
  }
  await host.click('#createRoom')
  await host.waitForSelector('#shareCode')
  await guest.fill('#roomCode', await host.innerText('#shareCode'))
  await guest.click('#joinRoom button')
  for (const [page,id] of [[host,'gibbon'],[guest,'dazuo']]) {
    const saved = await page.evaluate(() => localStorage.getItem('rally.athlete'))
    await page.click('#pickCharacter')
    await page.click('[data-profile="' + id + '"]')
    await page.click('#useCharacter')
    assert.equal(await page.evaluate(() => localStorage.getItem('rally.athlete')), saved)
  }
  for (const page of pages) await lockPicks(page)
  await guest.waitForFunction(() => document.getElementById('theirAthlete').textContent === '长臂猿')
  assert.equal(await host.innerText('#skillLabel'), '长臂护台')
  assert.equal(await guest.innerText('#skillLabel'), '哟西！')
  assert.ok(await guest.isHidden('#gojoDock'))
  assert.equal(await guest.locator('#skillDock .skill-icon:visible').count(), 2)
  assert.match(await guest.innerText('#skillStatus'), /士气 \+14/)
  await guest.keyboard.press('c')
  await Promise.all(pages.map(page => page.waitForSelector('#shout:not([hidden])')))
  assert.match(await host.innerText('#shout'), /对手大左/)
  assert.match(await guest.innerText('#shout'), /我方大左/)
  if (process.env.CAPTURE) {
    await guest.waitForTimeout(300)
    await Promise.all(pages.map((page, seat) => page.screenshot({ path: '.deploy/shout-' + seat + '.jpg' })))
  }
  // Wait for both meters to finish sliding on both seats.
  await Promise.all([host, guest].map((page, seat) => page.waitForFunction(
    ([mine, theirs]) => Number(document.querySelectorAll('#theirResources b')[1]?.textContent) === theirs &&
      Number(document.querySelectorAll('#myResources b')[1]?.textContent) === mine,
    seat ? [81, 67] : [67, 81],
  )))
  assert.deepEqual(await stats(host, 'their'), [83, 81])
  assert.deepEqual(await stats(guest, 'their'), [93, 67])
  assert.ok(await guest.isDisabled('#skillButton'))
  assert.deepEqual(errors, [])
  console.log(
    'Roster, persistence, two live local seats, challenge, review, penalty, skill and service rotation passed.',
  )
} finally {
  await browser.close()
  if (server.exitCode === null) {
    const done = once(server, 'exit')
    server.kill()
    await done
  }
  rmSync(join(state,'players.json'),{force:true})
  rmdirSync(state)
}
