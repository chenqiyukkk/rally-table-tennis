import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { release, releases, muteStamp } from '../src/updates.js'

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
  const history = page.locator('#updateHistory')
  const entries = page.locator('#updateList .update-entry')
  const latest = page.locator('#latestUpdate')
  const archive = releases.slice(1)
  async function checkNotice(item) {
    assert.equal(await page.innerText('#updateTitle'), item.title)
    assert.ok((await page.innerText('#updateVersion')).includes(item.version ? 'v' + item.version : '#' + item.id.split('.')[1]))
    assert.equal(await page.getAttribute('#updateDate', 'datetime'), item.id.split('.')[0])
    assert.deepEqual(await page.locator('#updateList p').allTextContents(), item.notes.map(n => n[1]))
    assert.equal(await page.getAttribute('#updateArt', 'src'), item.art)
    await page.locator('#updateArt').evaluate(img => img.decode())
  }
  const enter = async expected => {
    await page.goto(url)
    await page.locator('#homeMenu[open]').waitFor()
    assert.equal(await notice.isVisible(), expected)
  }
  if (!live) await page.clock.setFixedTime(new Date('2026-12-23T23:59:30+08:00'))
  await enter(true)
  assert.equal(await notice.getAttribute('data-release'), release.id)
  await checkNotice(release)
  assert.equal(await mute.isChecked(), false)
  assert.equal(await page.innerText('#unreadUpdates'), archive.length + ' 未读')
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
    await history.click()
    assert.deepEqual(await entries.locator('strong').allTextContents(), archive.map(item => item.title))
    assert.ok(await entries.evaluateAll(rows => rows.every(row => row.scrollWidth <= row.clientWidth + 1)))
    if (process.env.CAPTURE) await page.screenshot({path:'.deploy/history-' + width + '.png'})
    await entries.first().click()
    await checkNotice(archive[0])
    assert.equal(await page.locator('#updateList').evaluate(el => el.scrollTop), 0)
    await latest.click()
    await checkNotice(release)
  }
  await history.click()
  assert.equal(await entries.locator('small').count(), archive.length - 1)
  for (let i = 1; i < archive.length; i++) {
    await entries.nth(i).click()
    await checkNotice(archive[i])
    await history.click()
    assert.ok(await entries.nth(i).evaluate(row => row === document.activeElement))
  }
  assert.ok(await page.isHidden('#unreadUpdates'))
  await latest.click()
  await page.locator('#updateList p').last().scrollIntoViewIfNeeded()
  await page.keyboard.press('Escape')
  assert.ok(await notice.isHidden())
  await page.setViewportSize({width:1280, height:760})
  await enter(true)
  assert.ok(await page.isHidden('#unreadUpdates'))
  await history.click()
  await entries.last().click()
  await mute.check()
  await page.click('#acceptUpdate')
  assert.ok(await notice.isHidden())
  await enter(false)
  await page.click('#homeUpdates')
  await checkNotice(release)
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
    await history.click()
    await entries.first().click()
    await checkNotice(archive[0])
    await mute.click()
    assert.ok(await mute.isDisabled())
    await page.click('#acceptUpdate')
    assert.ok(await notice.isHidden())
    const offline = await browser.newPage({offline:true,viewport:{width:844,height:390},hasTouch:true,isMobile:true})
    await offline.goto(new URL('../index.html',import.meta.url).href)
    await offline.locator('#homeMenu[open]').waitFor()
    assert.ok(await offline.isHidden('#updateDialog'))
    await offline.tap('#homeUpdates')
    assert.ok(await offline.isVisible('#previewUpdate'))
    assert.equal(await offline.innerText('#updateTitle'),'滨江夜场')
    assert.ok(await offline.isHidden('#muteUpdates'))
    assert.match(await offline.innerText('#updateList'),/练这球/)
    for(const [width,height] of [[1280,760],[390,844],[320,568],[844,390],[568,320]]){
      await offline.setViewportSize({width,height})
      await offline.locator('#updateArt').evaluate(img=>img.decode())
      assert.deepEqual(await offline.evaluate(()=>{
        const d=document.getElementById('updateDialog')
        return [d,...d.querySelectorAll('button,#updateList,.update-nav')].filter(el=>{
          const r=el.getBoundingClientRect()
          return el.scrollWidth>el.clientWidth+1 || r.x<0 || r.right>innerWidth+1
        }).map(el=>el.id||el.tagName)
      }),[], 'night guide '+width)
      if(process.env.RALLY_SCREENSHOTS)await offline.screenshot({path:process.env.RALLY_SCREENSHOTS+'/'+width+'-guide.png'})
    }
    await offline.tap('#updateHistory')
    await offline.locator('.update-entry').last().tap()
    assert.equal(await offline.innerText('#updateTitle'), archive.at(-1).title)
    await offline.tap('#latestUpdate')
    assert.equal(await offline.innerText('#updateTitle'), release.title)
    await offline.tap('#previewUpdate')
    await offline.tap('[data-try=rival]')
    assert.equal(await offline.innerText('#partnerHeading'),'自选对手')
    await offline.tap('#partnerBack')
    await offline.tap('#soloBack')
    await offline.tap('#homeUpdates')
    await offline.tap('[data-try=partners]')
    assert.ok(await offline.isVisible('#partnerSetup'))
    await offline.tap('#partnerBack')
    await offline.tap('#soloBack')
    await offline.tap('#homeUpdates')
    await offline.tap('[data-try=pressure]')
    assert.ok(await offline.isVisible('#endgameList'))
    await offline.tap('#soloBack')
    await offline.tap('#homeUpdates')
    await offline.tap('[data-try=precision]')
    assert.ok(await offline.isVisible('#precisionCourses'))
    await offline.close()
  }
  assert.deepEqual(errors, [])
  console.log('Release', release.id, live ? 'website' : 'local calendar, version, invites and blocked storage',
    '— checked five layouts, archive, unread counts, opt-out, reopening and reset')
} finally {
  await browser.close()
}
