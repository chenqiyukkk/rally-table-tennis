// Real DOM events in two input modes. Only this in-memory bundle can freeze
// the clock or feed the same ball to each shot. No network or persistent user data.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { build } from 'esbuild'
import { chromium } from 'playwright-core'
import { dismissUpdate } from './dismiss-update.mjs'
const sukuna = process.argv.includes('--sukuna')
const name = sukuna ? '两面宿傩' : '凌风'
const folder = sukuna ? 'art-review/sukuna-play/' : '.deploy/striker-court-1224/'
const capture = async (page, name, touch) => {
  if (process.env.CAPTURE) await page.screenshot({
    path: folder + name + (touch ? '-m' : '') + '.png',
  })
}

const { outputFiles } = await build({
  stdin: {
    contents: (sukuna ? '' : "import '../tests/trial-profile.js'\n") + (await readFile('src/main.js', 'utf8')) +
      '\nwindow.testGame = () => game; window.paint = draw; window.step = ms => frame(last + ms)',
    resolveDir: process.cwd() + '/src',
  },
  bundle: true, write: false, loader: { '.glb': 'binary' },
})
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
try {
  for (const touch of [false, true]) {
    const page = await browser.newPage({
      viewport: touch ? { width: 390, height: 844 } : { width: 1280, height: 760 },
      isMobile: touch, hasTouch: touch, reducedMotion: 'no-preference',
    })
    const errors = []
    page.on('pageerror', e => { errors.push(e.message); console.error(e) })
    page.setDefaultTimeout(10000)
    await page.addInitScript(() => {
      window.realFrame = window.requestAnimationFrame.bind(window)
      window.requestAnimationFrame = () => 0
    })
    await page.route('**/*', route => {
      const url = new URL(route.request().url())
      if (url.host !== 'localhost') return route.abort()
      const file = url.pathname.slice(1)
      if (file === 'rally.js') return route.fulfill({ contentType: 'application/javascript', body: outputFiles[0].text })
      if (/^(index\.html|style\.css|assets\/[a-z-]+\.(webp|mp3|png|js))$/.test(file)) return route.fulfill({ path: file })
      return route.fulfill({ status: 404 })
    })
    await page.routeWebSocket(/.*/, ws => ws.onMessage(() => ws.send('{"ranks":[]}')))
    const step = () => page.evaluate(() => window.step(16))
    const choose = async (key, kind) => {
      if (touch) await page.tap('#arm-' + kind)
      else await page.keyboard.press(key)
      const instant = sukuna && kind === 'slice'
      if (instant) assert.equal(await page.evaluate(() => window.testGame().striker.veil),1.5)
      else assert.equal(await page.evaluate(() => window.testGame().striker.armed), kind)
      await page.evaluate(() => window.paint())
      assert.equal(await page.getAttribute('#arm-' + kind, 'aria-pressed'), 'true')
    }
    const feed = () => page.evaluate(() => {
      const g = window.testGame()
      g.reset()
      Object.assign(g, { phase: 'play', rally: 2, receiver: 1, remaining: 0, elapsed: .1, samples: [] })
      Object.assign(g.human, { x: 0, z: 2.04 })
      Object.assign(g.ball, { x: .404, y: 1.21, z: 1.7, vz: 4, vy: 0 })
      window.paint()
    })
    await page.goto('http://localhost/index.html')
    await dismissUpdate(page)
    await page.click('#homeCharacters')
    if (sukuna) assert.equal(await page.locator('[data-profile=striker]').count(), 0)
    await page.fill('#rosterSearch', name)
    await page.click(sukuna ? '[data-profile=sukuna]' : '[data-profile=striker]')
    await step()
    assert.equal(await page.textContent('#ratingTotal'), '450')
    assert.deepEqual(await page.locator('#skillList article b').allTextContents(),
      sukuna ? ['诅咒之王', '解', '捌', '開'] : ['连击', '侧切', '破旋', '焰击'])
    assert.deepEqual(await page.locator('#skillList kbd').allTextContents(), touch ? [] : ['Q', 'E', 'C'])
    await capture(page,'profile',touch)
    await page.click('#useCharacter')
    await page.click('#homeSolo')
    await page.click('#soloPractice')
    await step()
    assert.equal(await page.innerText('#myAthlete'), name)
    assert.ok(await page.isHidden('#skillButton'))
    assert.equal(await page.isDisabled('#arm-fire'),!sukuna)
    if (sukuna) {
      assert.ok(await page.isDisabled('#arm-slice'))
      await choose('c','fire')
    }
    assert.ok(await page.isHidden('#gojoDock'))
    await capture(page,'serve',touch)
    if (!touch) {
      await page.keyboard.press('v')
      await step()
      await capture(page,'first',false)
      await page.keyboard.press('v')
      await step()
      const service = await page.innerText('#kind')
      await page.keyboard.press('q')
      await step()
      assert.notEqual(await page.innerText('#kind'), service)
      await page.keyboard.press('e')
      await page.keyboard.press('c')
      await step()
      assert.equal(await page.innerText('#kind'), service)
      assert.equal(await page.evaluate(() => window.testGame().striker.armed), sukuna ? 'fire' : null)
    }
    await feed()
    if (touch) {
      for (const [width, height] of [[280,653],[568,320],[844,390],[390,844]]) {
        await page.setViewportSize({ width, height })
        await step()
        assert.ok(await page.evaluate(() => [...document.querySelectorAll('#shotDock button')].every(b => {
          const r = b.getBoundingClientRect()
          return b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
        })), 'covered button at ' + width)
      }
    }
    for (const [key, kind, turns, cue] of [['c','fire',5,'c-trail'],['e','drive',sukuna?2:4,'e-grid'],['q','slice',3,'q-cut']]) {
      await feed()
      if (kind === 'fire') {
        if (!sukuna) await choose('q', 'slice')
        await choose('e', 'drive')
      }
      await choose(key, kind)
      assert.ok(await page.evaluate(() => !window.testGame().held && !window.testGame().queue))
      if (sukuna && kind === 'slice') {
        assert.equal(await page.textContent('#arm-slice small'),'3')
        assert.equal(await page.textContent('#skillCasts b'),'解')
        assert.ok(await page.isHidden('#curseVeil'))
        await page.evaluate(()=>window.paint(.26))
        await page.waitForTimeout(210)
        await capture(page,kind,touch)
        await page.evaluate(()=>{
          const g=window.testGame()
          document.querySelector('#skillCasts').replaceChildren()
          g.rivalId='sukuna'
          g.rivalStriker={...g.striker,veil:1.15}
          g.striker.veil=g.striker.slice=0
          g.event('skillCast',{mine:false,athleteId:'sukuna',skill:'解'})
          window.paint()
        })
        assert.ok(await page.isVisible('#curseVeil'))
        await page.waitForTimeout(210)
        await capture(page,'veil',touch)
        await page.evaluate(()=>{ window.testGame().rivalId='fan' })
        await feed()
        continue
      }
      const result = await page.evaluate(() => {
        const g = window.testGame(), time = g.time, rate = g.rate
        g.queue = { hand: 1, power: .69 }
        g.tryReturn()
        window.paint()
        return [g.ball.attack, g.time === time, g.rate === rate, g.striker.stacks, g.striker.armed]
      })
      assert.deepEqual(result, [kind, true, true, 1, null])
      assert.equal(await page.textContent('#arm-' + kind + ' small'), String(turns))
      assert.equal(await page.locator('#shotDock button.cooling').count(), 1)
      assert.ok(await page.isDisabled('#arm-' + kind))
      assert.match(await page.textContent('#shotInfo'), sukuna ? /连击 1\/5/ : /连击 1\/3/)
      if (sukuna) {
        const popup = page.locator('#skillCasts .skill-cast[data-side=mine]')
        assert.equal(await popup.count(),1)
        assert.equal(await popup.locator('strong').textContent(),'我方两面宿傩')
        assert.equal(await popup.locator('b').textContent(),{slice:'解', drive:'捌', fire:'開'}[kind])
        assert.ok(await popup.locator('span').textContent())
        assert.ok(await popup.locator('img.skill-icon').evaluate(el=>el.naturalWidth>0 && getComputedStyle(el).position!=='absolute'))
        assert.equal(await page.locator('#arm-'+kind).evaluate(el=>el.style.getPropertyValue('--remaining')),'100%')
        await page.evaluate(()=>window.paint(.26))
        if (kind === 'fire') {
          assert.ok(await page.isVisible('#gojoFx[data-technique=fire]'))
          assert.equal(await page.evaluate(()=>window.testGame().conditions[0].morale),0)
        }
        await page.waitForTimeout(210)
      }
      const effect = page.locator('[data-cue="' + cue + '"]')
      assert.ok(await effect.isVisible(), cue)
      assert.ok(await effect.evaluate(el => el.naturalWidth > 0 && el.style.maskImage && getComputedStyle(el).pointerEvents === 'none'))
      await capture(page,kind,touch)
      if (kind === 'fire' && !touch && process.env.SHOT_BENCH) {
        // Same contact and scene, identical projected trajectory, ABBA order.
        // This measures browser render cadence and cue cost, not roundtrip time.
        const stats = await page.evaluate(async () => {
          const lite = document.getElementById('liteShots')
          const g = window.testGame()
          const saved = { ...g.ball }
          const samples = { lite: [], full: [] }
          for (const mode of ['lite', 'full', 'full', 'lite']) {
            lite.checked = mode === 'lite'
            let last
            for (let i = 0; i < 39; i++) {
              const now = await new Promise(window.realFrame)
              if (i >= 9) samples[mode].push(now - last)
              last = now
              g.ball.x = .404 - (i % 24) * .022
              g.ball.z = 1.7 - (i % 24) * .105
              window.paint(.016)
            }
          }
          Object.assign(g.ball, saved)
          lite.checked = false
          for (const key in samples) {
            const a = samples[key].sort((a, b) => a - b)
            samples[key] = { n: a.length, p50: a[29].toFixed(1), p95: a[56].toFixed(1), above33_4: a.filter(t => t > 33.4).length }
          }
          return samples
        })
        console.log('Chrome 1280x760 render intervals (ms)', JSON.stringify(stats))
      }
    }
    if (sukuna) {
      assert.ok(await page.isHidden('#curseVeil'))
      await page.evaluate(()=>window.paint(1.3))
      if (process.env.CAPTURE) await page.waitForSelector('#skillCasts .skill-cast',{state:'detached'})
      for (const layers of [1,2,3,4,5]) {
        await page.evaluate(n=>{
          const g=window.testGame()
          Object.assign(g, {rally:n*2, receiver:1, remaining:0, elapsed:.1, samples:[], queue:{hand:1,power:.5}})
          g.ball={x:.404,y:1.21,z:1.7,vz:4,vx:0,vy:0,top:0,side:0}
          g.tryReturn()
          window.paint(.016)
        },layers)
        assert.match(await page.innerText('#shotInfo'),new RegExp('连击 '+layers+'/5'))
        assert.equal(await page.getAttribute('#shotDock > span','data-rate'),'+'+layers*5+'%')
        await page.locator('#shotDock > span img').evaluate(img=>img.decode())
        await capture(page,'layer-'+layers,touch)
      }
      await capture(page,'full-stack',touch)
    }
    await page.evaluate(() => {
      const lite = document.getElementById('liteShots')
      lite.checked = true
      lite.dispatchEvent(new Event('change'))
      window.paint()
    })
    assert.equal(await page.locator('.shot-cue:visible').count(), 0)
    assert.equal(await page.evaluate(() => localStorage.getItem('rally.shots.lite')), '1')
    assert.ok(await page.isVisible('#shotInfo'))
    await page.evaluate(() => {
      document.getElementById('liteShots').checked = false
      const g = window.testGame()
      g.score = [10, 0]
      g.point(1, '测试')
      window.paint(.25)
    })
    assert.ok(await page.isVisible('#shotVictory'))
    assert.ok(await page.isHidden('#matchResult'))
    if (sukuna) {
      await page.evaluate(() => window.paint(.47))
      await capture(page,'seal',touch)
      await page.evaluate(() => window.paint(.55))
    } else await page.evaluate(() => window.paint(1.02))
    await capture(page,'cheer',touch)
    await page.evaluate(() => window.paint(1.87))
    await capture(page,'victory',touch)
    if (touch) await page.tap('#skipWind')
    else await page.keyboard.press('Space')
    await step()
    assert.ok(await page.isHidden('#shotVictory'))
    assert.ok(await page.isVisible('#matchResult'))
    await page.evaluate(() => document.getElementById('matchResult').close())
    await feed()
    assert.ok(await page.isHidden('#shotVictory'))
    assert.equal(await page.locator('#shotDock button.cooling').count(), 0)
    await page.evaluate(() => {
      const g = window.testGame()
      g.score = [10, 0]
      g.point(1, '测试')
      window.paint(3.61)
    })
    assert.ok(await page.isHidden('#shotVictory'))
    assert.ok(await page.isVisible('#matchResult'))
    await page.evaluate(() => document.getElementById('matchResult').close())
    if (!touch) {
      await page.evaluate(() => localStorage.setItem('rally.bindings.v1', JSON.stringify({
        KeyQ: 'Digit1', KeyE: 'Digit2', KeyC: 'Digit3',
      })))
      await page.reload()
      await dismissUpdate(page)
      await page.click('#homeSolo')
      await page.click('#soloPractice')
      await step()
      await feed()
      assert.deepEqual(await page.locator('#shotDock kbd').allTextContents(), ['1','2','3'])
      await page.keyboard.press('c')
      assert.equal(await page.evaluate(() => window.testGame().striker.armed), null)
      await choose('1', 'slice')
      await choose('2', 'drive')
      await choose('3', 'fire')
    }
    assert.deepEqual(errors, [])
    console.log(touch ? 'Touch' : 'Desktop', 'profile, controls, impact, cooldown, low effects and reset passed')
    await page.close()
  }
} finally { await browser.close() }
