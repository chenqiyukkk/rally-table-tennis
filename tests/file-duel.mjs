import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { lockPicks } from './pvp-picks.mjs'
import { trialClient } from './trial-client.mjs'

// A fresh, disconnected profile keeps the two tabs on the same local save
// without touching the user's browser, any local server or the public ladder.
const entry = new URL('../index.html', import.meta.url).href
const sukuna = process.argv.includes('--sukuna')
const checkShots = sukuna || process.argv.includes('--striker')
const bp = process.argv.includes('--bp')
const browser = await chromium.launch({
  channel: 'chrome',
  args: [
    '--enable-unsafe-swiftshader',
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
  ],
})
try {
  const context = await browser.newContext({ offline: true, viewport: { width: 1120, height: 720 } })
  if (checkShots && !sukuna) {
    const body = await trialClient()
    await context.route(/\/rally\.js(\?|$)/, (route) =>
      route.fulfill({ contentType: 'application/javascript', body }),
    )
  }
  context.setDefaultTimeout(18000)
  const errors = []
  const names = ['本机星河', '本机白鹭']
  const pages = []
  for (const name of names) {
    const page = await context.newPage()
    if (bp) {
      // Inspect arrivals before either socket can filter other recipients.
      await page.addInitScript(() => {
        window.incoming = []
        window.refereeMessages = []
        window.Worker = class extends Worker {
          constructor(...args) {
            super(...args)
            this.addEventListener('message', ({ data }) => window.refereeMessages.push(data))
          }
        }
        window.BroadcastChannel = class extends BroadcastChannel {
          constructor(name) {
            super(name)
            this.addEventListener('message', ({ data }) => {
              if (data.packet || data.data) window.incoming.push(JSON.parse(data.packet ?? data.data))
            })
          }
        }
      })
    }
    pages.push(page)
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('websocket', (socket) => errors.push('Unexpected WebSocket ' + socket.url()))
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
    if (bp) await page.click('[data-best-of="3"]')
  }

  const [host, guest] = pages
  async function pair() {
    await host.click('#findRated')
    await host.waitForSelector('#queueTime')
    await guest.click('#findRated')
  }
  if (bp) {
    const teams = [
      ['heart', 'ma', 'liuge'],
      ['waixie', 'fan', 'captain'],
    ]
    const card = (id) => '[data-bp-id="' + id + '"]'
    async function checkInbox() {
      for (const [seat, page] of pages.entries()) {
        const { messages, storage } = await page.evaluate(() => ({
          messages: window.incoming,
          storage: window.refereeMessages,
        }))
        // The owner page performs storage writes only. Even the unfiltered
        // worker channel must not deliver an opponent's lineup to that page.
        if (seat === 0) assert.ok(storage.length)
        for (const message of storage) assert.deepEqual(Object.keys(message), ['profiles'])
        const drafts = messages.filter((m) => m.bp?.order).map((m) => m.bp)
        assert.ok(drafts.length)
        for (const m of messages) assert.ok(!m.op, 'another player’s outgoing packet reached seat ' + seat)
        for (const draft of drafts) {
          assert.deepEqual(draft.order.slice().sort(), teams[seat].slice().sort())
          assert.deepEqual(draft.picks, [teams[seat], teams[1 - seat]])
          assert.equal(draft.orders, undefined)
        }
      }
    }
    // Cancel the first pairing before kickoff and reverse the lock order.
    for (const firstLock of [1, 0]) {
      for (const page of pages)
        await page.evaluate(() => {
          window.incoming = []
        })
      await pair()
      for (const page of pages) {
        await page.click(card('gojo'))
        await page.click('#bpConfirm')
      }
      await host.waitForSelector('#bpDraft[data-stage=pick]')
      const first = (await host.isEnabled(card('ma'))) ? 0 : 1
      for (let turn = 0; turn < 6; turn++) {
        const seat = first ^ turn % 2
        await pages[seat].click(card(teams[seat][Math.floor(turn / 2)]))
        await pages[seat].click('#bpConfirm')
      }
      for (const page of pages) await page.waitForSelector('#bpDraft[data-stage=order]')
      for (const seat of [firstLock, 1 - firstLock]) {
        const page = pages[seat]
        // Always perform an actual private swap before confirming.
        await page.click(card(teams[seat][1]))
        await page.click(card(teams[seat][2]))
        const initial = await page.locator('#bpGrid button').first().getAttribute('data-bp-id')
        if (initial !== teams[seat][0]) {
          await page.click(card(initial))
          await page.click(card(teams[seat][0]))
        }
        await page.click('#bpConfirm')
        if (seat === firstLock) {
          const other = pages[1 - seat]
          await other.waitForFunction(() =>
            document.querySelector('#bpInfo').textContent.includes('对手已排好'),
          )
          assert.ok(await other.isEnabled('#bpConfirm'))
          await checkInbox()
        }
      }
      for (const page of pages) await page.click('#equipmentMenu[open] #saveEquipment')
      await checkInbox()
      if (firstLock === 1) {
        await guest.click('#cancelPair')
        for (const page of pages) await page.waitForSelector('#findRated:enabled')
      } else {
        for (const page of pages) await page.click('#lockEquipment')
      }
    }
  } else {
    await pair()
    for (const [page, id] of [
      [host, sukuna ? 'sukuna' : checkShots ? 'striker' : 'heart'],
      [guest, 'waixie'],
    ]) {
      await page.click('#pickCharacter')
      await page.click('[data-profile="' + id + '"]')
      await page.click('#useCharacter')
      await lockPicks(page)
    }
  }
  await Promise.all(
    pages.map(async (page) => {
      await page.waitForSelector('#lobby[data-screen="showdown"] #showdown')
      assert.deepEqual(await page.locator('.lineup-name').allTextContents(), names)
      assert.deepEqual(await page.locator('.lineup-character').allTextContents(), [
        sukuna ? '两面宿傩' : checkShots ? '凌风' : '大心脏',
        '外协',
      ])
      await page.waitForSelector('#lobby', { state: 'hidden' })
      assert.match(await page.innerText('#roomName'), /排位/)
      assert.equal(page.url(), entry)
    }),
  )

  if (checkShots) {
    await host.waitForSelector('#shotDock')
    assert.ok(await guest.isHidden('#shotDock'))
    assert.equal(await host.isDisabled('#arm-fire'), !sukuna)
    assert.deepEqual(await host.locator('#shotDock kbd').allTextContents(), ['Q', 'E', 'C'])
  }
  // Let a toss fall without striking. The point must reach both scoreboards.
  const serving = (await host.isVisible('#myServe')) ? host : guest
  await serving.keyboard.press('Space')
  await Promise.all(
    pages.map((page) =>
      page.waitForFunction(
        () =>
          Number(document.getElementById('me').textContent) +
            Number(document.getElementById('them').textContent) ===
          1,
      ),
    ),
  )
  assert.deepEqual(
    await host.locator('#me,#them').allTextContents(),
    (await guest.locator('#me,#them').allTextContents()).reverse(),
  )

  if (process.argv.includes('--close-host')) {
    await host.close()
    await guest.waitForFunction(
      () => JSON.parse(localStorage.getItem('rally.offline.players.v1'))[0].losses === 1,
    )
    const saved = await guest.evaluate(() => JSON.parse(localStorage.getItem('rally.offline.players.v1')))
    assert.deepEqual(
      saved.map((p) => p.rating),
      [1484, 1516],
    )
    assert.deepEqual(errors, [])
    console.log('Closing the offline owner settles exactly one forfeit.')
  } else {
    // Keep the first (hosting) tab alive while the second concedes.
    await guest.keyboard.press('Escape')
    await guest.waitForSelector('#menu[open]')
    guest.once('dialog', (dialog) => dialog.accept())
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
    console.log(
      'Offline index.html: two tabs, registration, ranked queue, VS, score sync, concession and local standings passed.',
    )
  }
} finally {
  await browser.close()
}
