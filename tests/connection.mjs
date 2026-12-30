import assert from 'node:assert/strict'
import { runDoubles } from './doubles-room.mjs'
import { dismissUpdate } from './dismiss-update.mjs'

async function stalledLogin(browser, origin) {
  const page = await browser.newPage({ reducedMotion: 'reduce' })
  try {
    // TCP and the WebSocket handshake succeed, but the application never
    // acknowledges the login. There must be a way to retry without reloading.
    let registrations = 0
    await page.routeWebSocket('**/pvp', (ws) => ws.onMessage(() => registrations++))
    await page.goto(origin)
    await dismissUpdate(page)
    await page.click('#homePvp')
    await page.fill('#playerName', '慢网络')
    await page.click('#register')
    await page.waitForFunction(() => document.querySelector('#roomStatus').innerText.includes('超时'), null, {
      timeout: 12500,
    })
    assert.equal(registrations, 1)
    assert.ok(await page.isEnabled('#register'))
    assert.equal(await page.inputValue('#playerName'), '慢网络')
  } finally {
    await page.close()
  }
}

await runDoubles(
  ['sukuna', 'ma', 'fan', 'liuge'],
  async ({ browser, origin, players, room, game, step, until, openPoint, wait }) => {
    const [host, , ally] = players
    const peer = room.players[2]
    const login = stalledLogin(browser, origin).catch((error) => error)
    peer.delayUpdates = peer.delayPings = true
    const before = peer.pings || 0
    const heartbeat = setInterval(() => step(0.06), 60)
    try {
      await wait(() => peer.pings > before)
      // Simulate one lost ping. The other seats keep receiving their live
      // data while the partner is still displaying the last confirmed score.
      peer.delayPings = false
      await ally.waitForFunction(() => document.getElementById('pingMs').textContent === '同步中')
      await openPoint(true)
      until(() => game.current.phase === 'point')
      until(() => game.current.phase === 'ready')
      assert.deepEqual(game.score, [1, 0])
      await host.waitForFunction(() => document.getElementById('me').textContent === '1')
      assert.equal(await ally.innerText('#me'), '0')
      await ally.waitForSelector('#syncNotice', { timeout: 4500 })
      assert.match(await ally.innerText('#syncNotice'), /等待球台数据/)
      assert.ok(await host.isHidden('#syncNotice'))
      if (process.env.RALLY_SCREENSHOTS) {
        await ally.screenshot({ path: process.env.RALLY_SCREENSHOTS + '/connection.png' })
        await host.screenshot({ path: process.env.RALLY_SCREENSHOTS + '/host.png' })
      }
      peer.delayUpdates = false
      await ally.waitForSelector('#syncNotice', { state: 'hidden' })
      await ally.waitForFunction(() => document.getElementById('me').textContent === '1')
      await ally.waitForFunction(() => document.getElementById('pingMs').textContent.endsWith(' ms'), null, {
        timeout: 6000,
      })
      assert.ok(peer.pings > before + 1)
      assert.equal(await ally.innerText('#turnNow'), '队友发球')
      assert.ok(await ally.isDisabled('#start'))
      assert.deepEqual(game.score, [1, 0])
      const failure = await login
      if (failure) throw failure
      // A disconnected controller releases both the physical button and
      // the corresponding input on the actual WebSocket server.
      await host.bringToFront()
      await host.evaluate(async () => {
        window.pad = {
          index: 0,
          connected: true,
          mapping: 'standard',
          axes: [0, 0, 0, 0],
          buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
        }
        Object.defineProperty(navigator, 'getGamepads', { value: () => [window.pad] })
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
        window.pad.buttons[0].pressed = true
        window.pad.axes[0] = 0.8
      })
      await wait(() => game.current.charging != null && game.current.keys.has('KeyD'))
      await host.evaluate(() => {
        window.pad = null
      })
      await wait(() => game.current.charging == null && game.current.keys.size === 0)
      assert.equal(game.current.phase, 'ready')
      assert.equal(game.current.queue, null)
      assert.equal(game.current.held, null)
      assert.deepEqual(game.score, [1, 0])
      assert.equal(await host.innerText('#start kbd'), '空格')
    } finally {
      clearInterval(heartbeat)
    }
    peer.close()
    await host.waitForSelector('#roomOptions')
    await ally.waitForSelector('#register')
    assert.match(await ally.innerText('#roomStatus'), /中断/)
    assert.ok(await ally.isHidden('#syncNotice'))
    console.log(
      'Stalled handshake, lost ping, silent partner, catch-up, controller removal and clean disconnect passed.',
    )
  },
  'network-',
)
