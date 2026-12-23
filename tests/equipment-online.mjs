// Two isolated browser contexts, a real lobby and no persistent accounts or listening ports.
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { chromium } from 'playwright-core'
import { createLobby } from '../server/lobby.js'
import { encodeSnapshot } from '../server/snapshots.js'
import { dismissUpdate } from './dismiss-update.mjs'

const bundle = await build({
  // Inspect the actual local and remote fields consumed by the renderer,
  // including on delta frames. No inspection hooks ship in the game.
  stdin: {
    resolveDir: process.cwd(),
    contents: `
      import { Playback } from './src/playback.js'
      import './src/entry.js'
      const render = Playback.prototype.render
      Playback.prototype.render = function (view, ...args) {
        window.matchView = view
        return render.call(this, view, ...args)
      }
    `,
  },
  loader: { '.glb': 'binary' },
  bundle: true,
  write: false,
})
const lobby = createLobby(
  { get: () => null, create: (name) => ({ name, likes: 0 }) },
  (ws, data) => ws.send(JSON.stringify(data)),
  (ws, game, seat, start) => ws.send(encodeSnapshot(ws, game, seat, start)),
)
const browser = await chromium.launch({
  channel: 'chrome',
  args: [
    '--enable-unsafe-swiftshader',
    '--disable-renderer-backgrounding',
    '--disable-background-timer-throttling',
  ],
})
const pages = [],
  clients = [],
  saved = [],
  errors = []
const stored = (page) => page.evaluate(() => localStorage.getItem('rally.equipment'))
const step = (page, name) => page.waitForSelector('#picks[data-step="' + name + '"]')
async function checkPanel(page, selector, stage) {
  const bounds = await page.locator(selector).evaluate((el) => {
    const box = el.getBoundingClientRect()
    return {
      clipped: el.scrollWidth > el.clientWidth + 1,
      outside: box.x < -1 || box.right > innerWidth + 1 || box.y < -1 || box.bottom > innerHeight + 1,
    }
  })
  assert.deepEqual(bounds, { clipped: false, outside: false }, stage)
  if (process.env.CAPTURE)
    await page.screenshot({
      path: '.deploy/pvp-' + stage + '-' + page.viewportSize().width + '.jpg',
      quality: 91,
      animations: 'disabled',
    })
}
try {
  for (const i of [0, 1]) {
    const viewport = i ? { width: 390, height: 792 } : { width: 1140, height: 720 }
    const page = await browser.newPage({ viewport, reducedMotion: 'reduce' })
    pages.push(page)
    page.setDefaultTimeout(12000)
    page.on('pageerror', (e) => errors.push(e.message))
    await page.route('http://localhost/**', async (route) => {
      const name = new URL(route.request().url()).pathname.slice(1)
      if (name === 'rally.js')
        return route.fulfill({ contentType: 'application/javascript', body: bundle.outputFiles[0].text })
      if (/^(index\.html|style\.css|assets\/[\w-]+\.(webp|mp3))$/.test(name))
        return route.fulfill({ path: name })
      await route.fulfill({ status: 404 })
    })
    await page.routeWebSocket(/[/]pvp$/, (socket) => {
      const client = { readyState: 1, send: (raw) => socket.send(raw) }
      clients.push(client)
      socket.onMessage((raw) => {
        const msg = JSON.parse(raw)
        if (msg.op === 'ping') return socket.send('{"pong":true}')
        assert.notEqual(msg.op, 'lock', 'a new client cannot use the old one-click lock')
        if (msg.op !== 'lockEquipment') assert.equal(msg.equipment, undefined)
        lobby.input(client, msg)
      })
    })
    await page.goto('http://localhost/index.html')
    await dismissUpdate(page)
    await page.click('#homeEquipment')
    await page.click(i ? '[data-face=backhand]' : '[data-face=forehand]')
    await page.click('[data-rubber=short]')
    await page.fill('#customRubberColor', i ? '#124489' : '#ce3490')
    await page.click('#saveEquipment')
    await page.reload()
    saved[i] = await stored(page)
    assert.equal(JSON.parse(saved[i])[i ? 'backhand' : 'forehand'].type, 'short')
    await page.click('#homePvp')
    await page.fill('#playerName', 'equipment-' + i)
    await page.click('#register')
    await page.click('#findMatch')
  }
  const [host, guest] = pages
  await step(host, 'character')
  const room = clients[0].room
  for (const [i, page] of pages.entries()) {
    await step(page, 'character')
    assert.ok(await page.isHidden('#pickEquipment'))
    assert.ok(await page.isHidden('#lockEquipment'))
    await page.click('#pickCharacter')
    await page.click('[data-profile=dazuo]')
    await page.click('#useCharacter')
    assert.match(await page.innerText('#pickName'), /大左/)
    await checkPanel(page, '#lobby', 'character')
    await page.click('#lockPlayer')
    await page.waitForSelector('#equipmentMenu[open]')
    assert.ok(await page.isVisible('#kitScope'))
    assert.equal(await page.getAttribute('#picks', 'data-step'), 'equipment')
    assert.ok(await page.isDisabled('#pickCharacter'))
    assert.equal(room.game, null, 'character locks alone must not create a game')
    assert.equal(room.equipment[i], null)
    if (!i) {
      await page.click('[data-blade=jpen]')
      assert.ok(await page.isDisabled('[data-face=backhand]'))
    }
    await page.click(i ? '[data-face=backhand]' : '[data-face=forehand]')
    assert.equal(await page.inputValue('#customRubberColor'), i ? '#124489' : '#ce3490')
    await page.click(i ? '[data-rubber=medium]' : '[data-rubber=long]')
    await page.fill('#customRubberColor', i ? '#345678' : '#21a4fe')
    await checkPanel(page, '#equipmentMenu', 'editor')
    await page.click('#saveEquipment')
    await step(page, 'equipment')
    await checkPanel(page, '#lobby', 'equipment')
    assert.equal(await page.innerText('#pickBlade'), i ? '横板' : '日式直板')
    assert.match(await page.innerText('#pickRubber'), i ? /反胶.*生胶/ : /长胶.*同面/)
    assert.equal(await page.isHidden('#pickBackColor'), !i)
    assert.equal(await stored(page), saved[i], 'picking a racket in a room must not change the solo default')
    assert.equal(room.equipment[i], null, 'confirming the draft is not a lock')
  }
  assert.deepEqual(room.locked, ['dazuo', 'dazuo'])
  await host.click('#lockEquipment')
  await step(host, 'ready')
  await guest.waitForFunction(() => document.getElementById('rightLock').textContent.includes('已锁定'))
  assert.ok(await host.isDisabled('#pickEquipment'))
  assert.ok(await host.isDisabled('#lockEquipment'))
  assert.equal(room.game, null, 'both players must lock equipment')
  await checkPanel(host, '#lobby', 'ready')
  await guest.click('#pickEquipment')
  await guest.click('[data-face=backhand]')
  assert.equal(await guest.inputValue('#customRubberColor'), '#345678')
  await guest.click('[data-rubber=long]')
  await guest.keyboard.press('Escape')
  await guest.waitForSelector('#equipmentMenu', { state: 'hidden' })
  assert.match(await guest.innerText('#pickRubber'), /生胶/)
  await guest.click('#lockEquipment')
  async function preview(names, stage) {
    for (const [i, page] of pages.entries()) {
      await page.waitForSelector('#showdown')
      assert.deepEqual(await page.locator('.lineup-character').allTextContents(), names)
      assert.deepEqual(await page.locator('.lineup-name').allTextContents(), ['equipment-0', 'equipment-1'])
      assert.equal(await page.innerText('.lineup[data-mine=true] .lineup-name'), 'equipment-' + i)
      assert.equal(await page.locator('.lineup-serve:visible').count(), 1)
      assert.equal(await page.locator('.lineup-serve:visible').evaluate(el =>
        Number(el.closest('article').dataset.seat)), room.first)
      assert.deepEqual(await page.locator('.lineup-blade').allTextContents(), ['日式直板', '横板'])
      assert.deepEqual(await page.locator('.lineup-front').allTextContents(), ['正手 长胶', '正手 反胶'])
      assert.deepEqual(await page.locator('.lineup-back').allTextContents(), ['反手 同面', '反手 生胶'])
      assert.deepEqual(await page.locator('.lineup-back').evaluateAll(els =>
        els.map(el => el.style.getPropertyValue('--rubber'))), ['#21a4fe', '#345678'])
      await page.locator('.lineup-art img').evaluateAll(els => Promise.all(els.map(el => el.decode())))
      assert.equal(await page.locator('#showdown').evaluate(el => el.getAnimations({ subtree: true }).length), 0)
      await checkPanel(page, '#showdown', stage)
    }
    assert.equal(room.game, null, 'neither seat can start a serve under the VS overlay')
  }
  await preview(['大左', '大左'], 'lineup')
  assert.match(await guest.innerText('.lineup[data-seat="0"] .lineup-skills'), /天生的左手将[\s\S]*哟西！/)
  lobby.tick(4.7, 1)
  for (const page of pages) await page.waitForSelector('#lobby', { state: 'hidden' })
  const match = clients[0].room.game
  const state = match.state(0)
  assert.deepEqual(state.equipment, {
    blade: 'jpen',
    forehand: { type: 'long', color: '#21a4fe' },
    backhand: null,
  })
  assert.equal(state.rivalEquipment.blade, 'shake')
  assert.deepEqual(state.rivalEquipment.backhand, { type: 'medium', color: '#345678' })
  const rackets = [state.equipment, state.rivalEquipment]
  for (const score of [
    [0, 0],
    [1, 1],
  ]) {
    match.score = score
    match.ready()
    const server = match.active
    match.input(match.active, { op: 'charge' })
    match.input(match.active, { op: 'toss' })
    match.input(match.active, { op: 'press', v: 1 })
    for (let frame = 0; frame < 15; frame++) lobby.tick(0.04, 3)
    assert.equal(match.active, 1 - server)
    assert.deepEqual(match.current.equipment, rackets[1 - server])
    assert.deepEqual(match.current.rivalEquipment, rackets[server])
    for (const [i, page] of pages.entries()) {
      await page.waitForFunction(
        (side) => window.matchView?.phase === 'play' && window.matchView.server === side,
        i === server ? 1 : -1,
      )
      const view = await page.evaluate(() => {
        const { equipment, rivalEquipment, receiver } = window.matchView
        return { equipment, rivalEquipment, receiver }
      })
      assert.deepEqual(view.equipment, rackets[i])
      assert.deepEqual(view.rivalEquipment, rackets[1 - i])
      assert.equal(view.receiver, i === match.active ? 1 : -1)
      await page.waitForSelector(i === match.active ? '#readServe' : '#shot')
      if (i === match.active) {
        const hint = await page.innerText('#counter')
        assert.equal(hint.includes('长胶可消旋'), i === 0)
      }
    }
  }
  async function rematch() {
    const previousId = room.id
    const current = room.game
    current.score = [10, 4]
    current.current.point(current.active === 0 ? 1 : -1, '测试')
    current.settle()
    lobby.tick(0.01, 3)
    for (const page of pages) await page.click('#rematch')
    for (const page of pages) await step(page, 'character')
    assert.notEqual(room.id, previousId)
    assert.deepEqual(room.locked, [null, null])
    assert.deepEqual(room.equipment, [null, null])
  }
  // Both seats select Liu, but only the host kept a Japanese blade.
  await rematch()
  for (const [i, page] of pages.entries()) {
    await page.click('#pickCharacter')
    await page.click('[data-profile=liuge]')
    assert.equal(await page.innerText('#ratingTotal'), i ? '500' : '518')
    await page.click('#useCharacter')
    await page.click('#lockPlayer')
    await page.waitForSelector('#equipmentMenu[open]')
    assert.match(await page.innerText('#bladeHint'), /柳哥.*反手攻/)
    await page.click('#saveEquipment')
    await page.click('#lockEquipment')
  }
  await preview(['柳哥', '柳哥'], 'rematch')
  assert.doesNotMatch(await host.innerText('.lineup[data-seat="0"] .lineup-skills'), /未生效/)
  assert.match(await host.innerText('.lineup[data-seat="1"] .lineup-skills'), /日直精通.*未生效/)
  lobby.tick(4.7, 1)
  for (const [i, page] of pages.entries()) {
    await page.waitForSelector('#lobby', { state: 'hidden' })
    await page.waitForSelector('#skillButton.passive')
    assert.match(await page.innerText('#skillStatus'), i ? /需装备日式直板/ : /六维 \+3.*55%/)
    assert.deepEqual((await page.locator('#myResources b').allTextContents()).map(Number), i ? [81, 66] : [84, 69])
    assert.deepEqual((await page.locator('#theirResources b').allTextContents()).map(Number), i ? [84, 69] : [81, 66])
  }
  // The caster and receiver must see the same counter on a delta snapshot.
  await rematch()
  await guest.click('#pickCharacter')
  await guest.click('[data-profile=captain]')
  await guest.click('#useCharacter')
  for (const page of pages) {
    await page.click('#lockPlayer')
    await page.click('#equipmentMenu[open] #saveEquipment')
    await page.click('#lockEquipment')
  }
  await preview(['柳哥', '队长'], 'long-pips')
  lobby.tick(4.7, 1)
  const duel = room.game
  if (duel.active !== 1) {
    duel.score = [1, 1]
    duel.ready()
  }
  duel.input(1, { op: 'skill' })
  lobby.tick(0.04, 1)
  await Promise.all(pages.map(page => page.getByText('长胶可防弹飞', { exact: true }).first().waitFor()))
  for (const op of ['charge', 'toss', 'press', 'release']) duel.input(1, { op, v: 1 })
  for (let i = 0; i < 30 && duel.active === 1; i++) lobby.tick(0.04, 1)
  assert.equal(duel.active, 0)
  await host.waitForFunction(() => document.getElementById('hint').textContent.includes('藏锋 · 长胶可防弹飞'))
  assert.ok(await host.isHidden('#readServe'))
  Object.assign(duel.current.human, { x: duel.current.landing.x + 0.156, z: 1.525 })
  duel.input(0, { op: 'press', v: -1 })
  for (let i = 0; i < 65 && duel.current.rally === 1; i++) lobby.tick(0.04, 1)
  assert.equal(duel.current.launch.neutralized, true)
  for (const page of pages)
    await page.waitForFunction(() => document.getElementById('hint').textContent.includes('长胶化解藏锋'))
  assert.equal(await guest.innerText('#skillStatus'), '已被长胶化解')

  // Leave while the other player is still in the equipment editor.
  await rematch()
  await guest.click('#lockPlayer')
  await guest.click('#equipmentMenu[open] [data-face=backhand]')
  assert.equal(
    await guest.inputValue('#customRubberColor'),
    '#345678',
    'rematch should reuse the last racket',
  )
  await guest.click('[data-rubber=long]')
  await host.click('#cancelPair')
  for (const [i, page] of pages.entries()) {
    await page.waitForSelector('#roomOptions')
    assert.ok(await page.isHidden('#equipmentMenu'))
    assert.equal(clients[i].room, null)
    assert.equal(await stored(page), saved[i])
    await page.click('#backSolo')
    await page.click('#homeEquipment')
    assert.ok(await page.isHidden('#kitScope'))
    assert.equal(await page.innerText('#racketName'), '横板')
    await page.click(i ? '[data-face=backhand]' : '[data-face=forehand]')
    assert.equal(await page.inputValue('#customRubberColor'), i ? '#124489' : '#ce3490')
  }
  assert.deepEqual(errors, [])
  console.log(
    'Online picks passed: desktop/mobile, separate locks, both service orders, rematch, cleanup and private drafts.',
  )
} catch (error) {
  console.error(errors)
  for (const page of pages)
    console.error((await page.locator('dialog[open]').allInnerTexts()).join(' ').slice(0, 320))
  throw error
} finally {
  await browser.close()
}
