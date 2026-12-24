// Add mock profiles only inside this browser bundle to exercise a long roster.
import { chromium } from 'playwright-core'
import { build } from 'esbuild'
import assert from 'node:assert/strict'
import { dismissUpdate } from './dismiss-update.mjs'

const bundle = await build({
  entryPoints: ['src/entry.js'],
  bundle: true,
  write: false,
  loader: { '.glb': 'binary' },
  plugins: [{
    name: 'expanded-roster',
    setup(build) {
      build.onLoad({ filter: /[\\/]characters\.js$/ }, async ({ path }) => {
        const { readFile } = await import('node:fs/promises')
        const source = await readFile(path, 'utf8')
        return { contents: source + `
          for (let i = 1; i <= 40; i++) {
            const id = 'demo' + i
            athletes[id] = { ...athletes.ma, id, name: '球员' + i }
          }
        ` }
      })
    },
  }],
})
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
try {
  const page = await browser.newPage({ reducedMotion: 'reduce' })
  const errors = []
  page.on('pageerror', err => errors.push(err.message))
  page.setDefaultTimeout(6500)
  await page.route('http://localhost/**', route => {
    const file = new URL(route.request().url()).pathname.slice(1)
    if (file === 'rally.js') return route.fulfill({ contentType: 'application/javascript', body: bundle.outputFiles[0].text })
    if (/^assets\/demo\d+\.webp$/.test(file)) return route.fulfill({ path: 'assets/ma.webp' })
    if (/^(index\.html|style\.css|assets\/[a-z-]+\.(webp|mp3))$/.test(file)) return route.fulfill({ path: file })
    return route.fulfill({ status: 404 })
  })
  await page.addInitScript(() => localStorage.setItem('rally.athlete', 'manong'))
  await page.goto('http://localhost/index.html')
  await dismissUpdate(page)
  assert.equal(await page.innerText('#homeCharacterName'), '小蓝')
  assert.equal(await page.evaluate(() => localStorage.getItem('rally.athlete')), 'ma')
  const search = page.locator('#rosterSearch')
  const listing = page.locator('#characterList')
  const scroll = () => listing.evaluate(list => list.scrollTop)
  for (const [width, height] of [[1280, 760], [820, 580], [390, 740], [320, 568], [740, 390]]) {
    await page.setViewportSize({ width, height })
    await page.click('#homeCharacters')
    assert.ok(await listing.evaluate(list => list.scrollHeight > list.clientHeight && list.scrollWidth <= list.clientWidth))
    assert.ok(await page.locator('#characters').evaluate(el => el.scrollWidth <= el.clientWidth))
    const card = page.locator('[data-profile=demo37]')
    const bounds = await card.boundingBox()
    assert.ok(bounds.width >= 125 && bounds.height >= 150, JSON.stringify(bounds))
    await card.scrollIntoViewIfNeeded()
    // A locator click can auto-scroll the card a second time on short
    // landscape screens. Click its visible centre at the measured offset.
    const box = await card.boundingBox()
    const before = await scroll()
    assert.ok(before > 0)
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
    assert.equal(await page.innerText('#characterName'), '球员37')
    await page.keyboard.press('Escape')
    assert.ok(await listing.isVisible())
    assert.ok(Math.abs(await scroll() - before) < 2)
    await page.click('[data-filter=active]')
    assert.ok(await page.isVisible('[data-profile=dazuo]'))
    assert.ok(await page.isHidden('[data-profile=heart]'))
    await page.click('[data-filter=passive]')
    assert.ok(await page.isVisible('[data-profile=dazuo]'))
    assert.ok(await page.isVisible('[data-profile=captain]'))
    await search.fill('泣血')
    await search.press('Enter')
    assert.equal(await page.innerText('#characterName'), '码农')
    assert.equal(await page.innerText('#ratingTotal'), '600')
    assert.deepEqual(await page.locator('#skillList article b').allTextContents(), ['泣血', '会心', '乾坤'])
    assert.equal(await page.locator('#skillList .passive').count(), 2)
    assert.equal(await page.innerText('#skillList .active small'), '每局限 1 次')
    assert.ok(await page.isHidden('#skillList kbd'))
    assert.ok(await page.isDisabled('#useCharacter'))
    assert.ok(await page.locator('#characters').evaluate(el => el.scrollWidth <= el.clientWidth))
    await page.click('#backCharacters')
    await page.click('[data-filter=active]')
    assert.ok(await page.isVisible('[data-profile=manong]'))
    await search.fill('天生的左手将')
    await search.press('Enter')
    assert.equal(await page.innerText('#characterName'), '队长')
    await page.click('#nextPlayer')
    assert.equal(await page.innerText('#characterName'), '大左')
    assert.ok(await page.isEnabled('#useCharacter'))
    assert.ok(await page.isEnabled('#nextPlayer'))
    assert.ok(await page.locator('#characters').evaluate(el => el.scrollWidth <= el.clientWidth))
    await page.click('#backCharacters')
    assert.equal(await search.inputValue(), '天生的左手将')
    await search.fill('不存在的球员')
    await page.click('#clearRoster')
    await search.fill('正手抢攻')
    await search.press('Enter')
    await page.keyboard.press('ArrowRight')
    assert.notEqual(await page.innerText('#characterName'), '小蓝')
    await page.click('#closeCharacters')
    assert.equal(await page.textContent('#homeCharacterName'), '小蓝')
  }
  assert.deepEqual(errors, [])
  console.log('Expanded roster, scroll restoration, search, filters and detail navigation passed.')
} finally {
  await browser.close()
}
