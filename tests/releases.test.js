import assert from 'node:assert/strict'
import test from 'node:test'
import { release, releases } from '../src/releases.js'
import { checkReleases, checkReleaseFiles, nextVersion } from '../tools/check-releases.mjs'

test('major, minor and fix releases increment one component and reset the rest', () => {
  assert.equal(nextVersion('1.9.8', 'major'), '2.0.0')
  assert.equal(nextVersion('1.9.8', 'minor'), '1.10.0')
  assert.equal(nextVersion('1.9.8', 'patch'), '1.9.9')
  assert.throws(() => nextVersion('1.9.8', 'unknown'), /更新类型/)
})

test('the current package and the append-only archive agree', () => {
  const current = checkReleaseFiles()
  assert.equal(release, releases[0])
  assert.equal(current.history.split(',').length, releases.length)
  const [day, seq] = release.id.split('.')
  for (const kind of ['major', 'minor', 'patch']) {
    const entry = { ...release, id: day + '.' + (Number(seq) + 1), title: '下一期测试',
      version: nextVersion(release.version, kind), kind }
    const next = checkReleases([entry, ...releases])
    assert.ok(next.history.startsWith(current.history + ','))
    assert.throws(() => checkReleases([{ ...entry, version: release.version }, ...releases]), /版本号/)
    assert.throws(() => checkReleases([{ ...entry, id: release.id }, ...releases]), /编号/)
    assert.throws(() => checkReleases([{ ...entry, title: release.title }, ...releases]), /新公告/)
  }
})

test('missing, overwritten and malformed announcements fail before packaging', () => {
  assert.throws(() => checkReleases(releases.slice(0, -1)), /早期公告/)
  const changed = structuredClone(releases)
  changed.at(-1).notes[0][1] = '旧版原文被覆盖'
  assert.throws(() => checkReleases(changed), /早期公告/)
  assert.throws(() => checkReleases([{...release,notes:[]}, ...releases.slice(1)]), /不完整/)
})
