// Exercise full match boundaries in the real UI. Test hooks are only in this
// in-memory build, never in the offline game.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { build } from 'esbuild'
import { chromium } from 'playwright-core'
import { dismissUpdate } from './dismiss-update.mjs'
import { decodeSeason } from '../src/career.js'
import { attributes, total } from '../src/career-growth.js'

const { outputFiles } = await build({
  stdin: {
    contents:
      (await readFile('src/main.js', 'utf8')) + '\nwindow.testGame=()=>game; window.testDraw=()=>draw(3)',
    resolveDir: process.cwd() + '/src',
  },
  bundle: true,
  minify: true,
  write: false,
  loader: { '.glb': 'binary' },
})
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
try {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    reducedMotion: 'reduce',
  })
  context.setDefaultTimeout(12000)
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (e) => {
    errors.push(e.message)
    console.error(e.message)
  })
  await context.route('http://localhost/**', (r) => {
    const path = new URL(r.request().url()).pathname.slice(1)
    if (path === 'rally.js') return r.fulfill({ contentType: 'text/javascript', body: outputFiles[0].text })
    if (/^(index\.html|style\.css|assets\/[\w-]+\.(webp|mp3))$/.test(path)) return r.fulfill({ path })
    return r.fulfill({ status: 404 })
  })
  await context.addInitScript(() => {
    window.requestAnimationFrame = () => 0
  })
  await page.goto('http://localhost/index.html')
  await dismissUpdate(page)
  const raw = () => page.evaluate(() => localStorage.getItem('rally.career.v1'))
  const get = async () => decodeSeason(await raw())
  const click = (id) => page.click('#' + id)
  const draw = () => page.evaluate(() => window.testDraw())
  const score = async (won, target = page) => {
    await target.evaluate((won) => {
      const g = window.testGame()
      g.score = won ? [10, 7] : [7, 10]
      g.rally = 5
      g.point(won ? 1 : -1, '二跳未接')
      window.testDraw()
    }, won)
    assert(await target.isVisible('#matchResult'))
  }
  await click('homeCareer')
  assert.match(await page.innerText('#careerHeadline'), /训练馆/)
  assert.match(await page.innerText('#careerRound'), /队内训练赛/)
  assert.equal(await page.locator('.cr-path > div').count(), 3)
  assert.equal(await page.locator('[data-career-level]').count(), 0)
  assert.match(await page.innerText('#careerRound'), /高级/)
  await page.click('[data-career-tab="calendar"]')
  assert.equal(await page.locator('.cr-event').count(), 2)
  await click('careerPlay')
  assert.equal(await page.innerText('#buildTitle'), '开局配点')
  await click('buildClear')
  assert.match(await page.innerText('#buildLeft'), /60/)
  assert(await page.isDisabled('#buildSave'))
  await click('buildAuto')
  await page.click('#buildPresets button:nth-child(2)')
  await page.click('[aria-label="减少正手"]')
  assert(await page.isDisabled('#buildSave'))
  await page.click('[aria-label="增加速度"]')
  const opening = [80, 65, 78, 70, 64, 63]
  const cpu = await page.locator('.cb-cpu').allTextContents()
  await click('buildSave')
  await draw()
  const profiles = () =>
    page.evaluate(
      (keys) => window.testGame().conditions.map((c) => keys.map((k) => c.ratings[k])),
      attributes.map(([k]) => k),
    )
  assert.deepEqual(await profiles(), [opening, cpu.map(Number)])
  assert.deepEqual(
    await page.evaluate(() => {
      const g = window.testGame()
      return [g.level, g.baseRate, g.pace, !!g.skill, !!g.hell]
    }),
    [2, 0.82, 1, false, false],
  )
  assert.match(await page.innerText('#seriesMode'), /高级.*BO3/)
  await page.keyboard.press('Escape')
  await page.waitForSelector('#menu[open]')
  assert.equal(await page.isVisible('#difficulty'), false)
  assert.equal(await page.isVisible('#motionSetting'), false)
  await page.uncheck('#easyServe')
  await page.uncheck('#assist')
  await click('restart')
  await click('careerBack')
  await click('homeSolo')
  await click('soloPractice')
  assert.deepEqual(
    await page.evaluate(() => [
      document.getElementById('easyServe').checked,
      document.getElementById('assist').checked,
      window.testGame().easyServe,
      window.testGame().assist,
    ]),
    [false, false, false, false],
  )
  await score(true)
  await click('resultHome')
  await click('homeCareer')
  await click('careerPlay')
  const second = await context.newPage()
  second.on('pageerror', (e) => errors.push(e.message))
  // Simulate a delayed storage event. The launch handler must check the save itself.
  await second.addInitScript(() => {
    function delay(event) {
      if (event.key !== 'rally.career.v1') return
      event.stopImmediatePropagation()
      window.removeEventListener('storage', delay, true)
    }
    window.addEventListener('storage', delay, true)
  })
  await second.goto(page.url())
  await dismissUpdate(second)
  await second.click('#homeCareer')
  await page.evaluate(() => {
    window.testGame().credits = [1, 0]
  })
  await score(true)
  assert.equal((await get()).week, 0)
  assert.deepEqual((await get()).build.ratings, opening)
  assert.match(await page.innerText('#rematch'), /下一局/)
  const firstSave = await raw()
  assert.match(await second.innerText('#careerPlay'), /开始训练赛/)
  await second.click('#careerPlay')
  assert(await second.isVisible('#careerMenu'))
  assert.match(await second.innerText('#careerSave'), /其他窗口/)
  assert.match(await second.innerText('#careerPlay'), /重新载入/)
  assert.equal(await raw(), firstSave)
  await second.click('#careerPlay')
  assert.match(await second.innerText('#careerPlay'), /继续比赛/)
  await second.click('#careerPlay')
  assert.deepEqual(await second.evaluate(() => window.testGame().series.wins), [1, 0])
  await click('rematch')
  await score(false)
  const decidingSave = await raw()
  await score(false, second)
  assert.match(await second.innerText('#reason'), /其他窗口/)
  assert.match(await second.innerText('#rematch'), /重新载入/)
  await second.click('#rematch')
  assert(await second.isVisible('#careerMenu'))
  assert.match(await second.innerText('#careerPlay'), /继续比赛.*1.*1/)
  assert.equal(await raw(), decidingSave)
  await second.close()
  assert.deepEqual((await get()).checkpoint.scores, [
    [11, 7],
    [7, 11],
  ])
  await page.reload()
  await dismissUpdate(page)
  await click('homeCareer')
  assert.match(await page.innerText('#careerPlay'), /继续比赛/)
  await click('careerStats')
  assert.match(await page.innerText('#buildHint'), /已锁定/)
  assert(!(await page.isVisible('#buildClear')))
  await click('buildSave')
  await click('careerPlay')
  await draw()
  assert.deepEqual(await profiles(), [opening, cpu.map(Number)])
  assert.equal(await page.innerText('#formatLabel'), '第 3 局')
  assert.deepEqual(await page.evaluate(() => window.testGame().series.wins), [1, 1])
  assert.deepEqual(await page.evaluate(() => window.testGame().credits), [1, 0])
  await score(true)
  assert.match(await page.innerText('#reason'), /属性 \+3.*423/)
  assert.equal(await page.innerText('#rematch'), '返回赛季')
  await click('rematch')
  assert.equal((await get()).week, 0)
  assert.match(await page.innerText('#careerRound'), /出征选拔赛/)
  assert.match(await page.innerText('#careerHeadline'), /出征名额/)
  assert.equal(total((await get()).build.ratings), 423)
  await click('careerStats')
  assert.equal(await page.innerText('#buildTitle'), '赛后成长')
  await click('buildClear')
  assert.match(await page.innerText('#buildLeft'), /3/)
  for (let i = 0; i < 3; i++) await page.click('[aria-label="增加速度"]')
  await click('buildSave')
  assert.deepEqual((await get()).build.ratings, [80, 65, 78, 73, 64, 63])
  const finish = async (won) => {
    await click('careerPlay')
    await score(won)
    await click('rematch')
    await score(won)
    await click('rematch')
  }
  await finish(true)
  assert.equal((await get()).week, 1)
  assert.equal((await get()).seeded, true)
  assert.equal(await page.locator('#careerDetail tbody tr').count(), 6)
  await page.click('[data-career-tab="calendar"]')
  assert.equal(await page.locator('.cr-event').count(), 10)
  for (let i = 1; i <= 5; i++) await finish(true)
  assert.equal((await get()).week, 6)
  assert.match(await page.innerText('#careerPlay'), /附加赛/)
  await click('careerPractice')
  assert.match(await page.innerText('#careerRound'), /队内训练赛/)
  await click('careerPractice')
  assert.match(await page.innerText('#careerPlay'), /附加赛/)
  await click('careerPractice')
  await finish(false)
  assert.equal(total((await get()).build.ratings), 443)
  assert.match(await page.innerText('#careerChapter'), /大赛淘汰赛/)
  assert.match(await page.innerText('#careerHeadline'), /半决赛/)
  await finish(true)
  assert.match(await page.innerText('#careerHeadline'), /冠军决赛/)
  await finish(true)
  assert.equal((await get()).rank, 1)
  assert.equal(await page.locator('#careerDetail tbody tr').count(), 12)
  assert.match(await page.innerText('#careerOutlook'), /省级公开赛/)
  await click('careerPlay')
  await page.click('[data-career-tab="records"]')
  assert.match(await page.innerText('#careerDetail'), /冠军/)
  assert.equal((await get()).tier, 2)
  assert.equal(total((await get()).build.ratings), 449)
  await finish(false)
  assert.equal(total((await get()).build.ratings), 451)
  const before = await raw()
  await click('careerBack')
  await click('homeSolo')
  await click('soloPractice')
  await draw()
  assert.equal(await page.innerText('#opponent'), '电脑')
  assert.equal(await page.isVisible('#seriesLine'), false)
  await score(true)
  await click('resultHome')
  assert.equal(await raw(), before)
  await click('homeCareer')
  page.once('dialog', (d) => d.dismiss())
  await click('careerReset')
  assert.equal(await raw(), before)
  page.once('dialog', (d) => d.accept())
  await click('careerReset')
  assert.equal((await get()).season, 1)
  assert.equal(total((await get()).build.ratings), 420)
  // Loading a damaged save must not silently overwrite it.
  await click('careerBack')
  await page.evaluate(() => localStorage.setItem('rally.career.v1', '{'))
  await click('homeCareer')
  assert.equal(await page.isDisabled('#careerPlay'), true)
  assert.equal(await raw(), '{')
  await context.close()
  // Smoke-test the actual offline bundle with touch and no persistent storage.
  const phone = await browser.newPage({
    hasTouch: true,
    isMobile: true,
    reducedMotion: 'reduce',
    viewport: { width: 390, height: 844 },
  })
  phone.on('pageerror', (e) => errors.push(e.message))
  await phone.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new Error('No storage')
      },
    })
  })
  await phone.goto(new URL('../index.html?touch=1', import.meta.url).href)
  await phone.tap('#homeCareer')
  assert.match(await phone.innerText('#careerSave'), /仅本次有效/)
  for (const [width, height] of [
    [390, 844],
    [844, 390],
  ]) {
    await phone.setViewportSize({ width, height })
    await phone.tap('#careerStats')
    assert.ok(await phone.locator('#careerBuild').evaluate((d) => d.clientWidth >= d.scrollWidth))
    await phone.tap('#buildClose')
    for (const tab of ['calendar', 'records', 'rules', 'ranking']) {
      await phone.tap('[data-career-tab="' + tab + '"]')
      assert.ok(await phone.locator('#careerMenu').evaluate((d) => d.clientWidth >= d.scrollWidth))
    }
  }
  await phone.tap('#careerPlay')
  await phone.tap('#buildSave')
  await phone.waitForSelector('#seriesLine:not([hidden])')
  assert.match(await phone.innerText('#seriesMode'), /高级.*BO3/)
  await phone.tap('#pause')
  await phone.tap('#restart')
  assert.match(await phone.innerText('#careerSeason'), /季前赛/)
  assert.deepEqual(errors, [])
  console.log(
    'Career: custom ratings, growth, BO3 saves, two-tab conflicts, promotion, solo assists and reset passed.',
  )
} finally {
  await browser.close()
}
