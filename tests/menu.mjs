import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { pathToFileURL } from 'node:url'
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
try {
  for (const [width, height, touch = false] of [
    [1440, 860],
    [390, 700],
    [568, 320],
    [667, 375],
    [568, 320, true],
    [667, 375, true],
    [844, 390, true],
    [896, 414, true],
  ]) {
    const p = await browser.newPage({
        viewport: { width, height },
        hasTouch: touch,
        isMobile: touch,
        reducedMotion: 'reduce',
      }),
      errors = []
    p.on('pageerror', (e) => errors.push(e.message))
    await p.goto(pathToFileURL(process.cwd() + '/index.html').href + (touch ? '?touch=1' : ''))
    await p.locator('#homeMenu[open]').waitFor()
    const box = await p.locator('#homeMenu').boundingBox()
    assert.deepEqual(box, { x: 0, y: 0, width, height })
    const modes = await p.locator('.modes').boundingBox()
    assert.ok(
      modes.x >= 0 && modes.x + modes.width <= width && modes.y >= 0 && modes.y + modes.height <= height,
    )
    assert.equal(await p.locator('#homeMenu .mode-tile').count(), 9)
    assert.ok(await p.locator('#homeCareer').isVisible())
    assert.ok(await p.locator('#homeHall').isVisible())
    assert.ok(await p.locator('#homeAccount').isVisible())
    if (touch) assert.ok(await p.locator('html.touch-play').count())
    if (process.env.PREVIEW) {
      await p.evaluate(() =>
        Promise.all(
          document
            .getAnimations()
            .filter((a) => a.effect.getTiming().iterations === 1)
            .map((a) => a.finished.catch(() => {})),
        ),
      )
      await p.screenshot({ path: '.deploy/hall-home-' + width + (touch ? '-touch.png' : '.jpg') })
    }
    assert.equal(await p.locator('.mode-tile').last().getAttribute('id'), 'homeEquipment')
    const rail = await p.locator('.home-rail').boundingBox()
    const title = await p.locator('.mode-list').boundingBox()
    const roster = await p.locator('#homeCharacters').boundingBox()
    const equipment = await p.locator('#homeEquipment').boundingBox()
    const foot = await p.locator('.home-foot').boundingBox()
    const size = width + 'x' + height + (touch ? ' touch' : '')
    assert.ok(title.y > rail.y + rail.height, size + ' overlaps the top bar')
    assert.ok(roster.y === equipment.y && roster.x + roster.width <= equipment.x)
    assert.ok(equipment.y + equipment.height < foot.y, size + ' overlaps the footer')
    assert.ok(modes.y + modes.height < foot.y, size + ' menu extends into footer')
    if (touch) {
      await p.tap('#homeCareer')
      await p.locator('#careerMenu[open]').waitFor()
      await p.tap('#careerBack')
      assert.deepEqual(errors, [])
      await p.close()
      continue
    }
    assert.ok(
      await p.locator('#homeTutorial').evaluate((e) => {
        const [r, g, b] = getComputedStyle(e)
          .backgroundColor.match(/[0-9]+/g)
          .map(Number)
        return r > 190 && g > 220 && b < 195
      }),
    )
    await p.keyboard.press('ArrowUp')
    assert.equal(await p.evaluate(() => document.activeElement.id), 'homeEquipment')
    await p.keyboard.press('ArrowLeft')
    assert.equal(await p.evaluate(() => document.activeElement.id), 'homeCharacters')
    await p.keyboard.press('ArrowRight')
    await p.keyboard.press('Enter')
    await p.locator('#equipmentMenu[open]').waitFor()
    await p.keyboard.press('Escape')
    await p.locator('#equipmentMenu').waitFor({ state: 'hidden' })
    assert.equal(await p.evaluate(() => document.activeElement.id), 'homeEquipment')
    await p.keyboard.press('ArrowDown')
    if (width > 700) {
      await p.keyboard.press('ArrowDown')
      assert.ok(await p.locator('#homeSolo').evaluate((b) => b.classList.contains('featured')))
      await p.keyboard.press('ArrowUp')
      await p.keyboard.press('Enter')
      await p.locator('#lessonPanel').waitFor()
      assert.equal(await p.locator('#lessonTitle').innerText(), '准备与站位')
      await p.keyboard.press('a')
      await p.keyboard.press('d')
      await p.waitForFunction(() => document.querySelector('#lessonStatus').textContent.includes('2 / 2'))
      await p.locator('#lessonNext').click()
      assert.equal(await p.locator('#lessonTitle').innerText(), '正手攻球')
      await p.keyboard.press('t')
      await p.locator('#curriculum[open]').waitFor()
      assert.equal(await p.locator('#courseList button').count(), 10)
      await p.locator('#courseList button').nth(8).click()
      assert.equal(await p.locator('#lessonTitle').innerText(), '侧身发球')
      await p.keyboard.press('v')
      await p.keyboard.down('Space')
      await p.waitForTimeout(210)
      await p.keyboard.up('Space')
      await p.mouse.down()
      await p.waitForFunction(
        () => document.getElementById('lessonStatus').textContent.includes('有效发球 1'),
        null,
        { timeout: 12000 },
      )
      await p.mouse.up()
      await p.keyboard.press('ArrowRight')
      assert.equal(await p.locator('#lessonTitle').innerText(), '勾手发球')
      await p.keyboard.down('Alt')
      await p.locator('#homeButton').click()
      await p.keyboard.up('Alt')
      assert.match(await p.locator('#homeProgress').innerText(), /1 \/ 10/)
      await p.locator('#homeSolo').click()
      assert.ok(await p.locator('#rankBoard').isVisible())
      await p.locator('#soloPractice').click()
      await p.locator('#homeButton').click()
      assert.ok(await p.locator('#homeMenu').isVisible())
    }
    assert.deepEqual(errors, [])
    await p.close()
  }
  console.log(
    'Nine menu entries, desktop, portrait, small touch landscape, equipment, tutorial and solo transition passed.',
  )
} finally {
  await browser.close()
}
