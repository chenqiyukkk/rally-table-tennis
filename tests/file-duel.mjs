import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { lockPicks } from './pvp-picks.mjs'
import { trialClient } from './trial-client.mjs'

// A fresh, disconnected profile keeps the two tabs on the same local save
// without touching the user's browser, any local server or the public ladder.
const entry = new URL('../index.html', import.meta.url).href
const sukuna = process.argv.includes('--sukuna')
const checkShots = sukuna || process.argv.includes('--striker')
const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--enable-unsafe-swiftshader', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'],
})
try {
  const context = await browser.newContext({ offline: true, viewport: { width: 1120, height: 720 } })
  if (checkShots && !sukuna) {
    const body = await trialClient()
    await context.route(/\/rally\.js(\?|$)/, route => route.fulfill({ contentType: 'application/javascript', body }))
  }
  context.setDefaultTimeout(18000)
  const errors = []
  const names = ['本机星河', '本机白鹭']
  const pages = []
  for (const name of names) {
    const page = await context.newPage()
    pages.push(page)
    page.on('pageerror', e => errors.push(e.message))
    page.on('websocket', socket => errors.push('Unexpected WebSocket ' + socket.url()))
    await page.goto(entry)
    await page.waitForSelector('#homeMenu[open]')
    if (await page.isVisible('#updateDialog[open]')) await page.click('#acceptUpdate')
    assert.ok(await page.isEnabled('#homePvp'), 'Direct file launch must allow local duels')
    await page.click('#homePvp')
    await page.fill('#playerName', name)
    await page.click('#register')
    await page.waitForSelector('#findRated')
    assert.equal(await page.innerText('#profileName'), name)
    assert.match(await page.innerText('#profileRating'), /1500/)
  }

  const [host, guest] = pages
  await host.click('#findRated')
  await host.waitForSelector('#queueTime')
  await guest.click('#findRated')
  for (const [page, id] of [[host, sukuna ? 'sukuna' : checkShots ? 'striker' : 'heart'], [guest, 'waixie']]) {
    await page.click('#pickCharacter')
    await page.click('[data-profile="' + id + '"]')
    await page.click('#useCharacter')
    await lockPicks(page)
  }
  await Promise.all(pages.map(async page => {
    await page.waitForSelector('#lobby[data-screen="showdown"] #showdown')
    assert.deepEqual(await page.locator('.lineup-name').allTextContents(), names)
    assert.deepEqual(await page.locator('.lineup-character').allTextContents(), [sukuna ? '两面宿傩' : checkShots ? '凌风' : '大心脏', '外协'])
    await page.waitForSelector('#lobby', { state: 'hidden' })
    assert.match(await page.innerText('#roomName'), /排位/)
    assert.equal(page.url(), entry)
  }))

  if (checkShots) {
    await host.waitForSelector('#shotDock')
    assert.ok(await guest.isHidden('#shotDock'))
    assert.equal(await host.isDisabled('#arm-fire'), !sukuna)
    assert.deepEqual(await host.locator('#shotDock kbd').allTextContents(), ['Q', 'E', 'C'])
  }
  // Let a toss fall without striking. The point must reach both scoreboards.
  const serving = await host.isVisible('#myServe') ? host : guest
  await serving.keyboard.press('Space')
  await Promise.all(pages.map(page => page.waitForFunction(() =>
    Number(document.getElementById('me').textContent) + Number(document.getElementById('them').textContent) === 1,
  )))
  assert.deepEqual(await host.locator('#me,#them').allTextContents(),
    (await guest.locator('#me,#them').allTextContents()).reverse())

  // Keep the first (hosting) tab alive while the second concedes.
  await guest.keyboard.press('Escape')
  await guest.waitForSelector('#menu[open]')
  guest.once('dialog', dialog => dialog.accept())
  await guest.click('#restart')
  await guest.waitForSelector('#homeMenu[open]')
  await guest.close()
  await host.waitForSelector('#matchResult[open] #ratingChange')
  assert.match(await host.innerText('#ratingChange'), /1500.*1516.*\+16/)
  await host.click('#resultBoard')
  await host.waitForSelector('#standingsRows tr:nth-child(2)')
  assert.equal(await host.innerText('#myRank'), '#1')
  assert.equal(await host.innerText('#myRating'), '1516')
  assert.deepEqual(await host.locator('#standingsRows td:nth-child(2)').allTextContents(), names)
  assert.deepEqual(await host.locator('#standingsRows td:last-child').allTextContents(), ['1516', '1484'])
  assert.deepEqual(errors, [])
  console.log('Offline index.html: two tabs, registration, ranked queue, VS, score sync, concession and local standings passed.')
} finally {
  await browser.close()
}
