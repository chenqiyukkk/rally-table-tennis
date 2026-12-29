import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createLobby } from '../server/lobby.js'
import { createProfiles } from '../src/player-profiles.js'
import { normalizeEquipment } from '../src/equipment.js'

function fixture() {
  const store = createProfiles([], () => {})
  const send = (ws, data) => ws.log.push(structuredClone(data))
  const lobby = createLobby(store, send, (ws, game, seat, start) =>
    send(ws, { start, state: game.state(seat) }),
  )
  function client(name) {
    const ws = { readyState: 1, log: [] }
    ws.send = (op, v, extra) => lobby.input(ws, { op, v, id: ws.room?.id, ...extra })
    ws.last = (key) => ws.log.findLast((p) => p[key] !== undefined)?.[key]
    ws.send('register', name)
    return ws
  }
  function pair(bestOf, wheel) {
    const players = [client('甲'), client('乙')]
    players.forEach((p) => p.send('queue', 'rated', { bestOf, wheel }))
    return players[0].room
  }
  function pick(room) {
    const { bp, players } = room
    const teams = [
      ['ma', 'fan', 'heart', 'liuge', 'captain'],
      ['waixie', 'captain', 'dazuo', 'gibbon', 'ma'],
    ]
    players[0].send('ban', 'gojo')
    players[1].send('ban', 'sukuna')
    while (bp.stage === 'pick') {
      const seat = bp.next
      const id = teams[seat][bp.picks[seat].length]
      players[seat].send('pick', id, { turn: bp.turn })
      assert.equal(bp.picks[seat].at(-1), id)
    }
  }
  function play(room) {
    const { bp, players, first } = room
    if (bp.stage === 'ban') {
      pick(room)
      players.forEach((p, i) => p.send('order', bp.picks[i]))
    }
    if (!room.showdown)
      for (const p of players) p.send('lockEquipment', null, { equipment: normalizeEquipment() })
    assert.equal(room.showdown, 4.6)
    lobby.tick(4.6, 1)
    assert.equal(room.game.first, first)
  }
  function win(room, seat, tick = true) {
    const g = room.game
    g.score = [9, 9]
    g.score[seat] = 10
    g.current.phase = 'point'
    g.current.winner = g.active === seat ? 1 : -1
    g.settle()
    if (tick) lobby.tick(0.01, 2)
  }
  return { lobby, client, pair, pick, play, win, store }
}

test('ranked single, BO3, BO5 and casual queues never mix, even after the rating gap expires', () => {
  const { lobby, client } = fixture()
  const modes = [undefined, 3, 5, null]
  function join(i, name) {
    const p = client(name)
    p.send('queue', i === 3 ? undefined : 'rated', { bestOf: modes[i] })
    p.queuedAt -= 30000
    return p
  }
  const a = modes.map((_, i) => join(i, 'a' + i))
  lobby.tick(1, 40)
  assert.ok(a.every((p) => !p.room))
  for (const i of [2, 0, 3, 1]) {
    const rival = join(i, 'b' + i)
    assert.ok(rival.room)
    assert.equal(rival.room, a[i].room)
  }
  const bad = client('坏请求')
  bad.send('queue', 'rated', { bestOf: 7 })
  assert.match(bad.last('notice'), /赛制/)
  assert.equal(lobby.inspect().queued, 0)
})

test('only the current picker can commit one legal, fresh pick after simultaneous bans', () => {
  const { pair } = fixture()
  const room = pair(3),
    { bp, players } = room
  const a = players[bp.next],
    b = players[1 - bp.next]
  a.send('ban', 'manong')
  a.send('lock', 'ma')
  a.send('lockCharacter', 'ma')
  a.send('lockEquipment', null, { equipment: normalizeEquipment() })
  assert.deepEqual(bp.bans, [null, null])
  assert.deepEqual(room.locked, [null, null])
  const before = b.log.length
  a.send('ban', 'gojo')
  a.send('ban', 'fan')
  assert.equal(b.log.length, before)
  assert.deepEqual(a.last('bp').bans, ['gojo', null])
  b.send('ban', 'gojo')
  assert.equal(bp.available().length, 10)
  assert.deepEqual(b.last('bp').bans, ['gojo', 'gojo'])
  b.send('pick', 'ma', { turn: 0 })
  a.send('pick', 'gojo', { turn: 0 })
  a.send('pick', 'manong', { turn: 0 })
  a.send('preview', 'ma')
  assert.deepEqual(bp.picks, [[], []])
  a.send('pick', 'fan', { turn: 0 })
  assert.deepEqual(b.last('bp').picks, [[], ['fan']])
  assert.ok(b.last('bp').mine)
  b.send('pick', 'fan', { turn: 1 })
  assert.equal(bp.turn, 1)
  b.send('pick', 'ma', { turn: 1 })
  a.send('pick', 'heart', { turn: 0 })
  a.send('pick', 'fan', { turn: 2 })
  assert.equal(bp.turn, 2)
  a.send('pick', 'heart', { turn: 2 })
  assert.deepEqual(b.last('bp').picks, [['ma'], ['fan', 'heart']])
})

test('both fifth picks can cross teams and lead off after two distinct bans without disclosing either order', () => {
  const { pair, pick, lobby } = fixture()
  const room = pair(5),
    {
      bp,
      players: [a, b],
    } = room
  pick(room)
  assert.equal(bp.stage, 'order')
  assert.deepEqual(
    bp.picks.map((team) => team.length),
    [5, 5],
  )
  assert.equal(new Set(bp.picks.flat()).size, 8)
  const [x, y] = bp.picks.map((team) => team.slice().reverse())
  for (const invalid of [null, {}, x.slice(1), [x[0], ...x.slice(0, 4)], y, ['gojo', ...x.slice(1)]]) {
    a.send('order', invalid)
    assert.equal(bp.confirmed[0], false)
  }
  const before = b.log.length
  a.send('arrange', x)
  assert.equal(b.log.length, before)
  b.send('arrange', y)
  a.send('order', x)
  assert.deepEqual(b.last('bp').picks, [bp.picks[1], bp.picks[0]])
  assert.deepEqual(b.last('bp').order, y)
  assert.ok(b.last('bp').rivalReady)
  assert.ok(!JSON.stringify(b.log).includes(JSON.stringify(x)))
  a.send('arrange', bp.picks[0])
  a.send('order', bp.picks[0])
  b.send('order', y)
  assert.deepEqual(room.locked, [x[0], y[0]])
  assert.equal(a.last('bp').selected, x[0])
  assert.equal(a.last('bp').order, undefined)
  assert.ok(!JSON.stringify(a.log).includes(JSON.stringify(y)))
  a.send('lockEquipment', null, { equipment: normalizeEquipment({ blade: 'jpen' }) })
  assert.ok(!JSON.stringify(b.log).includes('jpen'))
  assert.equal(a.last('showdown'), undefined)
  lobby.disconnect(b)
  assert.equal(a.last('rating'), undefined)
})

for (const [bestOf, winners, gain] of [
  [3, [1, 1], 18],
  [3, [0, 1, 0], 17],
  [5, [0, 0, 0], 19],
  [5, [1, 1, 0, 1], 18],
  [5, [1, 0, 1, 0, 0], 17],
]) {
  test(
    'BO' + bestOf + ' rotates serve, keeps lineups and settles once after ' + winners.length + ' games',
    () => {
      const { pair, play, win, lobby, store, client } = fixture()
      const room = pair(bestOf)
      const [a, b] = room.players,
        first = room.first
      const viewer = client('观众')
      viewer.send('hall', true)
      for (const [i, winner] of winners.entries()) {
        assert.equal(room.first, first ^ i % 2)
        if (i === 4) {
          assert.deepEqual(room.bp.series.wins, [2, 2])
          assert.ok(room.showdown)
          assert.equal(a.last('bp').scores.length, 0)
        }
        play(room)
        assert.deepEqual(room.bp.bans, ['gojo', 'sukuna'])
        assert.deepEqual(
          room.locked,
          room.bp.orders.map((team) => team[i]),
        )
        assert.deepEqual(
          a.last('showdown').players.map((p) => p.athleteId),
          room.locked,
        )
        assert.equal(a.last('showdown').serve, room.first === 0)
        if (!i) {
          viewer.send('watch', room.id)
          viewer.send('seat', 2)
        }
        assert.equal(viewer.last('watching').id, room.id)
        assert.equal(room.viewers.get(viewer), i === 0 ? 2 : 6)
        assert.ok(!viewer.log.some((p) => p.bp || p.paired || p.showdown))
        for (const order of room.bp.orders)
          assert.ok(!JSON.stringify(viewer.log).includes(JSON.stringify(order)))
        win(room, winner)
        assert.deepEqual(a.last('series').wins, b.last('series').wins.slice().reverse())
        if (i < winners.length - 1) {
          assert.equal(store.standings().total, 0)
          assert.equal(a.last('rating'), undefined)
          assert.equal(viewer.last('watchEnded'), undefined)
          const id = room.id
          a.send('nextGame', null, { round: i })
          assert.deepEqual(room.votes, [false, false])
          a.send('nextGame', null, { round: i + 1 })
          a.send('nextGame', null, { round: i + 1 })
          assert.ok(room.breakTime)
          if (i % 2) lobby.tick(61, 2)
          else b.send('nextGame', null, { round: i + 1 })
          assert.equal(room.id, id)
          viewer.send('seat', 6)
          assert.equal(viewer.last('audience').id, id)
          assert.equal(viewer.last('audience').seats[6], '观众')
          assert.equal(room.breakTime, 0)
          assert.equal(a.log.filter((p) => p.paired).length, 1)
          assert.ok(room.showdown > 0)
        }
      }
      assert.equal(viewer.last('watching').bestOf, bestOf)
      assert.ok(viewer.last('watchEnded'))
      assert.equal(a.last('series').finished, true)
      const winner = room.players[winners.at(-1)]
      const loser = room.players[1 - winners.at(-1)]
      assert.deepEqual(winner.last('rating'), {
        before: 1500,
        delta: gain,
        after: 1500 + gain,
        marginDelta: gain - 16,
      })
      assert.deepEqual(loser.last('rating'), {
        before: 1500,
        delta: -gain,
        after: 1500 - gain,
        marginDelta: 16 - gain,
      })
      assert.deepEqual(
        store.standings().rows.map((p) => p.rating),
        [1500 + gain, 1500 - gain],
      )
      a.send('nextGame')
      lobby.tick(70, 3)
      lobby.disconnect(b)
      assert.equal(a.log.filter((p) => p.rating).length, 1)
      assert.equal(store.standings().total, 2)
      assert.equal(store.get('甲').wins + store.get('甲').losses, 1)
    },
  )
}

test('forfeits at a tied score only transfer base Elo, even if the client claims a margin', () => {
  for (const stage of ['break', 'vs', 'play', 'serve']) {
    const { lobby, pair, play, win } = fixture()
    const room = pair(5)
    for (const seat of [0, 1]) {
      play(room)
      win(room, seat)
      if (seat === 0 || stage !== 'break') lobby.tick(61, 1)
    }
    if (stage === 'play' || stage === 'serve') play(room)
    const [a, b] = room.players
    if (stage === 'serve') lobby.tick(46, 2)
    else a.send('leave', null, { margin: 3, bestOf: 5 })
    assert.equal(Math.abs(a.last('rating').delta), 16, stage)
    assert.equal(a.last('rating').delta, -b.last('rating').delta)
    assert.equal(b.last('rating').marginDelta, undefined)
  }
})

test('only a positive lead in completed games earns a margin bonus after a disconnect', () => {
  for (const seat of [0, 1]) {
    const { lobby, pair, play, win } = fixture()
    const room = pair(5)
    for (let i = 0; i < 2; i++) {
      play(room)
      win(room, 0)
      lobby.tick(61, 1)
    }
    play(room)
    lobby.disconnect(room.players[seat])
    const gain = room.players[1 - seat].last('rating').delta
    assert.equal(gain, seat === 0 ? 16 : 18)
    assert.equal(room.players[seat].last('rating').delta, -gain)
  }
})

test('timers handle each turn separately, preserve custom emotes and honor the latest private swap', () => {
  const { lobby, pair, win } = fixture()
  const room = pair(5, ['heart']),
    {
      bp,
      players: [a, b],
    } = room
  lobby.tick(21, 1)
  for (let turn = 0; turn < 10; turn++) {
    assert.equal(bp.turn, turn)
    lobby.tick(21, 1)
  }
  assert.equal(bp.stage, 'order')
  for (const team of bp.picks) {
    assert.equal(new Set(team).size, 5)
    assert.ok(team.every((id) => !bp.bans.includes(id)))
  }
  const order = bp.picks[0].slice().reverse()
  a.send('arrange', order)
  lobby.tick(46, 2)
  assert.equal(room.locked[0], order[0])
  b.send('lockEquipment', null, { equipment: normalizeEquipment(), wheel: ['bow'] })
  lobby.tick(46, 2)
  lobby.tick(5, 2)
  a.send('emote', 'heart')
  assert.equal(room.game.games[0].human.emote.id, 'heart')
  assert.equal(room.game.wheels[1][0], 'bow')
  win(room, 1)
  lobby.tick(61, 2)
  assert.equal(room.locked[0], order[1])
  lobby.tick(5, 3)
  a.send('emote', 'heart')
  assert.equal(room.game.games[0].human.emote.id, 'heart')
  const server = room.players[room.game.active]
  lobby.tick(46, 4)
  assert.equal(server.last('state').cause, '发球超时')
  assert.ok(server.last('series').finished)
  assert.equal(server.last('rating').delta, server === a ? -17 : -16)
})

test('failed reviews follow each player across games, including changes to and from captain', () => {
  const { pair, play, win, lobby } = fixture()
  const room = pair(5)
  // Seat 1 fields captain only in game two. Both seats spend two in game one.
  for (const [i, allowance] of [
    [2, 2],
    [3, 0],
    [0, 0],
    [0, 0],
  ].entries()) {
    play(room)
    assert.deepEqual(room.game.state(0).credits, allowance)
    assert.deepEqual(room.game.state(1).credits, allowance.slice().reverse())
    // Advance failed challenges through the live match so the two seat views must agree.
    for (const seat of i === 0 ? [0, 0, 1, 1] : i === 1 ? [0] : []) {
      const game = room.game,
        g = game.current
      Object.assign(g, {
        phase: 'play',
        rally: 1,
        server: seat === game.active ? -1 : 1,
        launch: { hidden: false },
        challenged: false,
      })
      const before = game.games[seat].credits[0]
      room.players[seat].send('challenge')
      assert.equal(g.review.stage, 'replay')
      g.review.age = 4
      game.update(0.02)
      assert.equal(game.games[seat].credits[0], before - 1)
      assert.equal(game.games[1 - seat].credits[1], before - 1)
      g.review = null
    }
    win(room, i % 2)
    lobby.tick(61, 1)
  }
  assert.deepEqual(room.bp.spent, [3, 2])
  play(room)
  assert.deepEqual(room.game.state(0).credits, [0, 3])
  assert.deepEqual(room.game.state(1).credits, [3, 0])
})

test('disconnecting during a break or VS keeps the winner on the final result', () => {
  for (const stage of ['play', 'break', 'vs', 'final', 'admin']) {
    const { lobby, pair, play, win } = fixture()
    const room = pair(3),
      [a, b] = room.players
    play(room)
    if (stage !== 'play') win(room, 0)
    if (!['play', 'break'].includes(stage)) {
      lobby.tick(61, 1)
      if (stage === 'final') {
        play(room)
        win(room, 0, false)
      }
    }
    if (stage === 'admin') {
      lobby.manage({ op: 'close', id: room.id, code: room.code, status: '出场中' })
      assert.equal(a.last('rating'), undefined)
      assert.equal(b.last('idle'), true)
      continue
    }
    lobby.disconnect(a)
    assert.equal(b.last('rating').delta, stage === 'final' ? -18 : 16, stage)
    assert.equal(b.log.filter((p) => p.rating).length, 1)
    if (!['play', 'final'].includes(stage)) {
      assert.equal(b.last('rivalForfeit'), true)
      assert.equal(b.last('series').finished, true)
      assert.equal(b.last('idle'), undefined)
      assert.equal(b.last('left'), undefined)
      assert.equal(b.last('series').breakTime, 0)
    }
  }
})

test('BO5 picks 9 and 10 both exclude own roster and bans but may take any rival, even pick 9', () => {
  const { pair } = fixture()
  const { bp, players } = pair(5)
  players[0].send('ban', 'gojo')
  players[1].send('ban', 'sukuna')
  for (let turn = 0; turn < 10; turn++) {
    const seat = bp.next,
      p = players[seat],
      rival = bp.picks[1 - seat]
    const { available, crossPick } = p.last('bp')
    assert.equal(crossPick, turn >= 8)
    assert.equal(available.length, turn < 8 ? 9 - turn : 5)
    for (const id of [...bp.bans, ...bp.picks[seat], ...(turn < 8 ? rival : [])]) {
      assert.ok(!available.includes(id))
      p.send('pick', id, { turn })
      assert.equal(bp.turn, turn)
    }
    if (turn >= 8) assert.ok(rival.every((id) => available.includes(id)))
    const id = turn === 9 ? rival.at(-1) : available.find((id) => !rival.includes(id))
    p.send('pick', id, { turn })
    assert.equal(bp.turn, turn + 1)
  }
  assert.equal(bp.picks[0][4], bp.picks[1][4])
  assert.equal(bp.stage, 'order')
})

for (const duringVS of [false, true])
  test(
    'admin kick cancels an unrated interruption during ' +
      (duringVS ? 'later VS' : 'intermission') +
      ' and permits requeue',
    () => {
      const { pair, play, win, lobby, store, client } = fixture()
      const room = pair(3),
        [a, b] = room.players
      b.close = () => {
        b.readyState = 3
      }
      play(room)
      win(room, 0)
      a.send('nextGame', null, { round: 1 })
      if (duringVS) b.send('nextGame', null, { round: 1 })
      const victim = lobby.inspect().users.find((p) => p.name === '乙')
      assert.equal(victim.status, duringVS ? '出场中' : '局间休息')
      assert.ok(lobby.manage({ ...victim, op: 'kick' }))
      assert.equal(a.last('idle'), true)
      assert.match(a.last('notice'), /比赛已取消.*不计分/)
      assert.equal(a.last('left'), undefined)
      assert.equal(a.room, null)
      lobby.tick(70, 10)
      for (const p of [a, b]) {
        assert.equal(p.last('rating'), undefined)
        assert.equal(p.profile.rating ?? 1500, 1500)
      }
      assert.equal(store.standings().total, 0)
      a.send('queue', 'rated', { bestOf: 3 })
      assert.equal(a.last('queued'), true)
      const c = client('丙')
      c.send('queue', 'rated', { bestOf: 3 })
      assert.equal(a.room, c.room)
      assert.equal(a.last('paired').bp.stage, 'ban')
    },
  )
