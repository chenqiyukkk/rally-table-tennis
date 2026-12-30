import test from 'node:test'
import assert from 'node:assert/strict'
import { PerspectiveCamera, Vector3 } from 'three'
import { Match } from '../server/match.js'
import { encodeSnapshot } from '../server/snapshots.js'
import { Game } from '../src/game.js'
import { applySnapshot } from '../src/playback.js'
import { seatCode } from '../src/doubles.js'
import { replayTiming } from '../src/review.js'
import { drawReview, reviewHud } from '../src/review-view.js'

const ids = ['ma', 'fan', 'liuge', 'captain']
const seats = [0, 1, 2, 3]
const credits = [5, 2, 2, 2]

function view(m, seat, watching = false) {
  const g = new Game()
  g.online = true
  g.spectating = watching
  const packet = JSON.parse(encodeSnapshot({ watching }, m, seat, true))
  applySnapshot(g, packet, packet.state)
  return g
}

function until(m, done) {
  for (let i = 0; i < 600 && !done(); i++) m.update(0.02)
  assert.ok(done(), JSON.stringify([m.current.phase, m.current.review, m.score]))
}

function hook(m, conceal) {
  const send = (op, v) => m.input(m.server, { op, v })
  send('cycle', 1)
  send('cycle', 1)
  assert.equal(m.current.kind, 2)
  for (const seat of seats) if (seat !== m.server) m.input(seat, { op: 'conceal', v: true })
  assert.ok(m.games.every(g => !g.hideServe))
  send('conceal', conceal)
  assert.equal(m.current.hideServe, conceal)
  send('charge')
  send('toss')
  send('press', 1)
  send('release', 1)
  assert.equal(m.current.phase, 'toss')
}

function hud(t) {
  const nodes = {}
  const element = id => nodes[id] ??= {
    style: {}, dataset: {}, toggleAttribute(key, value) { this[key] = value },
  }
  globalThis.document = { getElementById: element, body: { classList: { toggle() {} } } }
  globalThis.innerHeight = 800
  t.after(() => {
    delete globalThis.document
    delete globalThis.innerHeight
  })
  return g => {
    reviewHud(g, (id, value) => { element(id).textContent = value })
    return nodes
  }
}

function checkAccess(m, player) {
  for (const seat of seats) {
    assert.equal(view(m, seat).canChallengeServe, seat === player)
    if (seat !== player) m.input(seat, { op: 'challenge' })
  }
  assert.equal(view(m, player, true).canChallengeServe, false)
  assert.ok(!m.current.reviewQueued && !m.current.challenged)
}

test('personal review counters stay off the inactive pair while the queued call is public', t => {
  const renderHud = hud(t)
  for (const server of seats) {
    const m = new Match(ids, server)
    const receiver = m.next(server)
    for (const i of [server ^ 2, receiver ^ 2]) {
      assert.ok(renderHud(view(m, i)).serveCards.hidden)
    }
    assert.equal(renderHud(view(m, receiver)).serveCards.hidden, false)
    hook(m, false)
    for (const i of [server ^ 2, receiver ^ 2])
      assert.ok(renderHud(view(m, i)).serveCards.hidden)
    m.input(receiver, {op: 'challenge'})
    for (const i of seats) {
      const ui = renderHud(view(m, i))
      assert.equal(ui.serveCards.hidden, false)
      assert.match(ui.serveCards.textContent, new RegExp(seatCode(receiver)+'已申请鹰眼'))
    }
    until(m, () => !!m.current.review)
    for (const i of seats) assert.ok(renderHud(view(m, i)).serveCards.hidden)
  }
})

test('only the receiver can challenge, and all four seats replay the real server from the same eye', t => {
  t.mock.method(Math, 'random', () => 0.5)
  const renderHud = hud(t)
  for (const server of seats) {
    const m = new Match(ids, server, [null, null, { blade: 'jpen' }])
    const receiver = m.next(server)
    hook(m, true)
    checkAccess(m, receiver)
    if (server % 2) {
      m.input(receiver, { op: 'challenge' })
      assert.ok(m.current.reviewQueued)
    }
    until(m, () => m.active === receiver)
    if (!(server % 2)) {
      checkAccess(m, receiver)
      m.input(receiver, { op: 'challenge' })
    }
    assert.equal(m.current.review.stage, 'replay')
    assert.equal(m.current.review.hidden, true)
    const { eye } = m.current.launch
    assert.equal(eye.x, -m.games[receiver].human.x)
    const hit = m.games[server].human.swing
    for (const g of [...seats.map(i => view(m, i)), view(m, 0, true)]) {
      g.review.age = replayTiming.verdict
      const ui = renderHud(g)
      assert.ok(ui.challengeServe.hidden && !ui.reviewPanel.hidden)
      assert.equal(ui.reviewBy.textContent, seatCode(receiver) + '质疑')
      assert.match(ui.reviewDetail.textContent, /接发方得分.*保留次数/)
      const camera = new PerspectiveCamera(), ball = { position: new Vector3() }
      drawReview(g, camera, ball, (...args) => {
        assert.equal(args[12], ids[server])
        assert.deepEqual(args[14], m.games[server].equipment)
        assert.equal(args[0].swing.time, hit.time)
      }, null, false)
      assert.ok(camera.position.distanceTo(new Vector3(g.server * eye.x, eye.y, g.server * eye.z)) < 1e-9)
      assert.ok(ball.position.distanceTo(new Vector3(g.server * hit.x, hit.y, g.server * hit.z)) < 1e-9)
    }
    until(m, () => m.current.phase === 'point')
    assert.equal(m.score[receiver % 2], 1)
    assert.deepEqual(m.state(0).reviewCredits, credits)
  }
})

test('a failed challenge debits only the receiver and resumes the live ball', t => {
  t.mock.method(Math, 'random', () => 0.5)
  const renderHud = hud(t)
  const m = new Match(ids, 3)
  hook(m, false)
  assert.equal(renderHud(view(m, 0)).reviewLeft.textContent, '5 / 5')
  until(m, () => m.active === 0)
  const ball = structuredClone(m.current.ball)
  m.input(0, { op: 'challenge' })
  m.input(0, { op: 'challenge' })
  const partner = view(m, 2)
  partner.review.age = replayTiming.verdict
  assert.match(renderHud(partner).reviewDetail.textContent, /A1剩余 4 次/)
  until(m, () => m.current.review?.stage === 'resume')
  assert.deepEqual(m.current.ball, ball)
  assert.deepEqual(m.score, [0, 0])
  assert.deepEqual(m.state(2).reviewCredits, [4, 2, 2, 2])
  until(m, () => !m.current.review)
  assert.equal(view(m, 0).canChallengeServe, false)
  until(m, () => m.current.phase === 'ready')
  assert.deepEqual(m.state(0).credits, [4, 2])
})

test('only the server can appeal, with their own allowance and the original service order on a let', t => {
  t.mock.method(Math, 'random', () => 0)
  const renderHud = hud(t)
  for (const hidden of [true, false]) {
    const m = new Match(ids, 0)
    hook(m, hidden)
    until(m, () => m.active === 1)
    assert.equal(m.current.review.stage, 'call')
    checkAccess(m, 0)
    assert.equal(renderHud(view(m, 0)).reviewLeft.textContent, '5 / 5')
    assert.match(renderHud(view(m, 2)).callInfo.textContent, /等待 A1/)
    m.input(0, { op: 'challenge' })
    assert.equal(m.current.review.appeal, true)
    assert.equal(renderHud(view(m, 3)).reviewBy.textContent, 'A1申诉')
    until(m, () => m.current.phase === 'point')
    assert.equal(m.current.warning, !hidden)
    assert.deepEqual(m.score, [0, Number(hidden)])
    until(m, () => m.current.phase === 'ready')
    assert.equal(m.server, 0)
    assert.deepEqual(m.state(3).reviewCredits, [hidden ? 4 : 5, 2, 2, 2])
  }
})
