import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { H, NET } from '../src/physics.js'
import { makeNet } from '../src/net-cord.js'
import { Game } from '../src/game.js'
import { MatchTape } from '../src/replay.js'

const hit = { surface: 'clipnet', x: 0.32, y: NET + 0.012, z: 0, vz: -10 }
const positions = (mesh) => mesh.geometry.attributes.position
test('a localized pulse pulls the tape and cloth together, keeps both posts fixed and decays exactly', () => {
  const scene = new T.Group()
  const cord = makeNet(scene, new T.Texture(), 0xf3f7ff)
  const ribbon = scene.getObjectByName('NetBinding'),
    panel = scene.getObjectByName('NetMesh')
  const start = scene.children.map((mesh) => positions(mesh).array.slice())
  cord.hit(hit)
  cord.tick(0.022)
  const top = positions(ribbon),
    body = positions(panel)
  const near = [],
    far = []
  for (let i = 0; i < top.count; i++) {
    const x = top.getX(i),
      z = top.getZ(i)
    if (Math.abs(x - 0.32) < 0.024) near.push(z)
    if (Math.abs(x + 0.32) < 0.024) far.push(z)
    if (Math.abs(x) > 0.89) assert.ok(Math.abs(z) < 0.002501)
  }
  assert.ok(near.length && Math.max(...near) < -0.006)
  assert.ok(far.length && Math.min(...far) > -0.003)
  assert.ok(Math.min(...near) > -0.05)
  let topPull = 0
  for (let i = 0; i < body.count; i++) {
    const y = body.getY(i) + panel.position.y
    if (y < H + 0.0001) assert.equal(body.getZ(i), 0)
    if (y > NET - 0.015) topPull = Math.min(topPull, body.getZ(i))
  }
  assert.ok(topPull < -0.006)
  const live = top.array.slice()
  cord.tick(1)
  scene.children.forEach((mesh, i) => assert.deepEqual(positions(mesh).array, start[i]))
  cord.seek(hit, 0.022)
  assert.deepEqual(top.array, live)
  cord.seek({ ...hit, vz: 10 }, 0.022)
  assert.ok(top.array.some((v, i) => i % 3 === 2 && v > 0.006))
  cord.seek(null, 0)
  scene.children.forEach((mesh, i) => assert.deepEqual(positions(mesh).array, start[i]))
})

test('contact timing survives replay export and reverse seeking without storing live objects', async () => {
  const g = new Game()
  const tape = new MatchTape()
  g.phase = 'play'
  g.rally = 2
  g.receiver = 1
  g.remaining = 1
  tape.capture(g, 0)
  const contact = { ...hit, playerName: 'private-test-name' }
  tape.hitNet(contact)
  contact.x = -1
  tape.capture(g, 0.02)
  tape.capture(g, 0.1)
  tape.finish(g)
  const file = tape.file()
  assert.ok(!(await file.text()).includes('private-test-name'))
  const opened = await MatchTape.open(file)
  for (const t of [tape, opened]) {
    assert.equal(t.netAt(0.01), null)
    const s = t.netAt(0.042)
    assert.equal(s.x, hit.x)
    assert.equal(s.vz, hit.vz)
    assert.equal(s.surface, hit.surface)
    assert.ok(Math.abs(s.time - 0.02) < 1e-6)
    assert.equal(t.netAt(0.9), null)
    assert.deepEqual(t.netAt(0.05), s)
  }
})
