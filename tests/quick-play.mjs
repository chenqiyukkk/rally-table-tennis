import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
const url = new URL('../index.html', import.meta.url).href
const errors = []
try {
  const page = await browser.newPage({ reducedMotion: 'reduce', viewport: { width: 1366, height: 768 } })
  page.on('pageerror', (e) => errors.push(e.message))
  page.setDefaultTimeout(10000)
  await page.goto(url)
  const atHome = () => page.waitForSelector('#homeMenu[open]')
  await atHome()
  assert.ok(await page.isVisible('#homeQuick'), 'a new player can play a default match in one action')
  assert.match(await page.innerText('#homeQuick'), /中级.*单局/)
  await page.click('#homeQuick')
  await page.waitForSelector('#servePanel')
  assert.ok(await page.isHidden('#seriesLine'))
  await page.click('#homeButton')
  await atHome()
  await page.keyboard.press('2')
  await page.waitForSelector('#soloMenu[open]')
  await page.click('#soloLevels [data-level="2"]')
  await page.click('#formats [data-bo="5"]')
  await page.click('#soloPractice')
  await page.waitForSelector('#seriesLine')
  await page.click('#homeButton')
  await page.reload()
  await atHome()
  assert.match(await page.innerText('#homeQuick'), /高级.*BO5/)
  await page.keyboard.press('p')
  await page.waitForSelector('#seriesLine')
  assert.match(await page.innerText('#seriesLine'), /BO5/)
  await page.click('#pause')
  assert.equal(await page.innerText('#difficulty .selected'), '高级')
  await page.click('#backHomeFromPause')
  await atHome()
  await page.click('#homeSolo')
  assert.equal(await page.getAttribute('#formats [data-bo="5"]', 'aria-pressed'), 'true')
  await page.click('#formats [data-bo="7"]')
  await page.keyboard.press('Escape')
  await atHome()
  assert.match(
    await page.innerText('#homeQuick'),
    /高级.*BO5/,
    'discarded choices cannot replace the saved match',
  )
  await page.evaluate(() => localStorage.setItem('rally.practice.v1', '{"level":66,"bestOf":42}'))
  await page.reload()
  await atHome()
  assert.match(await page.innerText('#homeQuick'), /中级.*单局/)

  for (const [width, height] of [
    [1440, 900],
    [1024, 768],
    [840, 900],
    [768, 1024],
    [430, 932],
    [390, 844],
    [360, 640],
    [320, 568],
    [932, 430],
    [740, 360],
    [667, 375],
    [568, 320],
    [512, 320],
  ]) {
    await page.setViewportSize({ width, height })
    const touch = width < 1024
    await page.goto(url + (touch ? '?touch=1' : '?touch=0'))
    await atHome()
    const blocked = await page.evaluate(async () => {
      await document.fonts.ready
      await Promise.all(
        document
          .getAnimations()
          .filter((a) => a.effect.getTiming().iterations === 1)
          .map((a) => a.finished.catch(() => {})),
      )
      const nodes = [...document.querySelectorAll('#homeMenu button, #homeMenu a')].filter(
        (el) => el.clientWidth,
      )
      const errors = []
      for (const el of nodes) {
        const r = el.getBoundingClientRect()
        if (
          r.left < -0.5 ||
          r.right > innerWidth + 0.5 ||
          r.top < -0.5 ||
          r.bottom > innerHeight + 0.5 ||
          !el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
        )
          errors.push(el.id || el.href)
        if (el.classList.contains('mode-tile')) {
          for (const part of el.querySelectorAll('b, small')) {
            if (part.clientWidth && part.scrollWidth > part.clientWidth + 2)
              errors.push(el.id + ' clipped ' + part.textContent)
          }
        }
        if (
          el.closest('.home-rail') &&
          el.id !== 'homeRenderStyle' &&
          el.querySelector('svg')?.clientWidth < 16
        )
          errors.push(el.id + ' icon too small')
      }
      const poster = document.getElementById('nightPoster')
      if (!poster?.naturalWidth || !poster.offsetWidth) errors.push('key art')
      return errors
    })
    assert.deepEqual(blocked, [], width + 'x' + height + ' ' + blocked.join(', '))
  }
  assert.deepEqual(errors, [])
  console.log('Quick play, saved match, keyboard shortcuts and menu hit targets passed.')
} finally {
  await browser.close()
}
