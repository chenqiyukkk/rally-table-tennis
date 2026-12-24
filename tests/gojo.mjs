// Real browser input and rendering at repeatable instants. Only the test
// bundle exposes the match and controls the animation clock.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { build } from 'esbuild'
import { chromium } from 'playwright-core'
import { dismissUpdate } from './dismiss-update.mjs'

const { outputFiles } = await build({
  stdin: {
    contents: (await readFile('src/main.js', 'utf8')) +
      '\nwindow.testGame = () => game; window.paint = draw; window.step = ms => frame(last + ms)',
    resolveDir: process.cwd() + '/src',
  },
  bundle: true, write: false, loader: { '.glb': 'binary' },
})
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
try {
  for (const touch of [false, true]) {
    const page = await browser.newPage({ viewport: touch ? { width: 390, height: 844 } : { width: 1280, height: 760 },
      isMobile: touch, hasTouch: touch, reducedMotion: 'no-preference' })
    const errors = []
    page.on('pageerror', e => { errors.push(e.message); console.error(e) })
    page.setDefaultTimeout(12000)
    await page.addInitScript(() => { window.requestAnimationFrame = () => 0 })
    await page.route('http://localhost/**', route => {
      const file = new URL(route.request().url()).pathname.slice(1)
      if (file === 'rally.js') return route.fulfill({ contentType: 'application/javascript', body: outputFiles[0].text })
      if (/^(index\.html|style\.css|assets\/[a-z-]+\.(webp|mp3))$/.test(file)) return route.fulfill({ path: file })
      return route.fulfill({ status: 404 })
    })
    await page.routeWebSocket(/\/pvp$/, ws => ws.onMessage(() => ws.send('{"ranks":[]}')))
    const capture = async name => {
      if (process.env.CAPTURE) await page.screenshot({ path: '.deploy/limit-' + (touch ? 'm-' : '') + name + '.png' })
    }
    const advance = n => page.evaluate(n => { while (n--) window.step(80) }, n)
    const technique = () => page.getAttribute('#gojoFx', 'data-technique')
    await page.goto('http://localhost/index.html')
    await dismissUpdate(page)
    await page.click('#homeCharacters')
    await page.fill('#rosterSearch', '五条')
    await page.click('[data-profile=gojo]')
    await advance(1)
    assert.equal(await page.textContent('#ratingTotal'), '450')
    assert.deepEqual(await page.locator('#skillList article b').allTextContents(),
      ['六眼', '术式顺转「苍」', '术式反转「赫」', '虚式「茈」'])
    assert.deepEqual(await page.locator('#skillList kbd').allTextContents(), touch ? [] : ['Q', 'E', 'Q+E'])
    await capture('profile')
    await page.click('#previewGojo')
    await advance(2)
    for (const [i, kind] of ['sixEyes','blue','red','purple','domain'].entries()) {
      await page.locator('#techniqueList button').nth(i).click()
      await advance([3, 6, 7, 18, 10][i])
      assert.equal(await page.getAttribute('#gojoDemoFx', 'data-technique'), kind)
      await capture(kind)
    }
    await advance(8)
    await capture('eye')
    await advance(20)
    await capture('void')
    await page.locator('#techniqueList button').getByText('庆祝', { exact: true }).click()
    for (const [steps, title] of [[7, '得分'], [14, '赢下相持'], [16, '拿下关键分'], [19, '拿下本局']]) {
      await advance(steps)
      assert.equal(await page.textContent('#cheerCaption'), title)
      assert.ok(await page.isVisible('#cheerCaption'))
      await capture('cheer-' + steps)
    }
    await page.keyboard.press('Escape')
    await advance(1)
    assert.ok(await page.isVisible('#playerDetails #characterModel'))
    assert.ok(await page.isHidden('#gojoDemoFx'))
    await page.click('#useCharacter')
    await page.click('#homeSolo')
    await page.click('#soloPractice')
    await advance(1)
    assert.equal(await page.innerText('#myAthlete'), '五条先生')
    assert.ok(await page.isHidden('#skillButton'))
    assert.ok(await page.isDisabled('#cast-blue'))
    assert.match(await page.getAttribute('#gojoDock > span', 'title'), /己方半台.*0\.25 倍/)
    const cooldowns = () => page.locator('#gojoDock button').evaluateAll(buttons => buttons.map(b => {
      const mask = getComputedStyle(b, '::after')
      const shaded = mask.content !== 'none' && mask.backgroundImage !== 'none'
        ? Math.round(parseFloat(mask.getPropertyValue('--remaining'))) : 0
      return [b.querySelector('small').textContent, shaded]
    }))
    const charged = [['', 0], ['', 0], ['', 0]]
    assert.deepEqual(await cooldowns(), charged)
    if (!touch) {
      const serve = await page.textContent('#kind')
      await page.keyboard.press('q')
      await advance(1)
      assert.notEqual(await page.textContent('#kind'), serve)
      await page.keyboard.press('e')
      await advance(1)
      assert.equal(await page.textContent('#kind'), serve)
    }
    const live = () => page.evaluate(() => {
      const g = window.testGame()
      g.reset()
      Object.assign(g, { phase: 'play', rally: 2, receiver: 1, remaining: 0, elapsed: .1, samples: [] })
      Object.assign(g.ball, { x: 0, y: 1.38, z: 0, vy: 1.5, vz: 1 })
      window.paint()
    })
    await live()
    await capture('rally')
    if (touch) {
      for (const [width, height] of [[390,844],[280,653],[568,320],[844,390]]) {
        await page.setViewportSize({ width, height })
        await advance(1)
        assert.ok(await page.evaluate(() => [...document.querySelectorAll('#gojoDock button')].every(b => {
          const { x, y, width, height } = b.getBoundingClientRect()
          return b.contains(document.elementFromPoint(x + width / 2, y + height / 2))
        })), 'Covered touch controls at ' + width + 'x' + height)
      }
      await capture('landscape')
    }
    // E already pushes while the other key can still turn it into Purple.
    await live()
    if (touch) await page.tap('#cast-red')
    else await page.keyboard.press('e')
    await advance(1)
    assert.equal(await technique(), 'red')
    assert.ok(await page.isEnabled('#cast-purple'))
    assert.deepEqual(await cooldowns(), [['', 0], ['4', 100], ['', 0]])
    if (touch) await page.tap('#cast-purple')
    else await page.keyboard.press('q')
    await advance(1)
    assert.equal(await technique(), 'purple')
    assert.deepEqual(await cooldowns(), [['3', 100], ['4', 100], ['4', 100]])

    for (const [input, kind] of [['q','blue'],['e','red'],['qe','purple']]) {
      await live()
      if (touch) await page.tap('#cast-' + kind)
      else for (const key of input) await page.keyboard.press(key)
      await advance(4)
      assert.equal(await technique(), kind)
      assert.deepEqual(await cooldowns(), {
        blue: [['3', 100], ['', 0], ['3', 100]],
        red: [['', 0], ['4', 100], ['4', 100]],
        purple: [['3', 100], ['4', 100], ['4', 100]],
      }[kind])
      await capture('live-' + kind)
    }
    assert.deepEqual(await page.evaluate(() => {
      const g = window.testGame()
      return [g.phase, g.score, g.conditions[0].stamina, g.conditions[0].morale]
    }), ['point', [0, 0], 52.5, 55])
    assert.ok(await page.isHidden('#toast'))
    await advance(4)
    assert.equal(await technique(), 'purple')
    await capture('purple-close')
    // The entire windup and release must cover the underlying 3D court.
    // Probe both sides of the cut points from the former camera sequence.
    const covered = await page.evaluate(() => {
      const g = window.testGame()
      const fx = document.getElementById('gojoFx')
      const context = fx.getContext('2d')
      return [0.78, 0.94, 0.99, 1.085, 1.19, 1.56, 1.81, 2.3].every(age => {
        while (g.purpleActive && g.gojo.field.age < age) g.tick(1 / 240)
        window.paint(0.016)
        return !fx.hidden && [[1, 1], [fx.width - 2, 1], [fx.width / 2, fx.height / 2], [1, fx.height - 2]]
          .every(([x, y]) => context.getImageData(x, y, 1, 1).data[3] === 255)
      })
    })
    assert.ok(covered)
    await page.evaluate(() => {
      const g = window.testGame()
      while (g.purpleActive) g.tick(1 / 240)
      window.paint()
    })
    assert.deepEqual(await page.locator('#gojoDock small').allTextContents(), ['3', '4', '4'])
    await advance(3)
    assert.ok(await page.isHidden('#gojoFx'))
    for (const [i, expected] of [
      [['2', 67], ['3', 75], ['3', 75]],
      [['1', 33], ['2', 50], ['2', 50]],
      [['', 0], ['1', 25], ['1', 25]],
      charged,
    ].entries()) {
      await page.evaluate(() => {
        const g = window.testGame()
        g.phase = 'play'
        g.point(1, '得分')
        g.ready()
        window.paint()
      })
      assert.deepEqual(await cooldowns(), expected)
      await capture('cooldown-' + (i + 1))
    }
    await live()
    const factors = await page.evaluate(() => {
      const g = window.testGame()
      g.ball.x = g.human.x
      return [-.01, .02, .86, g.human.z - .22].map(z => {
        g.ball.z = z
        window.paint()
        return [g.ballRate, document.querySelector('#gojoDock > span').dataset.rate]
      })
    })
    assert.deepEqual(factors[0], [1, ''])
    assert.ok(factors[1][0] < 1 && factors[1][0] > factors[2][0] && factors[2][0] > factors[3][0])
    assert.deepEqual(factors[3], [.25, '0.25×'])
    assert.equal(await technique(), 'sixEyes')
    await page.evaluate(() => {
      const g = window.testGame()
      g.score = [10,0]
      g.point(1, '最后一分')
      window.paint(.89)
    })
    assert.equal(await technique(), 'domain')
    assert.ok(await page.isHidden('#matchResult'))
    await capture('live-victory')
    await page.evaluate(() => window.paint(3.60))
    assert.ok(await page.isVisible('#matchResult'))
    assert.ok(await page.isHidden('#gojoFx'))
    await page.click('#rematch')
    await advance(1)
    assert.ok(await page.isHidden('#matchResult'))
    assert.deepEqual(await page.locator('#gojoDock small').allTextContents(), ['', '', ''])
    assert.deepEqual(errors, [])
    await page.close()
    console.log((touch ? 'Touch' : 'Desktop') + ' roster, preview, casts, replay and victory passed.')
  }
} finally {
  await browser.close()
}
