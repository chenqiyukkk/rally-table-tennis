import assert from 'node:assert/strict'
import { runDoubles } from './doubles-room.mjs'

// The partner has no swing on an opening serve. Rendering its trail from
// the local racket used to stop that client's animation loop permanently.
await runDoubles(
  ['sukuna', 'ma', 'fan', 'liuge'],
  async ({ players, game, wait, until, openPoint, step }) => {
    const [host, , partner] = players
    await host.keyboard.press('c')
    await wait(() => game.current.striker.armed === 'fire')
    await openPoint(true)
    assert.equal(game.active, 1)
    assert.equal(game.current.ball.critical, true)
    assert.equal(game.games[2].human.swing, null)
    // Give every browser an actual frame during the flight, even on a slow GPU.
    step(0.06)
    await Promise.all(
      players.map((p) =>
        p.evaluate(
          () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
        ),
      ),
    )
    await wait(() => game.current.phase === 'play')
    await partner.waitForFunction(() => document.getElementById('shot').textContent.includes('会心'))
    until(() => game.current.phase === 'point')
    assert.deepEqual(game.score, [1, 0])
    until(() => game.current.phase === 'ready')
    await Promise.all(
      players.map((p) =>
        p.waitForFunction(() => document.getElementById('turnNow').textContent.endsWith('发球')),
      ),
    )
    // This seat can lose its GPU while the next rally continues. Do not
    // freeze the authoritative court or restore the previous point's pose.
    await partner.evaluate(() => {
      const canvas = document.querySelector('#court canvas[data-view]')
      window.graphics = canvas.getContext('webgl2').getExtension('WEBGL_lose_context')
      window.graphics.loseContext()
    })
    await partner.waitForSelector('#menu[open] #graphicsStatus')
    assert.match(await partner.innerText('#graphicsStatus'), /联机比赛仍在继续/)
    await openPoint(true)
    assert.equal(game.active, 1)
    await partner.evaluate(() => window.graphics.restoreContext())
    await partner.waitForSelector('#resume:enabled')
    await partner.click('#resume')
    await partner.waitForFunction(() => document.getElementById('turnNow').textContent.endsWith('接球'))
    assert.equal(await partner.innerText('#me'), '1')
    assert.equal(await partner.innerText('#them'), '0')
    // Exercise the distributed RAF with a fault deep in a real WebGL paint,
    // two frames in a row. The other three clients keep their normal clocks.
    await partner.evaluate(() => {
      const gl = document.querySelector('#court canvas[data-view]').getContext('webgl2')
      const drawElements = gl.drawElements
      const report = window.reportError.bind(window)
      window.interrupted = 0
      window.reportError = (error) => {
        if (error.message === 'WebGL paint test') window.interrupted++
        else report(error)
      }
      gl.drawElements = function (...args) {
        if (window.interrupted < 2) throw Error('WebGL paint test')
        gl.drawElements = drawElements
        return drawElements.apply(gl, args)
      }
    })
    await partner.waitForSelector('#menu[open] #graphicsStatus')
    assert.equal(await partner.evaluate(() => window.interrupted), 2)
    assert.match(await partner.innerText('#graphicsStatus'), /联机比赛仍在继续/)
    until(() => game.current.phase === 'point')
    until(() => game.current.phase === 'ready')
    assert.deepEqual(game.score, [2, 0])
    await partner.click('#resume')
    await partner.waitForFunction(() => document.getElementById('me').textContent === '2')
    assert.ok(await partner.isHidden('#graphicsStatus'))
    assert.ok(await partner.isHidden('#menu'))
    await Promise.all(
      players.map((p) =>
        p.waitForFunction(() => document.getElementById('turnNow').textContent.endsWith('发球')),
      ),
    )
    console.log('All four clients kept playing after a partner’s critical opening serve.')
  },
  'critical-',
)
