import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { fixedCourt } from './court-fixture.mjs'
const dir = process.env.RALLY_SCREENSHOTS
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
try {
  for (const mobile of [false, true]) {
    const { p, errors, paint } = await fixedCourt(browser, mobile ? 390 : 1366, mobile ? 844 : 768, mobile)
    const click = (sel) => (mobile ? p.tap(sel) : p.click(sel))
    const state = () =>
      p.evaluate(() => {
        const { game: g, replay, localTable } = window.courtTest()
        return {
          score: g.score,
          set: g.series.scores,
          athlete: g.athleteId,
          blade: g.equipment.blade,
          phase: g.phase,
          time: g.time,
          ball: [g.ball.x, g.ball.y, g.ball.z],
          active: g.doubles?.active,
          level: g.level,
          held: g.held,
          clock: replay.tape.clock,
          first: localTable?.settings.first,
        }
      })
    await click('#homeButton')
    assert.equal(await p.isVisible('#homeContinue'), false)
    await click('#homeSolo')
    await click('#formats [data-bo="5"]')
    await click('#soloLevels [data-level="2"]')
    await click('#soloPractice')
    await p.evaluate(() => {
      const { game: g, draw, replay } = window.courtTest()
      g.series.record([11, 6])
      g.series.record([6, 11])
      g.newGame()
      g.score = [10, 10]
      g.ready()
      g.beginToss()
      g.releaseToss()
      for (let i = 0; i < 9; i++) {
        g.tick(1 / 120)
        draw(1 / 120)
      }
      window.keptTape = replay.tape
    })
    const before = await state()
    assert.equal(before.phase, 'toss')
    await click('#pause')
    await click('#backHomeFromPause')
    assert.ok(await p.isVisible('#homeContinue'), 'a live match should survive leaving the court')
    assert.match(await p.innerText('#homeContinue'), /10∶10/)
    const sizes = mobile
      ? [
          [320, 568],
          [360, 640],
          [512, 320],
          [568, 320],
          [844, 390],
          [390, 844],
        ]
      : [
          [760, 540],
          [800, 600],
          [1024, 640],
          [1366, 768],
          [1440, 900],
        ]
    for (const [width, height] of sizes) {
      await p.setViewportSize({ width, height })
      const broken = await p.evaluate(() => {
        const buttons = [...document.querySelectorAll('#homeMenu button,#homeMenu a')].filter(
          (e) => e.clientWidth,
        )
        const rect = (e) => e.getBoundingClientRect()
        const resume = rect(document.getElementById('homeContinue'))
        return buttons
          .filter((e) => {
            const r = rect(e)
            const overlap =
              e.id !== 'homeContinue' &&
              r.top < resume.bottom - 1 &&
              r.bottom > resume.top + 1 &&
              r.right > resume.left + 1 &&
              r.left < resume.right - 1
            return (
              overlap ||
              r.bottom > innerHeight + 0.5 ||
              r.right > innerWidth + 0.5 ||
              !e.contains(document.elementFromPoint(r.left + r.width * 0.5, r.top + r.height * 0.5)) ||
              (e.id === 'homeContinue' && (e.scrollWidth > e.clientWidth + 2 || r.height < 28))
            )
          })
          .map((e) => e.id || e.href)
      })
      assert.deepEqual(broken, [], width + ' ' + broken)
      if (dir) await p.screenshot({ path: dir + '/' + width + '-continue.png' })
    }
    // A different mode can use its own tape while the original remains untouched.
    await click('#homeTutorial')
    await paint()
    await click('#homeButton')
    await click('#homeCharacters')
    await click('[data-profile="fan"]')
    await click('#useCharacter')
    await click('#homeSolo')
    await click('#soloBack')
    if (mobile) await click('#homeContinue')
    else await p.keyboard.press('r')
    assert.deepEqual(await state(), before)
    assert.deepEqual(
      await p.evaluate(() => {
        const x = window.courtTest()
        return [x.replay.tape === window.keptTape, x.paused, x.game.keys.size, x.game.series.bestOf]
      }),
      [true, false, 0, 5],
    )
    await paint()
    await p.evaluate(() => {
      const { game: g, draw } = window.courtTest()
      g.score = [11, 10]
      g.point(1, '二跳未接')
      draw(0.04)
    })
    await click('#resultHome')
    assert.match(await p.innerText('#homeContinue'), /2∶1/)
    await click('#homeContinue')
    assert.deepEqual(
      await p.evaluate(() => {
        const { game: g, replay } = window.courtTest()
        return [g.score, g.series.wins, g.server, g.athleteId, replay.tape === window.keptTape]
      }),
      [[0, 0], [2, 1], -1, before.athlete, false],
    )
    await p.evaluate(() => {
      document.exitPointerLock()
      document.getElementById('homeButton').click()
    })
    await click('#homeQuick')
    assert.deepEqual((await state()).score, [0, 0])
    assert.equal((await state()).athlete, 'fan')
    assert.equal(await p.evaluate(() => window.courtTest().replay.tape === window.keptTape), false)
    await p.evaluate(() => {
      const { game: g, replay, draw } = window.courtTest()
      g.score = [3, 8]
      g.series.record([4, 11])
      g.ready()
      window.oldTape = replay.tape
      draw(0.01)
    })
    await click('#pause')
    await p.uncheck('#swapMotion')
    const swapped = await state()
    assert.deepEqual(swapped.score, [0, 0], 'swap-and-restart must start a new game')
    assert.deepEqual(swapped.set, [])
    assert.equal(swapped.athlete, 'ma')
    assert.ok(await p.evaluate(() => window.courtTest().replay.tape !== window.oldTape))
    await click('#backHomeFromPause')
    await click('#homeSolo')
    await click('[data-endgame="hold"]')
    await p.evaluate(() => {
      const { game: g, draw } = window.courtTest()
      g.score = [10, 9]
      draw(0.01)
    })
    await click('#pause')
    await p.check('#swapMotion')
    assert.deepEqual((await state()).score, [10, 8])
    assert.equal((await state()).athlete, 'fan')
    await click('#backHomeFromPause')
    await click('#homeQuick')
    await p.evaluate(() => {
      const { runTeam } = window.courtTest()
      runTeam({ lineup: ['ma', 'fan', 'sukuna', 'dazuo'], level: 0, first: 2 })
      const { localStep, game: g, draw, replay } = window.courtTest()
      for (let i = 0; i < 360 && g.phase !== 'play'; i++) {
        localStep(1 / 60)
        if (i % 10 === 0) draw(1 / 6)
      }
      draw(0.016)
      window.keptTape = replay.tape
    })
    const doubles = await state()
    assert.equal(doubles.phase, 'play')
    await click('#homeButton')
    assert.match(await p.innerText('#homeContinue'), /搭档/)
    await click('#homeContinue')
    assert.deepEqual(await state(), doubles)
    await p.evaluate(() => {
      const { localStep, draw } = window.courtTest()
      localStep(0.05)
      draw(0.05)
    })
    assert.ok((await state()).time > doubles.time)
    assert.ok(await p.evaluate(() => window.keptTape === window.courtTest().replay.tape))
    assert.ok(await p.isVisible('#turnOrder'))
    assert.ok(await p.isHidden('#online'))
    await p.evaluate(() => {
      document.exitPointerLock()
      document.getElementById('homeButton').click()
    })
    await p.evaluate(() => {
      window.courtTest().runTeam({ shared: true, first: 2, lineup: ['fan', 'ma', 'sukuna', 'dazuo'] })
      const { localTable, draw, localStep } = window.courtTest()
      localTable.friend.key('ArrowUp', true, 400)
      localStep(0.016)
      draw(0.016)
      window.second = localTable.friend
    })
    await click('#pause')
    await click('#backHomeFromPause')
    assert.match(await p.innerText('#homeContinue'), /同屏/)
    await click('#homeContinue')
    await paint()
    assert.deepEqual(
      await p.evaluate(() => {
        const { localTable, paused } = window.courtTest()
        return [
          localTable.friend === window.second,
          localTable.friend.player.charging,
          paused,
          localTable.paused,
        ]
      }),
      [true, null, false, false],
    )
    assert.ok(await p.isVisible('#teamMeter'))
    await p.evaluate(() => localStorage.setItem('rally.bindings.v1', JSON.stringify({ KeyM: 'KeyP' })))
    await p.reload()
    assert.ok(await p.isHidden('#homeContinue'))
    if (!mobile) {
      const audio = () => p.textContent('#homeAudio span')
      const old = await audio()
      await p.keyboard.press('p')
      assert.ok(await p.isHidden('#homeMenu'))
      assert.equal(await audio(), old, 'home shortcuts must not trigger remapped in-game actions')
    }
    assert.deepEqual(errors, [])
    console.log(
      mobile ? 'touch' : 'keyboard',
      'BO5 mid-toss, tape, tutorial, new match, doubles mid-flight, reload',
      sizes.length,
    )
    await p.close()
  }
} finally {
  await browser.close()
}
