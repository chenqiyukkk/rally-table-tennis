import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { release, releases } from '../src/releases.js'

const root = new URL('../', import.meta.url)
const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex')
const legacyDigest = '26fe69ff169b1413e7a6f784b30f166e944b5c712873af43e6e4555517058b13'

export function nextVersion(version, kind) {
  const [major, minor, patch] = version.split('.').map(Number)
  if (kind === 'major') return [major + 1, 0, 0].join('.')
  if (kind === 'minor') return [major, minor + 1, 0].join('.')
  if (kind === 'patch') return [major, minor, patch + 1].join('.')
  throw Error('请选择更新类型 major、minor 或 patch')
}

// Walk forward from the last package version before public version numbers.
// The four original announcements had date IDs only.
export function checkReleases(records) {
  const chronological = [...records].reverse()
  assert.equal(hash(chronological.slice(0, 4)), legacyDigest, '早期公告内容缺失或被改写')
  assert.ok(chronological.length > 4, '缺少本期公告')
  let version = '1.1.0'
  let lastDay = '', lastNumber = 0
  const fingerprints = []
  for (const [index, item] of chronological.entries()) {
    const { id, title, art, notes } = item
    assert.match(id, /^\d{4}-\d\d-\d\d\.[1-9]\d*$/)
    const [day, number] = id.split('.')
    assert.equal(new Date(day).toISOString().slice(0, 10), day, '无效公告日期')
    assert.ok(day > lastDay || (day === lastDay && Number(number) > lastNumber), '公告编号应按时间递增')
    lastDay = day
    lastNumber = Number(number)
    if (index >= 4) {
      version = nextVersion(version, item.kind)
      assert.equal(item.version, version, id + ' 的 ' + item.kind + ' 版本号应为 ' + version)
    }
    assert.ok(title.trim() && notes.length && notes.every(([label, text]) => label?.trim() && text?.trim()), '公告内容不完整')
    assert.match(art, /^assets\/[a-z0-9-]+\.webp$/)
    assert.ok(existsSync(new URL(art, root)), '缺少公告插图 ' + art)
    const digest = hash([title, notes])
    assert.ok(!fingerprints.includes(digest), '请撰写新公告，不能直接复制上一期')
    fingerprints.push(digest)
  }
  // Each prefix identifies the exact archive through that publication, including
  // version, date and artwork. Servers can check it even if a build was skipped.
  const history = chronological.map((item, i) =>
    [item.id, fingerprints[i], hash([item.version, item.kind, item.art])].join(':'))
  return { version, notesHash: fingerprints.at(-1), history: history.join(',') }
}

export function checkReleaseFiles() {
  const metadata = checkReleases(releases)
  const read = name => JSON.parse(readFileSync(new URL(name, root), 'utf8'))
  const pkg = read('package.json')
  const lock = read('package-lock.json')
  for (const value of [pkg.version, lock.version, lock.packages[''].version]) {
    assert.equal(value, metadata.version, '请同步 package.json 与 package-lock.json 的版本号')
  }
  return metadata
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { version } = checkReleaseFiles()
  console.log('RALLY v' + version, release.id, releases.length + ' 期公告已核对')
}
