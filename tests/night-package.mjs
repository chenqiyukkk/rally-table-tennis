// Run on the workspace or on a clean directory extracted from the player's ZIP.
// Exercise the prebuilt script with real clocks, no fixtures and no server.
import assert from 'node:assert/strict'
import { resolve, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright-core'

const directory = resolve(process.argv[2] || '.')
const pathFor = (file) => pathToFileURL(join(directory, file)).href
const home = pathFor('index.html')
const guide = pathFor('docs/夜场上手.html')
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
const problems = []
const targets = {
  duo: '#partnerSetup[open]',
  rival: '#partnerSetup[data-singles]',
  pressure: '#endgameList',
  precision: '#precisionCourses',
  feel: '#feelPane',
  library: '#replayLibrary[open]',
}

async function fresh(touch) {
  const page = await browser.newPage({
    offline: true,
    reducedMotion: 'reduce',
    hasTouch: touch,
    isMobile: touch,
    viewport: touch ? { width: 390, height: 844 } : { width: 1366, height: 768 },
  })
  page.setDefaultTimeout(12000)
  page.on('pageerror', (error) => problems.push(error.message))
  page.on('websocket', (ws) => problems.push('socket ' + ws.url()))
  page.on('requestfailed', (req) => {
    if (req.failure()?.errorText !== 'net::ERR_ABORTED')
      problems.push(req.url() + ' ' + req.failure()?.errorText)
  })
  page.on('request', (req) => {
    if (/^https?:/.test(req.url())) problems.push('unexpected network access ' + req.url())
  })
  return page
}

async function lineup(page) {
  assert.ok(await page.isVisible(targets.duo), 'the local link should open the team picker')
  assert.match(await page.innerText('[data-slot="2"]'), /宿傩/)
  assert.equal(await page.getAttribute('[data-first="2"]', 'aria-pressed'), 'true')
  assert.equal(await page.isVisible('#scoreboard'), false)
}

try {
  const p = await fresh(false)
  const saved = { lineup: ['ma', 'fan', 'gibbon', 'dazuo'], first: 3, level: 2 }
  await p.addInitScript((value) => {
    if (location.pathname.endsWith('/index.html') && !localStorage.getItem('rally.partners.v1'))
      localStorage.setItem('rally.partners.v1', JSON.stringify(value))
  }, saved)
  await p.goto(home + '#try=duo')
  await p.waitForFunction(() => document.querySelector('#soloMenu[open], #homeMenu[open]'))
  await lineup(p)
  await p.click('#partnerBack')
  await p.click('#soloPartners')
  assert.deepEqual(await p.evaluate(() => JSON.parse(localStorage.getItem('rally.partners.v1'))), saved)
  assert.equal(await p.getAttribute('[data-first="3"]', 'aria-pressed'), 'true')
  await p.goto(guide)
  for (const [width, height] of [
    [320, 568],
    [390, 844],
    [568, 320],
    [844, 390],
    [1024, 680],
    [1366, 768],
    [1920, 1080],
  ]) {
    await p.setViewportSize({ width, height })
    await p.evaluate(() => Promise.all([...document.images].map((img) => img.decode())))
    const broken = await p.evaluate(() =>
      [...document.querySelectorAll('body,a,button,p,figure,kbd,h1,h2,h3,summary')]
        .filter((el) => {
          const r = el.getBoundingClientRect()
          return (
            r.left < -1 ||
            r.right > innerWidth + 1 ||
            (el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 1)
          )
        })
        .map((el) => el.id || el.textContent.slice(0, 38)),
    )
    assert.deepEqual(broken, [], 'guide layout ' + width + ' ' + JSON.stringify(broken))
    if (process.env.RALLY_SCREENSHOTS)
      await p.screenshot({
        path: join(process.env.RALLY_SCREENSHOTS, 'guide-' + width + '.png'),
        fullPage: true,
      })
  }
  for (const [id, selector] of Object.entries(targets)) {
    await p
      .locator('a[href="../index.html#try=' + id + '"]')
      .first()
      .click()
    await p.waitForSelector(selector)
    if (id === 'duo') await lineup(p)
    await p.goBack()
    await p.waitForURL(guide)
  }
  await p.click('a[href="../compare.html"]')
  await p.click('#hit')
  assert.match(await p.innerText('#phase'), /触球/)
  await p.goto(home + '#try=unknown')
  await p.waitForSelector('#homeMenu[open]')
  assert.ok(await p.isHidden('#updateDialog'))
  await p.close()
  for (const touch of [false, true]) {
    const page = await fresh(touch)
    await page.goto(guide)
    const press = (selector) => (touch ? page.tap(selector) : page.click(selector))
    await press('[href="../index.html#try=duo"]')
    await page.waitForSelector(targets.duo)
    await lineup(page)
    await press('#partnerStart')
    await page.waitForSelector('#scoreboard')
    await page.waitForFunction(
      () =>
        Number(document.getElementById('me').textContent) +
          Number(document.getElementById('them').textContent) >
        0,
      null,
      { timeout: 30000 },
    )
    const score = await page.evaluate(() =>
      ['me', 'them'].map((id) => document.getElementById(id).textContent),
    )
    console.log(touch ? 'Touch' : 'Desktop', 'A2 served, point completed', score)
    await page.close()
  }
  assert.deepEqual(problems, [])
  console.log(
    'Offline package passed. Seven guide layouts, six game entries, both control types, animation viewer, no remote assets.',
  )
} finally {
  await browser.close()
}
