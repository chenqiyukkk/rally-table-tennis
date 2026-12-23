// Exercise the real match HUD at reproducible point boundaries. The test
// driver only exists in the in-memory test bundle, never the shipped game.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { build } from 'esbuild'
import { chromium } from 'playwright-core'
import { dismissUpdate } from './dismiss-update.mjs'
const { outputFiles } = await build({
  stdin: {
    contents:
      (await readFile('src/main.js', 'utf8')) +
      '\nwindow.matchForTest=()=>game;window.paintForTest=(dt)=>draw(dt)',
    resolveDir: process.cwd() + '/src',
  },
  bundle: true,
  minify: true,
  write: false,
  loader: { '.glb': 'binary' },
})
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
try {
  const p = await browser.newPage({ viewport: { width: 1280, height: 720 } })
  const errors = []
  p.setDefaultTimeout(20000)
  p.on('pageerror', (e) => {
    errors.push(e.message)
    console.error(e)
  })
  await p.addInitScript(() => {
    window.requestAnimationFrame = () => 0
  })
  await p.route('http://localhost/**', async (r) => {
    const filename = new URL(r.request().url()).pathname.slice(1)
    if (filename === 'rally.js')
      return r.fulfill({ contentType: 'text/javascript', body: outputFiles[0].text })
    if (/^(index\.html|style\.css|assets\/[a-z-]+\.webp)$/.test(filename))
      return r.fulfill({ path: filename })
    return r.fulfill({ status: 404 })
  })
  await p.goto('http://localhost/index.html')
  await dismissUpdate(p)
  const shot = async (name) => {
    if (process.env.CAPTURE) await p.screenshot({ path: '.deploy/cond-' + name + '.jpg', quality: 90 })
  }
  const draw = (n = 0) => p.evaluate((n) => window.paintForTest(n), n)
  const advance = (n) =>
    p.evaluate((n) => {
      const g = window.matchForTest()
      g.tick(n * g.rate)
      window.paintForTest(n)
    }, n)
  const stats = () =>
    p.locator('#myResources b').evaluateAll((nodes) => nodes.map((node) => Number(node.textContent)))
  await p.click('#homeSolo')
  await p.click('#soloCharacters')
  await p.click('[data-profile="waixie"]')
  await p.click('#useCharacter')
  await p.click('[data-bo="3"]')
  await shot('bo')
  await p.click('#soloPractice')
  await draw()
  assert.match(await p.innerText('#seriesMode'), /BO3/)
  const checkMeter = async () => {
    const bar = await p.locator('#myResources i').first().boundingBox()
    assert.ok(bar.width > 140 && bar.height >= 10, JSON.stringify(bar))
  }
  await checkMeter()
  await shot('layout')
  await p.evaluate(() => {
    const g = window.matchForTest()
    g.phase = 'play'
    g.strike(g.human, 1, 1, '前冲弧圈', false, 1, 1)
    g.conditions[0].morale -= 1
    window.paintForTest(0)
  })
  assert.match(await p.locator('#myResources output').first().textContent(), /−/)
  assert.equal(await p.locator('#myResources output').last().textContent(), '−1')
  assert.deepEqual(await stats(), [95, 59])
  await shot('hit')
  const score = async (a, b, shots, side, age) =>
    p.evaluate(
      ({ a, b, shots, side, age }) => {
        const g = window.matchForTest()
        g.score = [a, b]
        g.rally = shots
        g.time += 0.58
        g.point(side, '二跳未接')
        g.tick(age * g.rate)
        window.paintForTest(age)
        return document.querySelector('#court canvas').dataset.celebration
      },
      { a, b, shots, side, age },
    )
  assert.equal(await score(0, 0, 7, 1, 0.48), 'rally')
  assert.match(await p.innerText('#myResources .resource-summary'), /本分体力/)
  assert.match(await p.innerText('#outcome'), /相持/)
  const halfway = await stats()
  assert.ok(halfway[0] > 95 && halfway[0] < 98 && halfway[1] > 59 && halfway[1] < 77, JSON.stringify(halfway))
  assert.match(await p.innerText('#moraleChange'), /多拍相持 · 我方追赶 \+3/)
  await shot('rally')
  await advance(0.68)
  assert.deepEqual(await stats(), [98, 77])
  // A tactical timeout must also animate the two numbers and the bars,
  // even though the game has already accounted for the entire break.
  await p.evaluate(() => {
    const g = window.matchForTest()
    g.requestTimeout()
    window.paintForTest(0)
  })
  assert.deepEqual(await stats(), [98, 77])
  await advance(2.85)
  assert.deepEqual(await stats(), [99, 84])
  await shot('timeout')
  await advance(3.2)
  assert.deepEqual(await stats(), [99, 91])
  await p.evaluate(() => {
    window.matchForTest().ready()
    window.paintForTest(0)
  })
  assert.equal(await score(8, 7, 4, -1, 0.46), 'key')
  assert.match(await p.innerText('#moraleChange'), /关键分 · 对方追赶 \+9/)
  await shot('key')
  await p.evaluate(() => {
    window.matchForTest().ready()
    window.paintForTest(0)
  })
  for (const [i, side] of [1, -1, 1].entries()) {
    const state = await score(side === 1 ? 10 : 8, side === 1 ? 8 : 10, 8, side, 0.74)
    assert.equal(state, i === 2 ? 'match' : 'game')
    assert.equal(await p.isVisible('#matchResult'), false)
    assert.match(await p.innerText('#outcome'), i === 2 ? /赢得比赛/ : /拿下本局/)
    assert.match(
      await p.locator('#myResources .resource-summary').textContent(),
      side === 1 ? /士气 \+/ : /士气 -/,
    )
    await shot('game' + i)
    await draw(1.3)
    assert.ok(await p.isVisible('#matchResult'))
    assert.equal(await p.locator('#seriesResults span').count(), i + 1)
    await shot('result' + i)
    if (i === 2) assert.equal(await p.innerText('#resultMine'), '2')
    await p.click('#rematch')
    await draw()
    assert.equal(await p.innerText('#me'), '0')
    assert.equal(await p.innerText('#myReserve'), '暂停 1')
    assert.equal(await p.isVisible('#cpuServe'), i === 0)
    assert.equal(await p.innerText('#formatLabel'), '第 ' + (i === 2 ? 1 : i + 2) + ' 局')
    assert.match(await p.innerText('#seriesMode'), /BO3/)
  }
  await p.setViewportSize({ width: 390, height: 740 })
  await draw()
  await shot('small')
  await p.click('#homeButton')
  await p.click('#homeSolo')
  await p.click('[data-bo="7"]')
  await shot('smallbo')
  await p.click('#soloPractice')
  await draw()
  assert.match(await p.innerText('#seriesMode'), /BO7/)
  await p.evaluate(() => {
    const g = window.matchForTest()
    g.phase = 'play'
    g.strike(g.ai, -1, 1, '挡球')
    g.point(1, '回球下网')
    window.paintForTest(0)
  })
  const badges = await p.locator('#theirResources output').first().locator('span').allTextContents()
  assert.equal(badges.length, 2)
  assert.match(badges[0], /−/)
  assert.match(badges[1], /\+/)
  await p.evaluate(() => {
    window.matchForTest().reset()
    window.paintForTest(0)
  })
  assert.equal(await score(0, 0, 3, 1, 0.4), 'point')
  await shot('smallpoint')
  await p.emulateMedia({ reducedMotion: 'reduce' })
  await p.evaluate(() => {
    window.matchForTest().ready()
    window.paintForTest(0)
  })
  assert.equal(await score(1, 0, 8, 1, 0.5), '')
  // A saved smash is visible before the point ends. The point summary
  // combines that shift with the saved game point, without double-counting it.
  await p.evaluate(() => {
    const g = window.matchForTest()
    g.reset()
    g.phase = 'play'
    g.rally = 1
    g.conditions[0].morale = 20
    g.conditions[1].morale = 80
    window.paintForTest(0)
    for (const s of [-1, 1, -1, 1]) {
      Object.assign(g.ball, { x: 0, y: 0.782, z: -s, vy: -1.8, vz: -3 * s })
      g.strike(s === 1 ? g.human : g.ai, s, 1, s === 1 ? '放高球' : '扣杀')
      g.tick(1 / 240)
      window.paintForTest(0)
    }
  })
  assert.match(await p.innerText('#effortCue'), /连救扣杀/)
  assert.equal(await p.locator('#myResources output').last().textContent(), '+2')
  assert.equal(await p.locator('#theirResources output').last().textContent(), '−3')
  const board = await p.locator('#scoreboard').boundingBox()
  assert.ok((await p.locator('#rally').boundingBox()).x > board.x + board.width)
  await shot('defense')
  await score(8, 10, 5, 1, 0.5)
  assert.match(await p.innerText('#moraleChange'), /挽救局点 · 我方追赶 \+22/)
  assert.ok(
    await p
      .locator('#moraleChange')
      .evaluate((el) => el.offsetHeight <= 2 * parseFloat(getComputedStyle(el).lineHeight) + 1),
  )
  assert.match(await p.innerText('#myResources .resource-summary'), /士气 \+35\s+连救扣杀 \+2　·　得分 \+33/)
  assert.match(await p.innerText('#theirResources .resource-summary'), /士气 -10\s+连扣受阻 -3　·　失分 -7/)
  await shot('comeback')
  // The rule takes effect at the keypress, while each meter follows a
  // separate continuous path. Capture both poses without advancing play.
  await p.emulateMedia({ reducedMotion: 'no-preference' })
  await p.setViewportSize({ width: 1280, height: 720 })
  await p.click('#homeButton')
  await p.click('#homeSolo')
  await p.click('#soloCharacters')
  await p.click('[data-profile="dazuo"]')
  await p.click('#useCharacter')
  await p.click('#soloPractice')
  for (const server of [1, -1]) {
    await p.evaluate(server => {
      const g = window.matchForTest()
      g.reset()
      g.server = server
      g.ready()
      Object.assign(g.conditions[0], { morale: 30, stamina: 55 })
      g.conditions[1].morale = 70
      window.paintForTest(0)
    }, server)
    assert.match(await p.innerText('#skillStatus'), /士气 \+20.*体力 \+5/)
    await p.keyboard.press('c')
    await draw(0.18)
    const [stamina, morale] = await stats()
    const theirs = Number(await p.locator('#theirResources b').last().textContent())
    assert.ok(stamina > 55 && stamina < 60 && morale > 30 && morale < 50 && theirs < 70 && theirs > 62)
    assert.match(await p.innerText('#shout'), /士气 \+20.*体力 \+5.*对手士气 −8/)
    await draw(0.24)
    await shot(server === 1 ? 'shout-serve' : 'shout-receive')
    await draw(0.35)
    assert.deepEqual(await stats(), [60, 50])
    assert.equal(await p.locator('#theirResources b').last().textContent(), '62')
    await draw(0.55)
    await score(0, 0, 3, 1, 0.5)
    assert.match(await p.innerText('#myResources .resource-summary'), /哟西！\+20/)
    assert.match(await p.innerText('#theirResources .resource-summary'), /哟西！-8/)
  }
  assert.deepEqual(errors, [])
  console.log(
    'Full BO3, change of opener, rematch, BO7 menu, meters, live cost and celebration poses passed.',
  )
} finally {
  await browser.close()
}
