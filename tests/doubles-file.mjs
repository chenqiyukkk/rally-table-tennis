import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { lockPicks } from './pvp-picks.mjs'

// One isolated browser profile shares a single offline host and local account store.
const entry = new URL('../index.html', import.meta.url).href
const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--enable-unsafe-swiftshader', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'],
})
const names = ['晨风', '夜雨', '晴空', '流星']
const pages = []
const errors = []
async function preview(stage) {
  if (!process.env.PREVIEW) return
  await Promise.all(pages.map((p, i) => p.screenshot({ path: '.deploy/doubles-file-' + stage + i + '.jpg' })))
}
try {
  const context = await browser.newContext({ offline: true, reducedMotion: 'reduce' })
  context.setDefaultTimeout(30000)
  const sizes = [[1120, 720], [900, 620], [390, 780], [844, 390]]
  for (const [i, name] of names.entries()) {
    const page = await context.newPage()
    pages.push(page)
    page.on('pageerror', error => { console.error(error); errors.push(error.message) })
    page.on('websocket', socket => errors.push('Unexpected WebSocket ' + socket.url()))
    const [width, height] = sizes[i]
    await page.setViewportSize({ width, height })
    await page.goto(entry + (i >= 2 ? '?touch=1' : ''))
    await page.waitForSelector('#homeMenu[open]')
    if (await page.isVisible('#updateDialog[open]')) await page.click('#acceptUpdate')
    await page.click('#homePvp')
    await page.fill('#playerName', name)
    await page.click('#register')
    await page.waitForSelector('#findDoubles')
    assert.equal(await page.innerText('#profileName'), name)
  }
  await preview('lobby')
  const [host, guest, third, fourth] = pages
  const waitCount = count => host.waitForFunction(n => document.getElementById('roomStatus').textContent.includes(n + '/4'), count)
  for (const p of [host, guest, third]) await p.click('#findDoubles')
  await waitCount(3)
  await guest.click('#cancelPair')
  await waitCount(2)
  await guest.click('#findDoubles')
  await waitCount(3)
  await fourth.click('#findDoubles')
  await Promise.all(pages.map(p => p.waitForSelector('#doublesTeams strong')))
  const seats = await host.locator('#doublesTeams strong').allTextContents()
  assert.deepEqual([...seats].sort(), [...names].sort())
  for (const page of pages) assert.deepEqual(await page.locator('#doublesTeams strong').allTextContents(), seats)
  const server = await host.locator('#doublesTeams div').filter({ hasText: '先发' }).locator('strong').innerText()
  const serverPage = pages[names.indexOf(server)]
  assert.ok(serverPage)
  await Promise.all(pages.map(p => p.waitForSelector('#lockPlayer')))
  await preview('pick')
  await Promise.all([host, guest, third].map(lockPicks))
  await fourth.waitForFunction(() => document.getElementById('doublesLocks').textContent.includes('装备就绪 3/4'))
  assert.equal(await fourth.locator('#showdown .lineup').count(), 0)
  await lockPicks(fourth)
  await Promise.all(pages.map(async (page, i) => {
    await page.waitForSelector('#lobby[data-screen=showdown] #showdown')
    assert.deepEqual(await page.locator('.lineup-name').allTextContents(), seats)
    assert.equal(await page.innerText('.lineup[data-mine=true] .lineup-name'), names[i])
    assert.equal(await page.innerText('.lineup:has(.lineup-serve:not([hidden])) .lineup-name'), server)
  }))
  await preview('showdown')
  await Promise.all(pages.map(async page => {
    await page.waitForSelector('#lobby', { state: 'hidden' })
    assert.match(await page.textContent('#roomName'), /双打/)
    assert.deepEqual(await page.locator('#me,#them').allTextContents(), ['0', '0'])
  }))
  await preview('court')

  // A dropped toss awards a team point, mirrored for the serving team.
  await serverPage.keyboard.press('Space')
  await Promise.all(pages.map(async (p, i) => {
    await p.waitForFunction(() => ['me', 'them'].some(id => document.getElementById(id).textContent === '1'))
    const sameTeam = seats.indexOf(names[i]) % 2 === seats.indexOf(server) % 2
    assert.deepEqual(await p.locator('#me,#them').allTextContents(), sameTeam ? ['0', '1'] : ['1', '0'])
  }))

  // The guest exits through the regular pause menu; the host stays online.
  await guest.keyboard.press('Escape')
  await guest.click('#menu[open] #backHomeFromPause')
  await guest.waitForSelector('#homeMenu[open]')
  for (const page of [host, third, fourth]) {
    await page.waitForSelector('#lobby[open] #findDoubles')
    assert.match(await page.innerText('#roomStatus'), /离开/)
  }
  await host.click('#findMatch')
  await host.waitForSelector('#queueTime')
  await host.click('#cancelPair')
  await host.waitForSelector('#findDoubles')
  await host.click('#createDoubles')
  await host.waitForSelector('#shareCode')
  await fourth.fill('#roomCode', await host.innerText('#shareCode'))
  await fourth.click('#joinRoom button')
  await host.selectOption('#coopLevel','2')
  await host.click('#coopChoice')
  await fourth.waitForSelector('#coopChoice')
  assert.match(await fourth.innerText('#coopOffer'), /进阶/)
  await fourth.click('#coopChoice')
  await Promise.all([host,fourth].map(lockPicks))
  for (const page of [host,fourth]) {
    await page.waitForSelector('#doublesTurn')
    assert.match(await page.innerText('#roomName'),/合作双打/)
  }
  await host.keyboard.press('Space')
  await Promise.all([host,fourth].map(p=>p.waitForFunction(()=>document.getElementById('them').textContent==='1')))
  await fourth.keyboard.press('Escape')
  await fourth.click('#menu[open] #backHomeFromPause')
  await host.waitForSelector('#lobby[open] #findDoubles')
  assert.match(await host.innerText('#roomStatus'), /离开/)
  assert.deepEqual(errors, [])
  console.log('Offline doubles passed for four tabs, matchmaking, blind locks, lineup, team scores, exit and two-person co-op.')
} catch (error) {
  for (const p of pages) console.log((await p.locator('dialog[open], #roomName, #me, #them').allInnerTexts()).join(' ').slice(0, 350))
  await preview('failure')
  throw error
} finally {
  await browser.close()
}
