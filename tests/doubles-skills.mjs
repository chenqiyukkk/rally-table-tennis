import assert from 'node:assert/strict'
import { runDoubles } from './doubles-room.mjs'

await runDoubles(['captain','sukuna','gojo','dazuo'], async ({
  players, game, room, wait, until, snap, forehand, release,
}) => {
  const [server, receiver, partner, bench] = players
  const [captain, curse, caster, chant] = game.games
  const all = fn => Promise.all(players.map(fn))
  const credits = () => game.games.map(g => g.credits[0])
  const morale = () => game.games.map(g => g.conditions[0].morale)
  const challengers = []
  room.players.forEach((ws, i) => ws.on('message', raw => {
    if (JSON.parse(raw).op === 'challenge') challengers.push(i)
  }))
  assert.deepEqual(credits(), [2, 5, 2, 2])
  await partner.waitForSelector('#cast-red:disabled')
  await receiver.waitForSelector('#arm-drive')
  await server.waitForSelector('#skillButton:enabled')
  await bench.waitForSelector('#skillButton:enabled')

  // The bench player's skill is independent of the server's cast.
  const before = morale()
  await bench.keyboard.press('c')
  await wait(() => chant.skillActive)
  const after = morale()
  assert.deepEqual(after.slice(1, 3), before.slice(1, 3))
  assert.ok(after[0] < before[0] && after[3] > before[3])
  await Promise.all([
    all((p, i) => p.waitForFunction(side => {
      const cast = document.querySelector('.skill-cast[data-athlete=captain][data-seat=A1]')
      return cast?.dataset.side === side && cast.querySelector('b').textContent === '藏锋'
    }, i % 2 ? 'rival' : 'mine')),
    server.keyboard.press('c'),
  ])
  assert.ok(captain.skillActive)
  await server.waitForSelector('#skillButton.active:disabled')
  await server.keyboard.press('e')
  await server.keyboard.press('e')
  await server.waitForSelector('#hookOption')
  await server.keyboard.press('b')
  await server.waitForSelector('#hideServe:checked')
  assert.ok(captain.hideServe)
  await all(async (p, i) => assert.equal(await p.isVisible('#hookOption'), i === 0))
  await snap(server, 'conceal')

  async function challenge(verdict) {
    await server.keyboard.press('Space')
    await receiver.waitForSelector('#challengeServe')
    await all(async (p, i) => assert.equal(await p.isVisible('#challengeServe'), i === 1))
    assert.equal(await receiver.innerText('#reviewLeft'), '5 / 5')
    await bench.keyboard.press('Space')
    await receiver.keyboard.press('Space')
    await wait(() => captain.reviewQueued)
    await forehand(0)
    until(() => game.current.review?.stage === 'replay')
    await release(0)
    assert.equal(game.active, 1)
    assert.equal(game.current.launch.hidden, verdict === 'fault')
    assert.ok(game.current.launch.captainHook)
    await all(p => p.waitForSelector('#court canvas[data-view=review]'))
    until(() => game.current.review.age >= 2.4)
    await all(p => p.waitForSelector('#reviewPanel[data-result=' + verdict + ']'))
    await all(async p => assert.equal(await p.innerText('#reviewBy'), 'B1质疑'))
    await snap(partner, 'review-' + verdict)
    until(() => game.current.review?.stage !== 'replay')
  }

  // At the fixed server random value the closed stroke genuinely overlaps
  // the receiver's sightline and fails review. The open stroke is legal.
  await challenge('fault')
  assert.deepEqual(game.score, [0, 1])
  assert.deepEqual(credits(), [2, 5, 2, 2])
  assert.equal(captain.skillCooldown, 2)
  assert.equal(chant.skillCooldown, 3)
  until(() => game.current.phase === 'ready')
  await server.waitForSelector('#hookOption')
  await server.waitForFunction(() => document.getElementById('skillStatus').textContent === '冷却 2 回合')
  if (captain.hideServe) await server.keyboard.press('b')
  await wait(() => !captain.hideServe)
  await challenge('legal')
  assert.deepEqual(credits(), [2, 4, 2, 2])
  assert.equal(game.current.review.stage, 'resume')
  until(() => !game.current.review)
  assert.equal(game.active, 1)
  assert.deepEqual(game.score, [0, 1])

  // After the review, a real return must spend only this receiver's shot
  // and transfer the ball to the next racket. Cast from a touch client too.
  await receiver.waitForSelector('#arm-drive:enabled')
  await receiver.keyboard.press('e')
  await wait(() => curse.striker.armed === 'drive')
  await forehand(1)
  until(() => game.active === 2 || game.current.phase !== 'play')
  await release(1)
  assert.equal(game.active, 2, game.current.cause)
  assert.equal(game.current.ball.attack, 'drive')
  assert.equal(curse.striker.drive, 2)
  await partner.tap('#cast-red')
  await wait(() => caster.gojo.field?.kind === 'red')
  await partner.waitForSelector('#cast-red.cooling:disabled')
  await snap(partner, 'touch')
  assert.equal(caster.gojo.red, 4)
  assert.deepEqual(game.games.map(g => !!g.gojo), [false, false, true, false])
  assert.deepEqual(challengers, [1, 1])
  console.log('Doubles skills, hidden and legal hooks, all four review views, rotation and touch cast passed.')
}, 'skills-')
