import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { release, muteStamp } from '../src/updates.js'

const live = process.env.RALLY_TEST_URL
const url = live || 'http://localhost/index.html'
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
try {
  const page = await browser.newPage({ timezoneId: 'Asia/Shanghai', reducedMotion: 'reduce' })
  page.setDefaultTimeout(12000)
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('response', r => { if (r.status() >= 400) errors.push(r.status() + ' ' + r.url()) })
  if (!live) await page.route('http://localhost/**', route => {
    const path = new URL(route.request().url()).pathname.slice(1)
    if (/^(index\.html|style\.css|rally\.js|assets\/[\w-]+\.(webp|mp3))$/.test(path)) return route.fulfill({path})
    return route.fulfill({status:404})
  })
  const notice = page.locator('#updateDialog')
  const mute = page.locator('#muteUpdates')
  const enter = async expected => {
    await page.goto(url)
    await page.locator('#homeMenu[open]').waitFor()
    assert.equal(await notice.isVisible(), expected)
  }
  if (!live) await page.clock.setFixedTime(new Date('2026-12-23T23:59:30+08:00'))
  await enter(true)
  assert.equal(await notice.getAttribute('data-release'), release.id)
  assert.equal(await page.innerText('#updateTitle'), release.title)
  assert.deepEqual(await page.locator('#updateList p').allTextContents(), release.notes.map(n => n[1]))
  assert.equal(await mute.isChecked(), false)
  await page.locator('#updateArt').evaluate(img => img.decode())
  for (const [width, height] of [[1280, 760], [390, 740], [320, 568], [740, 390], [568, 320]]) {
    await page.setViewportSize({width, height})
    const reachable = await notice.evaluate(dialog => {
      const visible = node => {
        const r = node.getBoundingClientRect()
        return r.width > 0 && r.height > 0 && r.left >= 0 && r.right <= innerWidth &&
          r.top >= 0 && r.bottom <= innerHeight && node.scrollWidth <= node.clientWidth + 1
      }
      return [dialog, ...dialog.querySelectorAll('button, label, #updateList')].every(visible)
    })
    assert.ok(reachable, width + '×' + height)
    if (process.env.CAPTURE) await page.screenshot({path:'.deploy/updates-' + width + '.png'})
  }
  await page.locator('#updateList p').last().scrollIntoViewIfNeeded()
  await page.keyboard.press('Escape')
  assert.ok(await notice.isHidden())
  await page.setViewportSize({width:1280, height:760})
  await enter(true)
  await mute.check()
  await page.click('#acceptUpdate')
  assert.ok(await notice.isHidden())
  await enter(false)
  await page.click('#homeUpdates')
  assert.ok(await mute.isChecked())
  await mute.uncheck()
  await page.click('#closeUpdate')
  await enter(true)
  await mute.check()
  await page.click('#acceptUpdate')
  await page.click('#homeSolo')
  await page.click('#soloBack')
  assert.ok(await notice.isHidden())
  if (!live) {
    await page.clock.setFixedTime(new Date('2026-12-24T00:00:10+08:00'))
    await enter(true)
    await page.evaluate(value => localStorage.setItem('rally.updates.muted', value),
      muteStamp('older-release', new Date(2026, 11, 24)))
    await enter(true)
    // Follow an invitation from outside the game, not a same-document hash change.
    await page.goto('about:blank')
    await page.goto(url + '#room=ABC234')
    await page.locator('#lobby[open]').waitFor()
    assert.ok(await notice.isHidden())
    assert.equal(await page.inputValue('#roomCode'), 'ABC234')
    await page.addInitScript(() => {
      Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('Unavailable', 'SecurityError') } })
    })
    await enter(true)
    await mute.click()
    assert.ok(await mute.isDisabled())
    await page.click('#acceptUpdate')
    assert.ok(await notice.isHidden())
  }
  assert.deepEqual(errors, [])
  console.log('Release', release.id, live ? 'website' : 'local calendar, version, invites and blocked storage',
    '— checked five layouts, automatic opening, dismissal, opt-out, reopening and reset')
} finally {
  await browser.close()
}
