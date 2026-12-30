import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PracticeTable, SeatBot } from '../src/partner-practice.js'
import { secondBindings } from '../src/team-controls.js'
import { normalizeBindings } from '../src/keybindings.js'
import { criticalSwing } from '../src/manong-view.js'

const base = { lineup: ['ma', 'fan', 'sukuna', 'waixie'], first: 2, level: 1 }
function pair(padIndex = null) {
  return new PracticeTable({ ...base, shared: true, padIndex })
}
function go(table, n) {
  for (let i = 0; i < n; i++) table.advance(1 / 60)
}
function controller() {
  return {
    index: 1,
    connected: true,
    mapping: 'standard',
    axes: [0, 0, 0, 0],
    buttons: Array.from({ length: 17 }, () => ({ value: 0, pressed: false })),
  }
}
test('two people take A1 and A2 without silently replacing the previous practice partner', () => {
  const single = new PracticeTable(base)
  assert.ok(!single.friend)
  assert.deepEqual(
    single.bots.map((b) => b.seat),
    [1, 2, 3],
  )
  const table = pair()
  assert.ok(table.friend)
  assert.deepEqual(
    table.bots.map((b) => b.seat),
    [1, 3],
  )
  go(table, 180)
  assert.equal(table.match.current.phase, 'ready')
  assert.equal(table.match.current.charging, null)
  assert.equal(table.friend.padIndex, null)
  assert.equal(pair(1).friend.padIndex, 1)
  assert.equal(pair('0').friend.padIndex, null)
})
test('the second key map reserves no first-player actions, including custom bindings', () => {
  const basic = secondBindings(() => {})
  assert.equal(basic.get('KeyI'), 'KeyW')
  assert.equal(basic.get('ArrowUp'), 'Space')
  assert.equal(basic.get('ArrowDown'), 'KeyC')
  assert.equal(basic.get('ArrowLeft'), 'Forehand')
  assert.equal(basic.get('ArrowRight'), 'Backhand')
  assert.equal(basic.get('KeyP'), 'ShiftLeft')
  const playerOne = normalizeBindings({
    KeyW: 'KeyI',
    ArrowLeft: 'Mouse0',
    Forehand: 'ArrowLeft',
    KeyB: 'KeyL',
    KeyQ: 'KeyU',
    KeyT: 'KeyO',
    KeyA: 'KeyP',
  })
  const used = new Map(Object.entries(playerOne).map(([id, key]) => [key, id]))
  const custom = secondBindings((code) => used.get(code))
  assert.deepEqual(new Set(custom.values()), new Set(basic.values()))
  for (const key of custom.keys())
    assert.ok(!used.has(key) || ['ArrowLeft', 'ArrowRight'].includes(used.get(key)))
})
test('A2 can serve a real opening skill and does not consume the owner’s shot or camera', (t) => {
  let seed = 705
  t.mock.method(Math, 'random', () => ((seed = Math.imul(1664525, seed) + 1013904223) >>> 0) / 2 ** 32)
  const table = pair()
  const { match, friend } = table
  const [a, , b] = match.games
  b.easyServe = true
  const key = (name, down) => friend.key(name, down, 1)
  key('KeyJ', true)
  assert.ok(b.keys.has('KeyA'))
  assert.ok(!a.keys.has('KeyA'))
  key('KeyJ', false)
  key('ArrowDown', true)
  key('ArrowDown', false)
  assert.equal(b.striker.armed, 'fire')
  key('ArrowUp', true)
  go(table, 13)
  assert.notEqual(b.charging, null)
  assert.equal(a.charging, null)
  key('ArrowUp', false)
  assert.equal(b.phase, 'toss')
  key('ArrowLeft', true)
  go(table, 5)
  assert.equal(b.held.hand, 1)
  key('ArrowLeft', false)
  for (let i = 0; i < 100 && match.current.phase === 'toss'; i++) go(table, 1)
  const s = table.read()
  assert.equal(s.phase, 'play')
  assert.equal(s.doubles.active, 3)
  assert.ok(s.ball.critical)
  assert.equal(criticalSwing(s), s.partner.swing)
  assert.equal(s.human.swing, null)
})
test('direction keys supply controlled spin only while 2P holds the racket, not on movement alone', () => {
  const table = pair(),
    { friend, match } = table
  const b = match.games[2]
  friend.key('KeyL', true, 0)
  assert.equal(b.motion.speed, 0)
  friend.key('ArrowUp', true, 10)
  friend.key('ArrowUp', false, 25)
  friend.key('KeyI', true, 27)
  friend.key('ArrowRight', true, 30)
  assert.equal(b.held.hand, -1)
  assert.ok(b.motion.aim > 0.4 && b.motion.up > 0.3 && b.motion.speed > 0)
  friend.key('ArrowRight', false, 90)
  friend.key('KeyI', false, 93)
  friend.key('KeyL', false, 100)
  friend.advance(101)
  assert.equal(b.motion.up, 0)
  assert.equal(b.motion.speed, 0)
  assert.equal(match.games[0].motion.aim, 0)
})
test('pausing stops both sets of keys, including held tosses and stale releases', () => {
  const table = pair(),
    { friend, match } = table
  table.input('down', 'KeyA')
  friend.key('KeyP', true, 12)
  friend.key('ArrowUp', true, 15)
  assert.notEqual(match.current.charging, null)
  table.input('pause', true)
  friend.key('ArrowUp', false, 34)
  assert.equal(match.current.charging, null)
  assert.ok(match.games.every((g) => !g.keys.size))
  table.input('pause', false)
  friend.key('ArrowUp', false, 120)
  go(table, 5)
  assert.equal(match.current.phase, 'ready')
  assert.equal(match.current.charging, null)
})
test('only the assigned standard pad can drive 2P, requiring neutral on entry and safe disconnect', () => {
  const table = pair(1),
    { friend, match } = table
  const pad = controller()
  const tick = (time) => friend.pad(pad, time)
  pad.buttons[0].pressed = true
  tick(1)
  tick(20)
  assert.equal(match.current.charging, null)
  pad.buttons[0].pressed = false
  tick(40)
  pad.axes = [-0.7, 0, 0.55, -0.4]
  pad.buttons[0].pressed = true
  tick(60)
  assert.notEqual(match.current.charging, null)
  assert.ok(match.current.keys.has('KeyA'))
  assert.ok(match.current.motion.aim > 0.2)
  assert.equal(match.games[0].keys.size, 0)
  assert.equal(friend.pad({ ...pad, index: 0 }, 80), 'lost')
  assert.equal(match.current.charging, null)
  assert.equal(match.current.keys.size, 0)
  assert.equal(friend.padIndex, null)
  friend.key('ArrowUp', true, 100)
  assert.notEqual(match.current.charging, null)
})
test('a game can finish through all four servers and restart with two local seats, no phantom bot', () => {
  const table = pair()
  const team = [0, 2].map((i) => new SeatBot(table.match, i, 1))
  const servers = new Set()
  for (let i = 0; i < 45000 && table.match.current.phase !== 'over'; i++) {
    servers.add(table.match.server)
    for (const player of team) player.think()
    table.advance(1 / 60)
  }
  assert.equal(table.match.current.phase, 'over')
  assert.equal(servers.size, 4)
  table.rematch()
  assert.equal(table.match.current.phase, 'ready')
  assert.equal(table.match.server, 3)
  assert.ok(table.friend)
  assert.deepEqual(
    table.bots.map((b) => b.seat),
    [1, 3],
  )
})
