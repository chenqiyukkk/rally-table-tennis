import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { createPresence } from '../server/monitor.js'
import { createLobby } from '../server/lobby.js'
import { createAdmin } from '../server/admin.js'
import { boardStore } from '../server/scores.js'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

test('presence counts one browser once, expires precisely and keeps live sockets', () => {
  const p = createPresence(),
    id = randomUUID(),
    t = 100000
  const online = (at, users = []) => p.count(users, new Map(), at)
  assert.ok(p.touch({ id, mode: 'menu' }, t))
  assert.ok(p.touch({ id, mode: 'solo' }, t + 500))
  assert.equal(p.touch({ id, mode: 'constructor' }, t + 501), false)
  assert.equal(p.touch({ id: '------------------------------------', mode: 'menu' }, t), false)
  assert.equal(online(t + 900).online, 1)
  assert.equal(online(t + 1000).breakdown.solo, 1)
  assert.equal(online(t + 1000, [{ browserId: id }]).breakdown.pvp, 1)
  assert.equal(online(t + 1000, [{ browserId: id, status: '在线' }]).breakdown.solo, 1)
  assert.equal(online(t + 1000, [{ browserId: id, status: '观战中' }]).breakdown.pvp, 1)
  assert.equal(online(t + 60499).online, 1)
  assert.equal(online(t + 60500).online, 0)
  assert.equal(online(t + 61000, [{ id: 'legacy' }]).online, 1)
})
test('pausing releases the queue and stale admin actions cannot affect a new login', () => {
  const lobby = createLobby(
    { get: (name) => ({ name, likes: 0 }) },
    (ws, msg) => (ws.message = msg),
    () => {},
  )
  const login = () => {
    const ws = { readyState: 1 }
    lobby.input(ws, { op: 'login', v: 'test' })
    return ws
  }
  const ws = login()
  lobby.input(ws, { op: 'queue' })
  assert.equal(lobby.inspect().queued, 1)
  assert.ok(lobby.manage({ op: 'pause', value: true }))
  assert.equal(lobby.inspect().queued, 0)
  assert.ok(ws.message.idle)
  lobby.input(ws, { op: 'create' })
  assert.equal(lobby.inspect().rooms.length, 0)
  assert.ok(lobby.manage({ op: 'pause', value: false }))
  const old = lobby.inspect().users[0]
  lobby.disconnect(ws)
  login()
  assert.equal(lobby.manage({ ...old, op: 'kick' }), undefined)
  assert.equal(lobby.inspect().users.length, 1)
})
test('missing secret and non-local cleartext origins disable the panel', () => {
  for (const config of [
    { origin: 'https://example.com' },
    { origin: 'http://example.com', key: 'k'.repeat(40) },
  ]) {
    let status = 0
    createAdmin(config).handle(
      {},
      {
        writeHead(n) {
          status = n
          return this
        },
        end() {},
      },
    )
    assert.equal(status, 404)
  }
})
test('only the reviewed leaderboard result can be removed, independently for each difficulty', () => {
  const dir = mkdtempSync(join(tmpdir(), 'admin-board-'))
  try {
    const path = join(dir, 'rankings.json'),
      board = boardStore(path)
    board.record(3, '甲', 11, 7)
    board.record(2, '甲', 11, 7)
    const old = board.list(3)[0]
    board.record(3, '甲', 11, 4)
    assert.equal(board.remove({ level: 3, ...old }), undefined)
    assert.match(board.remove({ level: 3, ...board.list(3)[0] }), /地狱榜/)
    const reloaded = boardStore(path)
    assert.equal(reloaded.list(3).length, 0)
    assert.equal(reloaded.list(2).length, 1)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
