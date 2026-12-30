import assert from 'node:assert/strict'
import { mkdir, readFile } from 'node:fs/promises'
import { chromium } from 'playwright-core'
import { matchId, newSeason, recordGame, encodeSeason, decodeSeason } from '../src/career.js'
import { careerFile, readCareerFile, saveId, previousId } from '../src/career-files.js'
import { normalizeEquipment } from '../src/equipment.js'

const dir = process.env.RALLY_SCREENSHOTS
if (dir) await mkdir(dir, { recursive: true })
const url = new URL('../index.html', import.meta.url).href
const s = newSeason(null, 719)
const who = { athleteId: 'dazuo', equipment: normalizeEquipment({ blade: 'jpen' }), credits: [1, 0] }
assert.ok(recordGame(s, matchId(s), [[11, 3]], who))
const payload = Buffer.from(await careerFile(s).arrayBuffer())
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
const errors = []
try {
  const p = await browser.newPage({ viewport: { width: 1280, height: 720 }, reducedMotion: 'reduce' })
  p.on('pageerror', (e) => errors.push(e.message))
  p.setDefaultTimeout(6000)
  const get = (id = saveId) => p.evaluate((id) => localStorage.getItem(id), id)
  const set = (raw) => p.evaluate(([key, raw]) => localStorage.setItem(key, raw), [saveId, raw])
  const click = (id) => p.click('#' + id)
  const choose = async (data) => {
    await p.setInputFiles('#careerFile', {
      name: '进度.rallycareer',
      mimeType: 'application/json',
      buffer: data,
    })
    await p.waitForSelector(data === payload ? '#applyCareer' : '#careerFileStatus[data-error=true]')
  }
  await p.goto(url)
  await click('homeCareer')
  assert.ok(await p.isVisible('#careerFiles'), 'a current or damaged save needs a visible recovery path')
  const original = await get()
  await click('careerFiles')
  assert.ok(await p.isDisabled('#restoreCareer'))
  const [download] = await Promise.all([p.waitForEvent('download'), click('exportCareer')])
  assert.match(download.suggestedFilename(), /\.rallycareer$/)
  const copy = await readCareerFile(new Blob([await readFile(await download.path())]))
  assert.equal(encodeSeason(copy), original)
  await choose(payload)
  assert.match(await p.innerText('#careerIncoming'), /1\s*∶\s*0/)
  for (const [width, height] of [
    [1280, 720],
    [390, 844],
    [320, 568],
    [568, 320],
    [844, 390],
  ]) {
    await p.setViewportSize({ width, height })
    const bad = await p.evaluate(() =>
      ['careerMenu', 'careerVault'].flatMap((id) => {
        const d = document.getElementById(id)
        const r = d.getBoundingClientRect()
        return d.scrollWidth > d.clientWidth + 1 ||
          r.top < -0.25 ||
          r.bottom > innerHeight + 0.25 ||
          (id === 'careerVault' && d.scrollHeight > d.clientHeight + 1)
          ? [[id, widthOf(d), r.y, r.bottom, d.clientHeight, d.scrollHeight]]
          : []
        function widthOf(d) {
          return [d.clientWidth, d.scrollWidth]
        }
      }),
    )
    assert.deepEqual(bad, [], width + ' × ' + height)
    if (dir) await p.screenshot({ path: dir + '/' + width + '-preview.png', animations: 'disabled' })
  }
  assert.equal(await get(), original)
  await click('discardCareer')
  assert.equal(await get(), original)
  await choose(Buffer.from('{'))
  assert.ok(await p.isHidden('#applyCareer'))
  assert.equal(await get(), original)
  await choose(payload)
  await click('applyCareer')
  assert.equal(await get(), encodeSeason(s))
  assert.equal(await get(previousId), original)
  assert.match(await p.innerText('#careerPlay'), /继续比赛/)
  await click('careerFiles')
  await click('restoreCareer')
  await click('applyCareer')
  assert.equal(await get(), original)
  assert.equal(await get(previousId), encodeSeason(s))
  await click('careerBack')
  await set('{')
  await click('homeCareer')
  assert.ok(await p.isDisabled('#careerPlay'))
  await click('careerFiles')
  assert.ok(await p.isDisabled('#exportCareer'))
  await click('restoreCareer')
  await click('applyCareer')
  assert.equal(await get(), encodeSeason(s))
  assert.ok(await p.isEnabled('#careerPlay'))
  // A change that arrives after preview, before the storage event.
  await click('careerFiles')
  await choose(payload)
  await set(original)
  await click('applyCareer')
  assert.equal(await get(), original)
  assert.match(await p.innerText('#careerSave'), /其他窗口/)
  assert.ok(await p.isHidden('#careerVault'))
  await click('careerPlay')
  assert.ok(!decodeSeason(await get()).checkpoint)
  await click('careerFiles')
  await choose(payload)
  await p.evaluate((key) => {
    const set = Storage.prototype.setItem
    Storage.prototype.setItem = function (k, v) {
      if (k === key) throw Error('quota')
      return set.call(this, k, v)
    }
  }, previousId)
  await click('applyCareer')
  assert.ok(await p.isVisible('#careerVault'))
  assert.match(await p.innerText('#careerFileStatus'), /未替换/)
  assert.equal(await get(), original)
  await p.keyboard.press('Escape')
  assert.ok(await p.isHidden('#careerVault'))
  await p.addInitScript(() =>
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw Error('disabled')
      },
    }),
  )
  await p.reload()
  await click('homeCareer')
  await click('careerFiles')
  await choose(payload)
  assert.match(await p.innerText('#careerFileStatus'), /仅本次有效/)
  await click('applyCareer')
  assert.match(await p.innerText('#careerSave'), /仅本次有效/)
  assert.match(await p.innerText('#careerPlay'), /继续比赛/)
  await click('careerFiles')
  await click('restoreCareer')
  await click('applyCareer')
  assert.doesNotMatch(await p.innerText('#careerPlay'), /继续比赛/)
  assert.deepEqual(errors, [])
  console.log(
    'Career files: real download, BO3 preview, 5 layouts, cancel, damage recovery, conflict, quota and memory fallback passed.',
  )
} finally {
  await browser.close()
}
