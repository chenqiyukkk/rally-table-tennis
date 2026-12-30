import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

const dir = process.env.RALLY_SCREENSHOTS
if (dir) await mkdir(dir, { recursive: true })
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
const errors = []
try {
  for (const mode of ['slow', 'rally.js', 'style.css', 'compare', 'blocked']) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, reducedMotion: 'reduce' })
    page.on('pageerror', (e) => errors.push(e.message))
    page.setDefaultTimeout(10000)
    const trackPaint = mode === 'slow' || mode === 'blocked'
    if (trackPaint) {
      await page.addInitScript(() => {
        const pending = []
        window.requestIdleCallback = (fn) => pending.push(fn)
        window.runIdle = () => Promise.all(pending.splice(0).map((fn) => fn()))
        window.courtDraws = 0
        for (const method of ['drawArrays', 'drawElements']) {
          const original = WebGL2RenderingContext.prototype[method]
          WebGL2RenderingContext.prototype[method] = function (...args) {
            if (this.canvas.parentNode?.id === 'court') window.courtDraws++
            return original.apply(this, args)
          }
        }
      })
    }
    let release,
      started,
      fail = true
    const hold = new Promise((resolve) => (release = resolve))
    const fetched = new Promise((resolve) => (started = resolve))
    await page.route('http://localhost/**', async (r) => {
      const name = new URL(r.request().url()).pathname.slice(1)
      if (name === 'rally.js') {
        started()
        if (mode === 'slow') await hold
      }
      if (fail && (mode === name || (mode === 'compare' && name === 'rally.js')))
        return r.fulfill({ status: 404 })
      if (name === 'index.html') {
        const body = (await readFile('index.html', 'utf8')).replace(
          '<head>',
          '<head><meta name="rally-phone-preview" content="1">',
        )
        const headers = mode === 'blocked' ? { 'Content-Security-Policy': "script-src 'self'" } : {}
        return r.fulfill({ body, headers, contentType: 'text/html; charset=utf-8' })
      }
      if (/^(compare\.html|style\.css|rally\.js|assets\/[\w-]+\.(webp|png|mp3))$/.test(name))
        return r.fulfill({ path: name })
      return r.fulfill({ status: 404 })
    })
    const file = mode === 'compare' ? 'compare.html' : 'index.html'
    const nav = page.goto('http://localhost/' + file, { waitUntil: 'commit' })
    await nav
    const cdp = dir && (await page.context().newCDPSession(page))
    // Waiting for document.fonts.ready also waits for the deliberately
    // withheld parser-blocking script. Capture the current compositor frame.
    const snap = async (name) => {
      if (!dir) return
      await page.evaluate(
        () => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(() => res()))),
      )
      const { data } = await cdp.send('Page.captureScreenshot')
      await writeFile(join(dir, name + '.png'), Buffer.from(data, 'base64'))
    }
    if (mode === 'slow') {
      await fetched
      try {
        for (const [width, height] of [
          [1280, 720],
          [390, 844],
          [320, 568],
          [568, 320],
        ]) {
          await page.setViewportSize({ width, height })
          await snap('waiting-' + width)
          assert.ok(
            await page.isVisible('#bootScreen'),
            'show the court loading state even before the JS bundle arrives',
          )
          assert.match(await page.innerText('#bootScreen'), /球台|球馆/)
          assert.ok(await page.isHidden('#homeMenu'))
          assert.ok(
            await page
              .locator('#bootScreen')
              .evaluate((el) => el.scrollWidth <= innerWidth + 1 && el.scrollHeight <= innerHeight + 1),
          )
        }
      } finally {
        release()
      }
    }
    await page.waitForLoadState()
    if (fail && ['rally.js', 'style.css', 'compare'].includes(mode)) {
      await page.setViewportSize({ width: 320, height: 568 })
      await snap('missing-' + mode.replace('.', '-'))
      const target = mode === 'compare' ? 'rally.js' : mode
      const panel = page
        .locator('#startupFailure:visible, #bootScreen:visible, #compareProblem:visible')
        .first()
      assert.ok(await panel.isVisible(), 'missing resource must show a retry path ' + mode)
      assert.ok((await panel.innerText()).includes(target), 'name the missing asset ' + target)
      fail = false
      await panel.getByRole('button', { name: /重新加载/ }).click()
    }
    if (mode === 'compare') {
      await page.click('#hit')
      assert.match(await page.innerText('#phase'), /触球/)
    } else {
      await page.waitForSelector('#homeMenu[open]')
      assert.ok(await page.isHidden('#bootScreen'))
      assert.ok(await page.isHidden('#startupFailure'))
      if (trackPaint) {
        assert.equal(await page.evaluate(() => window.courtDraws), 0, 'the opaque home menu should paint first')
        if (mode === 'blocked') {
          await page.evaluate(() => window.runIdle())
          assert.ok(await page.evaluate(() => window.courtDraws > 0), 'warm the court during idle time')
        }
      }
      await page.click('#homeSolo')
      await page.waitForSelector('#soloMenu[open]')
      if (mode === 'slow') {
        await page.click('#soloPractice')
        await page.waitForFunction(() => window.courtDraws > 0, null, { timeout: 10000 })
        await page.evaluate(() => window.runIdle())
        assert.ok(await page.isVisible('#scoreboard'), 'an early start must not wait for idle or reopen the menu')
      }
    }
    await page.close()
    console.log(mode, 'passed')
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
