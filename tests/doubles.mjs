import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { MatchTape } from '../src/replay.js'
import { runDoubles } from './doubles-room.mjs'

const ids = ['ma','fan','liuge','waixie']
async function checkOrder(page, seat, active) {
  const expected = Array.from({ length: 4 }, (_, i) => ['A1','B1','A2','B2'][(active + i) % 4])
  const chips = page.locator('#turnOrder > b')
  await page.waitForFunction(code => document.querySelector('#turnOrder > b')?.dataset.seat === code &&
    !document.getElementById('doublesTurn').hidden, expected[0], { timeout: 5000 })
  const order = await chips.evaluateAll(nodes => nodes.map(node => ({
    text: node.textContent,
    seat: node.dataset.seat,
    fits: node.scrollWidth <= node.clientWidth + 1,
  })))
  assert.deepEqual(order.map(c => c.seat), expected)
  assert.equal(order[(seat - active + 4) % 4].text, '你')
  assert.equal(order[((seat ^ 2) - active + 4) % 4].text, '队友')
  assert.ok(order.every(c => c.fits))
  assert.equal(await page.isVisible('#turnOrder'), true)
}
await runDoubles(ids, async ({ host, players, game, room, pageFor, until, snap, forehand, release, openPoint }) => {
  await Promise.all(players.map((page, seat) => checkOrder(page,seat,0)))
  if (process.env.RALLY_SCREENSHOTS) {
    const path = process.env.RALLY_SCREENSHOTS
    await host.screenshot({path:path+'/host.png'})
    for (const [width,height] of [[320,568],[568,320],[390,844]]) {
      await players[2].setViewportSize({width,height})
      await checkOrder(players[2], 2, 0)
      await players[2].screenshot({path:path+'/ally-'+width+'.png'})
    }
  }
  const watch = await pageFor('场边观众', '#homeHall')
  await watch.click('#hallMatches button')
  await watch.waitForSelector('#watchPlayers span')
  assert.equal(await watch.locator('#watchPlayers span').count(), 4)
  await snap(watch, 'watch')
  await snap(host, 'court')
  await players[2].keyboard.press('Space')
  await openPoint(true)
  for (const seat of [1, 2, 3, 0]) {
    assert.equal(game.active, seat)
    const page = players[seat]
    await page.waitForFunction(() => document.getElementById('turnNow').textContent === '轮到你接球')
    await Promise.all(players.map((page, i) => checkOrder(page,i,seat)))
    if (process.env.RALLY_SCREENSHOTS && seat === 2) {
      await page.screenshot({path:process.env.RALLY_SCREENSHOTS+'/turn.png'})
    }
    if (seat === 2) await snap(page, 'touch')
    if (seat === 3) await snap(page, 'rally')
    await forehand(seat)
    until(() => game.active !== seat || game.current.phase !== 'play')
    assert.equal(game.current.phase, 'play', game.current.cause)
    await release(seat)
  }
  assert.equal(game.current.rally, 5)
  until(() => game.current.phase === 'point')
  assert.deepEqual(game.score, [1, 0])
  await watch.waitForFunction(() => document.getElementById('watchScore').textContent === '1 ∶ 0')
  // From 0–0 through 11–0. The A servers hit legal serves and B misses
  // the toss. All four clients must receive the correct serving seat.
  for (let i = 1; i < 11; i++) {
    until(() => game.current.phase === 'ready')
    assert.equal(game.active, Math.floor(i / 2) % 4)
    if (i % 2 === 0) await checkOrder(players[2],2,game.active)
    await openPoint(game.active % 2 === 0)
    if (i === 10) {
      const phone = players[2]
      await phone.waitForFunction(() => !document.getElementById('rally').hidden &&
        !document.getElementById('pressure').hidden && document.getElementById('turnNow').textContent.endsWith('发球'))
      for (const [width,height] of [[390,844],[320,568],[568,320]]) {
        await phone.setViewportSize({width,height})
        await phone.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
        if (process.env.RALLY_SCREENSHOTS) await phone.screenshot({path:process.env.RALLY_SCREENSHOTS+'/pressure-'+width+'.png'})
        const [board, hint] = await Promise.all(['#scoreboard','#rally'].map(selector => phone.locator(selector).boundingBox()))
        assert.ok(board.x+board.width < hint.x || board.y+board.height < hint.y,
          JSON.stringify({ width, board, hint }))
      }
      await phone.setViewportSize({width:390,height:844})
    }
    until(() => ['point','over'].includes(game.current.phase))
    assert.deepEqual(game.score, [i+1, 0])
  }
  await watch.waitForSelector('#hallDialog[open]')
  await Promise.all(players.map(async (p, i) => {
    await p.waitForSelector('#matchResult[open]')
    assert.equal(await p.innerText('#resultTitle'), i % 2 ? '对方获胜' : '我方获胜')
    assert.equal(await p.innerText('#resultMine'), i % 2 ? '0' : '11')
    assert.ok(await p.isHidden('#likeRival'))
    assert.ok(await p.isHidden('#nextRival'))
  }))
  await snap(host, 'result')
  await host.click('#saveReplay')
  const [file] = await Promise.all([host.waitForEvent('download'), host.click('#replaySave')])
  const tape = await MatchTape.open(new Blob([await readFile(await file.path())]))
  assert.deepEqual(tape.players.map(p => p.id), ids)
  assert.deepEqual(tape.sample(tape.duration).score, [11,0])
  assert.ok(await host.isEnabled('#replayPlay'))
  await snap(host, 'replay')
  await host.click('#replayClose')
  for (const i of [0,1,2]) await players[i].click('#rematch')
  await host.waitForFunction(() => document.getElementById('rematch').textContent.includes('3/4'))
  await players[3].click('#rematch')
  await Promise.all(players.map(p => p.waitForSelector('#lockPlayer')))
  assert.equal(room.first, 1)
  console.log('Four-player invitation, five-stroke rally, spectator, 11–0, replay and unanimous rematch passed.')
})
