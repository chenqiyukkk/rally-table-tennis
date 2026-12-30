import { test } from 'node:test'
import assert from 'node:assert/strict'
import { newSeason, matchId, currentMatch, advanceSeason, recordGame, encodeSeason } from '../src/career.js'
import { normalizeEquipment } from '../src/equipment.js'
import {
  careerFile,
  readCareerFile,
  previousSeason,
  commitSeason,
  saveId,
  previousId,
} from '../src/career-files.js'

const pick = {
  athleteId: 'dazuo',
  equipment: normalizeEquipment({ blade: 'jpen', forehand: { type: 'short' } }),
  credits: [1, 0],
}
const win = [
    [11, 3],
    [13, 11],
  ],
  loss = [
    [3, 11],
    [8, 11],
  ]
function checkpoint(seed) {
  const s = newSeason(null, seed)
  assert.ok(recordGame(s, matchId(s), [win[0]], pick))
  return s
}
const store = () => {
  const data = new Map()
  return {
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => data.set(k, v),
    removeItem: (k) => data.delete(k),
  }
}

test('a career download restores real BO3 state, history, earned points and draw through multiple seasons', async () => {
  let s = newSeason(null, 108)
  for (let i = 0; i < 6; i++) {
    let n = 0
    while (!s.rank) {
      const reloaded = await readCareerFile(careerFile(s))
      assert.equal(encodeSeason(reloaded), encodeSeason(s))
      assert.equal(matchId(reloaded), matchId(s))
      assert.ok(advanceSeason(s, !currentMatch(s) ? null : n % 3 ? win : loss))
      assert.ok(++n <= 10)
    }
    s = newSeason(s, 109 + i)
  }
  assert.ok(recordGame(s, matchId(s), [win[0]], pick))
  assert.ok(recordGame(s, matchId(s), [win[0], loss[1]], pick))
  const restored = await readCareerFile(careerFile(s))
  assert.deepEqual(restored, s)
  assert.ok(recordGame(restored, matchId(s), [win[0], loss[1], win[1]], pick))
  assert.ok(!restored.checkpoint)
})

test('carry only game state, reject bad scores, unknown formats and oversized or damaged imports', async () => {
  const source = checkpoint(823)
  source.build.privateNotes = 'do not export'
  source.checkpoint.name = 'no profile information'
  const file = careerFile(source)
  const text = await file.text()
  assert.doesNotMatch(text, /privateNotes|profile information/)
  const data = JSON.parse(text)
  const blob = (object) => new Blob([JSON.stringify(object)])
  for (const wrong of [{}, { ...data, version: 2 }, { ...data, format: 'rally' }, { ...data, season: false }])
    await assert.rejects(readCareerFile(blob(wrong)))
  data.season.checkpoint.scores = [[9, 7]]
  await assert.rejects(readCareerFile(blob(data)))
  await assert.rejects(readCareerFile(new Blob(['{'])))
  await assert.rejects(
    readCareerFile({
      size: 1024 * 1024 + 1,
      text() {
        throw Error('must not read')
      },
    }),
    /过大/,
  )
  assert.ok(!Object.hasOwn((await readCareerFile(file)).build, 'privateNotes'))
})

test('a compare-before-write leaves other windows untouched and a replacement keeps one valid previous progress', () => {
  const local = store()
  const a = encodeSeason(checkpoint(12)),
    b = encodeSeason(checkpoint(13)),
    c = encodeSeason(newSeason(null, 14))
  assert.ok(commitSeason(local, null, a).ok)
  assert.equal(previousSeason(local), null)
  assert.ok(commitSeason(local, a, b).ok)
  assert.equal(encodeSeason(previousSeason(local)), a)
  assert.ok(commitSeason(local, b, b).ok)
  assert.equal(encodeSeason(previousSeason(local)), a)
  assert.equal(commitSeason(local, a, c, true).conflict, true)
  assert.equal(local.getItem(saveId), b)
  assert.equal(local.getItem(previousId), a)
  assert.ok(commitSeason(local, b, a, true).ok)
  assert.equal(local.getItem(previousId), b)
  local.setItem(saveId, '{')
  assert.ok(commitSeason(local, '{', c, true).ok)
  assert.equal(local.getItem(previousId), b, 'a corrupt primary never replaces a good backup')
  local.setItem(previousId, '{')
  assert.equal(previousSeason(local), null)
})

test('storage failures never silently replace a valid checkpoint or eat the previous backup', () => {
  const device = store(),
    a = encodeSeason(checkpoint(95)),
    b = encodeSeason(checkpoint(96)),
    c = encodeSeason(checkpoint(97))
  device.setItem(saveId, b)
  device.setItem(previousId, a)
  for (const blocked of [previousId, saveId]) {
    const local = {
      ...device,
      setItem(k, v) {
        if (k === blocked) throw Error('quota')
        device.setItem(k, v)
      },
    }
    assert.equal(commitSeason(local, b, c, true).ok, false)
    assert.equal(device.getItem(saveId), b)
    assert.equal(device.getItem(previousId), a)
  }
  assert.equal(commitSeason(device, b, '{', true).ok, false)
  assert.equal(device.getItem(saveId), b)
  assert.equal(device.getItem(previousId), a)
})
