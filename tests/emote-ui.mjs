import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright-core'

// Supply the match callbacks directly to exercise input capture in both mouse
// modes without starting a server or relying on the browser granting a lock.
const setup = `<script type="module">
  import { setupEmotes } from './src/emote-ui.js'
  window.events = []
  window.enabled = false
  window.ui = setupEmotes({
    canOpen: () => window.enabled,
    onPreview(id, canvas) {
      if (!(canvas instanceof HTMLCanvasElement) || canvas.clientWidth < 140 || canvas.clientWidth !== canvas.clientHeight)
        throw Error('Expected a visible, square preview canvas')
      events.push('preview:' + id)
      return () => events.push('stop:' + id)
    },
    onTap: () => events.push('center'),
    onPlay: id => events.push('play:' + id),
  })
  // The game now forwards bound keyboard actions to the wheel from main.js.
  window.addEventListener('keydown', e => ui.keyDown(e, e.code))
  window.addEventListener('keyup', e => ui.keyUp(e, e.code))
  document.getElementById('roomOptions').hidden = false
  document.getElementById('accountForm').hidden = true
  document.getElementById('roomCharacters').textContent = '出场角色　长臂猿　›'
  document.getElementById('lobby').dataset.screen = 'idle'
  // This fixture replaces main.js. Mirror its successful boot before the
  // lobby closes or the fallback form will keep intercepting court clicks.
  document.getElementById('bootScreen')?.remove()
  document.getElementById('lobby').showModal()
</script>`
const html = (await readFile('index.html', 'utf8')).replace(/<script src="rally\.js[^"]*"><\/script>/, setup)
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const page = await browser.newPage({ viewport: { width: 1120, height: 720 }, reducedMotion: 'reduce' })
  page.setDefaultTimeout(4000)
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.route('**/*', async route => {
    const path = new URL(route.request().url()).pathname.slice(1)
    if (!path) return route.fulfill({ contentType: 'text/html; charset=utf-8', body: html })
    if (['style.css', 'assets/emote-poses.webp', 'src/emote-ui.js', 'src/emotes.js'].includes(path)) return route.fulfill({ path })
    return route.fulfill({ status: 404 })
  })
  const shot = name => process.env.PREVIEW && page.screenshot({ path: '.deploy/emote-ui-' + name + '.png' })
  const slots = () => page.evaluate(() => ui.slots)
  const events = () => page.evaluate(() => events.splice(0))
  const hold = async () => {
    await page.keyboard.down('r')
    await page.waitForSelector('#emoteWheel')
  }
  await page.goto('http://127.0.0.1/')
  await page.click('#roomEmotes')
  assert.equal(await page.locator('[data-emote]').count(), 10)
  const previews = page.locator('#emoteLibrary [data-preview] .emote-sample')
  const rows = await previews.evaluateAll(nodes => nodes.map(node => {
    const style = getComputedStyle(node)
    return { sheet: style.backgroundImage, row: style.backgroundPositionY, width: node.clientWidth }
  }))
  assert.equal(new Set(rows.map(r => r.row)).size, 10)
  assert.ok(rows.every(r => r.sheet.includes('emote-poses.webp') && r.width >= 36))
  await page.evaluate(async () => {
    const sheet = new Image()
    sheet.src = 'assets/emote-poses.webp'
    await sheet.decode()
    if (sheet.width / 20 !== sheet.height / 10) throw Error('Unexpected emote frame size')
  })
  assert.deepEqual(await slots(), ['beckon', 'groove', 'crown', 'spin'])
  for (const [width, height] of [[1120, 720], [1440, 900], [690, 540], [560, 360], [360, 640], [320, 560]]) {
    await page.setViewportSize({ width, height })
    assert.ok(await page.locator('#emoteMenu').evaluate(menu =>
      menu.scrollWidth <= menu.clientWidth + 1 &&
      Array.from(menu.querySelectorAll('button')).every(button => button.scrollWidth <= button.clientWidth + 1)),
    'Editor fits ' + width + 'px')
    await shot(width)
    const location = await page.locator('#emoteSlots').boundingBox()
    await page.click('[data-preview=groove]')
    assert.deepEqual(await page.locator('#emoteCanvas').boundingBox(), location)
    assert.ok(await page.isHidden('#emoteSlots'))
    if ([360, 1120].includes(width)) await shot('preview-' + width)
    await page.click('#emotePreview')
    assert.deepEqual(await events(), ['preview:groove', 'stop:groove'])
  }
  await page.setViewportSize({ width: 1120, height: 720 })
  await page.click('[data-preview=heart]')
  assert.deepEqual(await events(), ['preview:heart'])
  assert.equal(await page.innerText('#emoteName'), '比心')
  await page.click('[data-preview=dab]')
  assert.deepEqual(await events(), ['stop:heart', 'preview:dab'])
  assert.deepEqual(await slots(), ['beckon', 'groove', 'crown', 'spin'])
  await page.waitForSelector('#emoteSlots')
  assert.deepEqual(await events(), ['stop:dab'])
  await page.click('#emoteSlots [data-slot="1"]')
  await page.click('[data-preview=groove]')
  await page.click('[data-emote=heart]')
  assert.deepEqual(await events(), ['preview:groove', 'stop:groove'])
  assert.deepEqual(await slots(), ['beckon', 'heart', 'crown', 'spin'])
  await page.keyboard.press('ArrowDown')
  await page.click('[data-emote=heart]')
  assert.deepEqual(await slots(), ['beckon', 'crown', 'heart', 'spin'])
  await page.click('#clearEmote')
  await page.click('[data-preview=flex]')
  await page.click('#finishEmotes')
  await page.waitForFunction(() => events.includes('stop:flex'))
  assert.deepEqual(await events(), ['preview:flex', 'stop:flex'])
  await page.reload()
  assert.deepEqual(await slots(), ['beckon', 'crown', null, 'spin'])
  await page.evaluate(() => {
    document.getElementById('lobby').close()
    // The isolated fixture replaces main.js, including its court transition.
    // Preserve menu isolation, then enter the same state as switchGame().
    document.body.classList.remove('in-menu')
    // Same cancellation as control('press') on a real court.
    document.getElementById('court').addEventListener('mousedown', () => {
      ui.cancel()
      events.push('press')
    })
    window.enabled = true
  })
  await page.keyboard.press('r')
  assert.deepEqual(await events(), ['center'])
  await hold()
  await page.mouse.move(560, 245)
  await shot('wheel')
  await page.keyboard.up('r')
  assert.deepEqual(await events(), ['play:beckon'])
  for (const key of ['ArrowDown', 'Escape', 'ArrowLeft']) {
    await hold()
    await page.keyboard.press(key)
    await page.keyboard.up('r')
  }
  assert.deepEqual(await events(), ['play:spin'])
  await hold()
  await page.mouse.move(730, 360)
  await page.mouse.move(560, 360)
  await page.keyboard.up('r')
  assert.deepEqual(await events(), [])
  await hold()
  await page.keyboard.press('ArrowUp')
  assert.ok(await page.evaluate(() => !!document.elementFromPoint(480, 360)?.closest('#court')),
    'the wheel should leave the court reachable by pointer')
  await page.mouse.click(480, 360)
  await page.keyboard.up('r')
  assert.deepEqual(await events(), ['press'])
  await page.evaluate(() => {
    const court = document.getElementById('court')
    Object.defineProperty(document, 'pointerLockElement', { value: court })
    court.addEventListener('mousemove', () => events.push('aim'))
    court.addEventListener('pointermove', () => events.push('aim'))
  })
  await hold()
  await page.evaluate(() => {
    const court = document.getElementById('court')
    court.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, movementX: 100 }))
    court.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, movementX: 100 }))
  })
  await page.keyboard.up('r')
  assert.deepEqual(await events(), ['play:crown'])
  await hold()
  await page.keyboard.press('ArrowRight')
  await page.evaluate(() => window.enabled = false)
  await page.waitForSelector('#emoteWheel', { state: 'hidden' })
  await page.keyboard.up('r')
  assert.deepEqual(await events(), [])
  assert.deepEqual(errors, [])
  console.log('Emote editor, preview controls, loadout persistence, pointer lock, release and interruption passed')
} finally {
  await browser.close()
}
