import assert from 'node:assert/strict'
import { SeatBot } from '../src/partner-practice.js'
import { runDoubles } from './doubles-room.mjs'
import { lockPicks } from './pvp-picks.mjs'

const snap = (p, name) =>
  process.env.RALLY_SCREENSHOTS && p.screenshot({ path: process.env.RALLY_SCREENSHOTS + '/' + name + '.png' })

async function invite(host, guest) {
  for (const p of [host, guest]) {
    await p.waitForSelector('#coopOffer', { timeout: 3000 })
    assert.equal(await p.isVisible('#coopLevel'), p === host)
  }
  assert.equal(await guest.isVisible('#coopChoice'), false)
  for (const [width, height] of [
    [1100, 700],
    [320, 568],
    [568, 320],
    [390, 844],
  ]) {
    await host.setViewportSize({ width, height })
    await snap(host, 'room-' + width)
    const info = await host.locator('#lobby').evaluate((dialog) => {
      const { top, bottom } = dialog.querySelector('#coopChoice').getBoundingClientRect()
      return {
        w: dialog.scrollWidth - dialog.clientWidth,
        h: dialog.scrollHeight - dialog.clientHeight,
        top,
        bottom,
      }
    })
    assert.ok(
      info.w <= 1 && info.h <= 1 && info.top >= 0 && info.bottom <= height,
      JSON.stringify({ width, info }),
    )
  }
  await host.setViewportSize({ width: 1100, height: 700 })
  await host.selectOption('#coopLevel', '1')
  await host.click('#coopChoice')
  await guest.waitForSelector('#coopChoice')
  assert.match(await guest.innerText('#coopOffer'), /标准/)
  await host.click('#coopChoice')
  await guest.waitForSelector('#coopChoice', { state: 'hidden' })
  await host.selectOption('#coopLevel', '0')
  await host.click('#coopChoice')
  await guest.waitForSelector('#coopChoice')
  assert.match(await guest.innerText('#coopOffer'), /轻松/)
  await snap(guest, 'accept')
  await guest.tap('#coopChoice')
}

await runDoubles(
  ['sukuna', null, 'fan', null],
  async ({ host, players, room, game, openPoint, wait, step }) => {
    const guest = players[2]
    assert.equal(room.coop, 0)
    assert.match(await guest.innerText('#roomName'), /合作双打/)
    await host.keyboard.press('c')
    await wait(() => game.current.striker.armed === 'fire')
    await openPoint(true)
    assert.equal(game.active, 1)
    step(0.06)
    await guest.waitForFunction(() => document.getElementById('shot').textContent.includes('会心'))
    await snap(guest, 'critical')
    // Both humans use the same normal input planner as practice for the rest
    // of the game. Computer opponents must still be driven by the lobby.
    // Fixed centre-line dispersion in the opening-shot fixture makes two
    // identical automated players loop forever. Use a repeatable range of shots.
    let seed = 835
    Math.random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32
    const humans = [0, 2].map((seat) => new SeatBot(game, seat, 2))
    for (let i = 0; i < 18000 && game.current.phase !== 'over'; i++) {
      for (const bot of humans) bot.think()
      step(1 / 40)
      if (!(i % 180)) await new Promise((r) => setTimeout(r, 10))
    }
    assert.equal(game.current.phase, 'over')
    for (const p of [host, guest]) {
      await p.waitForSelector('#matchResult[open]')
      assert.equal(await p.innerText('#resultMine'), String(game.score[0]))
      assert.equal(await p.innerText('#resultTheirs'), String(game.score[1]))
      assert.ok(await p.isHidden('#likeRival'))
      assert.ok(await p.isHidden('#nextRival'))
    }
    await guest.tap('#rematch')
    await host.waitForFunction(() => document.getElementById('rematch').textContent.includes('1/2'))
    await snap(host, 'vote')
    await host.click('#rematch')
    for (const p of [host, guest]) {
      await p.waitForSelector('#lockPlayer')
      assert.match(await p.innerText('#doublesLocks'), /装备就绪 2\/4/)
    }
    await Promise.all([host, guest].map(lockPicks))
    await wait(() => !!room.showdown)
    step(4.61)
    assert.equal(room.game.active, 1)
    for (let i = 0; i < 160 && room.game.active === 1; i++) step(1 / 60)
    assert.equal(room.game.active, 2)
    await guest.waitForFunction(() => document.getElementById('turnNow').textContent.endsWith('接球'))
    console.log('Both humans played a full co-op game', game.score, 'and rematched against a serving CPU.')
  },
  'coop-',
  invite,
)
