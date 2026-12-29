import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { chromium } from 'playwright-core'
import { dismissUpdate } from './dismiss-update.mjs'
import { athletes } from '../src/characters.js'

// Only the test service starts at game point. For sweeps, use 7:10 or
// 9:10 so seat zero serves at game point even as the opening serve rotates.
const sweep = process.argv.includes('--sweep')
const exitAt = process.argv.find((arg) => arg.startsWith('--exit='))?.split('=')[1]
const setup = `
  import { Match } from './server/match.js'
  const ready = Match.prototype.ready
  Match.prototype.ready = function () {
    this.score = ${sweep} ? [this.first ? 9 : 7,10] : [10,10]
    ready.call(this)
    if (!${sweep}) this.score[this.active ^ 1] = 11
  }
  await import('./tools/preview-mobile.mjs')
  const {lobby} = await import('./server/index.js')
  process.on('message', ({kick}) => {
    const target = lobby.inspect().users.find(p=>p.name===kick)
    if (target) lobby.manage({...target,op:'kick'})
  })`
const folder = await mkdtemp(join(tmpdir(), 'rally-bp-'))
const service = spawn(process.execPath, ['--input-type=module', '-e', setup, '--', '--loopback'], {
  windowsHide: true,
  stdio: ['ignore', 'pipe', 'inherit', 'ipc'],
  env: { ...process.env, RALLY_TEST_STATE: folder },
})
const pages = [],
  errors = []
let browser, url
const bestOf = process.argv.includes('--bo5') ? 5 : 3
const games = sweep ? (bestOf + 1) / 2 : bestOf
const shot = async (p, name) => {
  if (process.env.PREVIEW) await p.screenshot({ path: '.deploy/bp-' + name + '.png' })
}
const card = (id) => '[data-bp-id="' + id + '"]'
async function submit(p, id) {
  await p.click(card(id))
  await p.click('#bpConfirm')
}
try {
  const lines = createInterface({ input: service.stdout })
  for await (const line of lines)
    if (line.startsWith('http://')) {
      url = line
      break
    }
  assert.match(url, /^http:\/\/127\.0\.0\.1:/)
  browser = await chromium.launch({
    channel: 'chrome',
    args: [
      '--enable-unsafe-swiftshader',
      '--disable-background-timer-throttling',
      '--disable-renderer-backgrounding',
    ],
  })
  for (const name of ['星河', '白鹭']) {
    const mobile = pages.length === 1
    const p = await browser.newPage({
      reducedMotion: 'reduce',
      hasTouch: mobile,
      isMobile: mobile,
      viewport: mobile ? { width: 568, height: 320 } : { width: 1120, height: 720 },
    })
    pages.push(p)
    p.messages = []
    p.on('websocket', (socket) => {
      p.connection = socket
      socket.on('framereceived', ({ payload }) => {
        const data = JSON.parse(payload.toString())
        if (!data.state && !data.patch) p.messages.push(data)
      })
    })
    p.setDefaultTimeout(24000)
    p.on('pageerror', (e) => errors.push(e.message))
    await p.goto(url)
    await dismissUpdate(p)
    await p.click('#homePvp')
    await p.fill('#playerName', name)
    await p.click('#register')
    await p.click('[data-best-of="' + bestOf + '"]')
    await shot(p, mobile ? 'mobile-entry' : 'entry')
  }
  const [a, b] = pages
  await a.click('#findRated')
  await a.waitForSelector('#queueTime')
  assert.match(await a.innerText('#roomStatus'), new RegExp('BO' + bestOf))
  await b.click('#findRated')
  const size = bestOf
  const chosen = [
    ['ma', 'waixie', 'heart', 'liuge', 'fan'],
    ['fan', 'captain', 'dazuo', 'gibbon', 'ma'],
  ].map((team) => team.slice(0, size))
  for (const p of pages) {
    await p.waitForSelector('#bpDraft[data-stage=ban] button:enabled')
    assert.ok(
      await p
        .locator('#lobby')
        .evaluate((d) => d.scrollHeight <= d.clientHeight + 1 && d.scrollWidth <= d.clientWidth + 1),
    )
  }
  await shot(a, 'ban')
  await shot(b, 'mobile-ban')
  await submit(a, 'gojo')
  await a.waitForSelector('[data-state="我方禁用"]')
  assert.equal(await b.getAttribute(card('gojo'), 'data-state'), '')
  await submit(b, bestOf === 5 ? 'sukuna' : 'gojo')
  for (const p of pages) {
    await p.waitForSelector('#bpDraft[data-stage=pick]')
    assert.equal(await p.locator('#bpGrid [data-state$="禁用"]').count(), bestOf === 5 ? 2 : 1)
  }
  const firstPick = (await a.isEnabled(card('ma'))) ? 0 : 1
  for (let turn = 0; turn < 2 * size; turn++) {
    const seat = firstPick ^ turn % 2
    const [p, other] = [pages[seat], pages[1 - seat]]
    const id = chosen[seat][Math.floor(turn / 2)]
    assert.ok(await other.isDisabled(card(id)))
    if (turn >= 8) {
      assert.ok(await p.isEnabled(card(id)))
      assert.ok(await p.isDisabled(card(chosen[seat][0])))
      for (const ban of ['gojo', 'sukuna']) assert.ok(await p.isDisabled(card(ban)))
      assert.equal(await p.getAttribute(card(id), 'data-state'), '可复选')
      if (seat === 1) await shot(b, 'mobile-cross-pick')
    }
    if (!turn) await p.click(card('xiaozhan'))
    await p.click(card(id))
    if (seat === 1 && (turn === 3 || turn === 4)) {
      await shot(b, 'mobile-pick')
      await shot(a, 'pick')
    }
    await p.click('#bpConfirm')
    if (turn + 1 < 2 * size) {
      const state = turn === 7 ? '可复选' : turn === 8 ? '双方已选' : '对手已选'
      await other.waitForSelector(card(id) + '[data-state="' + state + '"]')
      assert.equal(await other.isEnabled(card(id)), turn === 7)
      await p.waitForSelector(card(id) + '[data-state="' + (turn === 8 ? '双方已选' : '我方已选') + '"]')
    }
  }
  const orders = chosen.map((team) => team.slice().reverse())
  const currentOrder = (p) =>
    p.locator('#bpGrid button').evaluateAll((nodes) => nodes.map((n) => n.dataset.bpId))
  for (const [i, p] of pages.entries()) {
    await p.waitForSelector('#bpDraft[data-stage=order]')
    const opposition = await p.innerText('#bpOpposition')
    for (const id of chosen[1 - i]) assert.ok(opposition.includes(athletes[id].name))
    const original = await currentOrder(p)
    assert.deepEqual(original.slice().sort(), chosen[i].slice().sort())
    if (original.join() === orders[i].join()) {
      const [first, second, third, ...rest] = orders[i]
      orders[i] = [first, third, second, ...rest]
    }
    for (let pos = 0; pos < size; pos++) {
      const now = await currentOrder(p)
      if (now[pos] === orders[i][pos]) continue
      await p.click(card(now[pos]))
      await p.click(card(orders[i][pos]))
    }
    assert.deepEqual(await currentOrder(p), orders[i])
    assert.ok(
      await p
        .locator('#lobby')
        .evaluate((d) => d.scrollHeight <= d.clientHeight + 1 && d.scrollWidth <= d.clientWidth + 1),
    )
  }
  await shot(b, 'mobile-order')
  // Opponent confirmation must not interrupt a swap that is half completed.
  await b.click(card(orders[1][0]))
  await a.click('#bpConfirm')
  await b.waitForFunction(() => document.querySelector('#bpInfo').textContent.includes('对手已排好'))
  assert.deepEqual(await currentOrder(b), orders[1])
  assert.equal(await b.getAttribute(card(orders[1][0]), 'aria-pressed'), 'true')
  await b.click(card(orders[1][0]))
  await b.click('#bpConfirm')
  async function equip() {
    for (const p of pages) {
      await p.click('#equipmentMenu[open] #saveEquipment')
      await p.click('#lockEquipment')
    }
  }
  await equip()
  let firstServer
  for (let round = 0; round < games; round++) {
    await Promise.all(pages.map((p) => p.waitForSelector('#showdown')))
    for (const [seat, p] of pages.entries()) {
      const vs = p.messages.findLast((m) => m.showdown).showdown
      const expected = orders.map((ids) => ids[round])
      assert.deepEqual(
        vs.players.map((x) => x.athleteId),
        expected,
      )
      assert.match(await p.innerText('#showdownMode'), new RegExp('第 ' + (round + 1) + ' 局'))
      const secret = JSON.stringify(orders[1 - seat])
      assert.ok(!JSON.stringify(p.messages).includes(secret), 'opponent order leaked')
      for (const { bp } of p.messages) {
        if (bp?.order) assert.deepEqual(bp.order.slice().sort(), chosen[seat].slice().sort())
        if (bp?.stage === 'equipment') assert.equal(bp.selected, orders[seat][0])
      }
    }
    await Promise.all(pages.map((p) => p.waitForSelector('#lobby', { state: 'hidden' })))
    assert.match(await a.innerText('#seriesMode'), new RegExp('BO' + bestOf))
    const server = await a
      .locator('.lineup')
      .evaluateAll((rows) => rows.findIndex((row) => !row.querySelector('.lineup-serve').hidden))
    assert.ok(server === 0 || server === 1)
    if (!round) firstServer = server
    assert.equal(server, firstServer ^ round % 2)
    await pages[sweep ? 0 : server].keyboard.press('Space')
    await Promise.all(pages.map((p) => p.waitForSelector('#matchResult[open]')))
    assert.equal(await a.locator('#seriesResults span').count(), round + 1)
    if (round === 0 && ['kick-break', 'kick-vs'].includes(exitAt)) {
      await a.click('#rematch')
      await a.waitForFunction(() => document.querySelector('#rematch').disabled)
      if (exitAt === 'kick-vs') {
        await b.click('#rematch')
        await a.waitForSelector('#showdown')
      }
      service.send({ kick: '白鹭' })
      await a.waitForSelector('#lobby[data-screen=idle] #findRated:enabled')
      assert.match(await a.innerText('#roomStatus'), /比赛已取消.*不计分/)
      assert.ok(await a.isHidden('#matchResult'))
      assert.ok(await a.isHidden('#showdown'))
      assert.ok(pages.every((p) => !p.messages.some((m) => m.rating)))
      assert.match(await a.innerText('#profileRating'), /1500/)
      await a.click('#findRated')
      await a.waitForSelector('#queueTime')
      assert.match(await a.innerText('#roomStatus'), /BO3/)
      await b.close()
      break
    }
    const deciding = exitAt === 'fifth-vs'
    if (exitAt && round === (deciding ? 3 : 0)) {
      // At 2:2, the loser of game four wins the series on disconnect.
      const win = pages[deciding ? server : 1 - server]
      if (exitAt === 'break') {
        await win.click('#saveReplay')
        await win.waitForSelector('#replayDialog[open]')
      } else {
        for (const p of pages) await p.click('#rematch')
        await win.waitForSelector('#showdown')
      }
      const result = win.connection.waitForEvent('framereceived', {
        predicate: ({ payload }) => !!JSON.parse(payload.toString()).rivalForfeit,
      })
      await pages[deciding ? 1 - server : server].close()
      await result
      await win.waitForFunction(() => document.querySelector('#lobby').open === false)
      if (exitAt === 'break') {
        await win.waitForFunction(
          () => document.querySelector('#replayDialog').open && document.querySelector('#matchResult').open,
        )
        await win.click('#replayClose')
      }
      await win.waitForSelector('#nextRival')
      assert.match(await win.innerText('#ratingChange'), deciding ? /1516/ : /1517/)
      assert.match(await win.innerText('#reason'), /对手中途退出/)
      assert.equal(await win.innerText('#resultTitle'), '你赢了！')
      await win.click('#saveReplay')
      await win.waitForSelector('#replayDialog[open] #replaySave:enabled')
      await win.click('#replayClose')
      await win.click('#nextRival')
      await win.waitForSelector('#queueTime')
      assert.match(await win.innerText('#roomStatus'), new RegExp('BO' + bestOf))
      break
    }
    if (round + 1 < games) {
      assert.ok((await a.isHidden('#ratingResult')) && (await b.isHidden('#nextRival')))
      if (round === 1 && !sweep && bestOf === 3) {
        await a.click('#rematch')
        await b.waitForSelector('#showdown', { timeout: 75000 })
      } else {
        await a.click('#rematch')
        await b.click('#rematch')
      }
    }
  }
  if (!exitAt) {
    const winner = pages[sweep ? 1 : 1 - firstServer]
    const loser = pages[sweep ? 0 : firstServer]
    const margin = sweep ? games : 1
    const gain = 16 + margin
    assert.equal(
      await winner.innerText('#ratingChange'),
      '积分  1500 → ' + (1500 + gain) + '  (+' + gain + ')',
    )
    assert.equal(
      await loser.innerText('#ratingChange'),
      '积分  1500 → ' + (1500 - gain) + '  (-' + gain + ')',
    )
    assert.equal(
      await winner.innerText('#ratingMargin'),
      '基础 +16 分 · 净胜 ' + margin + ' 局 +' + margin + ' 分',
    )
    assert.equal(
      await loser.innerText('#ratingMargin'),
      '基础 -16 分 · 净负 ' + margin + ' 局 -' + margin + ' 分',
    )
    await shot(b, sweep ? 'mobile-sweep' : 'mobile-final')
    await shot(a, sweep ? 'sweep' : 'final')
    await winner.click('#nextRival')
    await winner.waitForSelector('#queueTime')
    assert.match(await winner.innerText('#roomStatus'), new RegExp('BO' + bestOf))
  } else
    assert.ok(
      pages.some((p) => p.isClosed()),
      'requested forfeit stage was never reached',
    )
  assert.deepEqual(errors, [])
  console.log(
    'Ranked BO' +
      bestOf +
      ' passed, including alternating picks, private orders, mobile and ' +
      (exitAt ? 'forfeit during ' + exitAt : 'series result and Elo') +
      '.',
  )
} catch (error) {
  for (const [i, p] of pages.entries()) {
    if (p.isClosed()) continue
    console.log((await p.locator('dialog[open]').allInnerTexts()).join(' ').slice(0, 420))
    await shot(p, 'failure-' + i)
  }
  console.log(errors)
  throw error
} finally {
  await browser?.close()
  if (service.exitCode === null) {
    const done = once(service, 'exit')
    service.kill()
    await done
  }
  await rm(folder, { recursive: true, force: true })
}
