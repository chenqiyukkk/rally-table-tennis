import test from 'node:test'
import assert from 'node:assert/strict'
import { PracticeTable, practiceSettings, sparringSettings } from '../src/partner-practice.js'

test('sparring keeps just two legal seats and never turns a saved partner into a second human', () => {
  assert.deepEqual(sparringSettings({ first: 2, level: 3, lineup: ['ma', 'bogus'] }), {
    lineup: ['ma', 'fan'],
    level: 1,
    first: 1,
    singles: true,
  })
  const options = { singles: true, shared: true, level: 2, first: 0, lineup: ['fan', 'fan', 'ma', 'ma'] }
  const table = new PracticeTable(options)
  assert.equal(table.match.games.length, 2)
  assert.equal(table.match.first, 0)
  assert.equal(table.friend, undefined)
  assert.deepEqual(
    table.bots.map((b) => b.seat),
    [1],
  )
  assert.deepEqual(table.settings.lineup, ['fan', 'fan'])
  assert.equal(practiceSettings(options).lineup.length, 4)
  assert.equal(new PracticeTable({ ...options, singles: 'true' }).match.games.length, 4)
})

test('a chosen rival serves with ordinary inputs and the table pauses and resumes locally', () => {
  const table = new PracticeTable({ singles: true, lineup: ['ma', 'sukuna'], first: 1 })
  const start = table.read()
  assert.equal(start.server, -1)
  assert.equal(start.rivalId, 'sukuna')
  assert.ok(!start.doubles)
  table.input('pause', true)
  for (let i = 0; i < 40; i++) table.advance(0.1)
  assert.equal(table.read().time, start.time)
  table.input('pause', false)
  for (let i = 0; i < 100 && table.match.current.phase !== 'play'; i++) table.advance(0.05)
  const after = table.read()
  assert.equal(after.phase, 'play')
  assert.equal(after.rally, 1)
})
