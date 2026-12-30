// Keep the SAME controllers, clocks, compact snapshot caches and clients
// across four consecutive full games. Every human-facing roster slot gets
// to serve first. A teammate can have no swing at the instant fire is hit.
import assert from 'node:assert/strict'
import { Match } from '../server/match.js'
import { encodeSnapshot } from '../server/snapshots.js'
import { playComputers, pickComputers } from '../server/coop.js'
import { athletes } from '../src/characters.js'
import { Game } from '../src/game.js'
import { SeatBot } from '../src/partner-practice.js'
import { Playback, applySnapshot } from '../src/playback.js'
import { criticalSwing } from '../src/manong-view.js'

const members = Object.keys(athletes).filter((id) => !athletes[id].cpuOnly)
const loops = Number(process.argv[2] ?? 1)
const base = Number(process.argv[3] ?? 9384)
const rand = Math.random
let games = 0,
  shots = 0,
  points = 0,
  partnerFlights = 0,
  states = 0,
  timeouts = 0
const observed = new Set()
function series(seed, ally, seat, level) {
  let v = seed
  Math.random = () => (v = (Math.imul(v, 1664525) + 1013904223) >>> 0) / 2 ** 32
  const room = { coop: level, locked: [], vs: [], votes: [], equipment: [] }
  pickComputers(room, (n) => Math.floor(Math.random() * n))
  room.locked[seat] = 'sukuna'
  room.locked[2 - seat] = ally
  for (const i of [0, 2]) room.equipment[i] = { blade: athletes[room.locked[i]].blade }
  const game = (room.game = new Match(room.locked, seat, room.equipment))
  const clients = [0, 2].map((i) => ({
    i,
    bot: new SeatBot(game, i, 1),
    ws: { compact: true },
    view: new Game(),
    playback: new Playback(),
  }))
  for (const { view } of clients) view.online = true
  let now = 0,
    packets = 0
  function sync(dt) {
    for (const { i, ws, view, playback } of clients) {
      const data = JSON.parse(encodeSnapshot(ws, game, i, packets % 48 === 0))
      const state = playback.accept(data, now)
      applySnapshot(view, data, state)
      playback.render(view, now + 8, dt)
      assert.equal(view.athleteId, room.locked[i])
      assert.deepEqual(view.score, game.score)
      assert.equal(view.phase, game.current.phase)
      assert.equal(view.doubles.active, game.active)
      if (game.current.phase === 'play' && game.current.ball.critical) {
        assert.ok(criticalSwing(view)?.critical)
        if ((game.active + 3) % 4 === seat && i !== seat) {
          observed.add(ally + '-' + seat + '-' + level)
          partnerFlights++
        }
      }
      if (packets % 71 === 3) assert.deepEqual(state, JSON.parse(encodeSnapshot({}, game, i, true)).state)
      states++
    }
    packets++
    game.events.length = 0
  }
  try {
    for (let round = 0; round < 4; round++) {
      assert.equal(game.current.phase, 'ready')
      assert.deepEqual(game.score, [0, 0])
      assert.equal(game.server, (round + seat) % 4)
      sync(1 / 60)
      let idle = 0,
        total = 0,
        previous,
        scheduled = false
      for (let frame = 0; frame < 62000; frame++) {
        if (!scheduled && total >= 3 && game.current.phase === 'ready') {
          game.input(seat, { op: 'timeout' })
          scheduled = true
          if (game.timeout) timeouts++
        }
        const dt = [1 / 60, 1 / 30, 1 / 20, 1 / 15][(frame + seed) % 4]
        for (const { bot } of clients) bot.think()
        playComputers(room, dt)
        now += dt * 1000
        const g = game.current,
          marker = [g.phase, g.rally, game.active].join('-')
        const change = previous !== marker
        idle = change ? 0 : idle + dt
        assert.ok(idle < 24, 'frozen rally')
        previous = marker
        shots += game.events.filter((e) => e[0] === 'bat').length
        const score = game.score[0] + game.score[1]
        assert.ok(score === total || score === total + 1)
        total = score
        if (change || game.events.length || frame % 37 === 0) sync(dt)
        if (g.phase === 'over') break
      }
      assert.equal(game.current.phase, 'over')
      assert.ok(Math.max(...game.score) >= 11 && Math.abs(game.score[0] - game.score[1]) >= 2)
      points += total
      games++
      // Computers always accept. Alternate which teammate accepts last.
      for (const i of round % 2 ? [0, 1, 3, 2] : [2, 3, 1, 0]) {
        game.input(i, { op: 'charge' })
        sync(1 / 60)
      }
    }
  } catch (e) {
    console.error({
      seed,
      level,
      lineup: room.locked,
      seat,
      active: game.active,
      phase: game.current.phase,
      score: game.score,
    })
    throw e
  }
}
try {
  for (let batch = 0; batch < loops; batch++) {
    for (const level of [0, 1, 2]) {
      for (const seat of [0, 2]) {
        for (const [idx, id] of members.entries())
          series(base + 100 * batch + level * 23 + seat * 6 + idx, id, seat, level)
        console.log(
          JSON.stringify({
            batch,
            level,
            seat,
            games,
            points,
            shots,
            states,
            timeouts,
            partnerFlights,
            covered: observed.size,
          }),
        )
      }
    }
  }
  assert.equal(observed.size, members.length * 2 * 3)
  assert.equal(games, members.length * 2 * 3 * 4 * loops)
} finally {
  Math.random = rand
}
