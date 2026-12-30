// Render the actual offline mesh, shaders and skeleton. No game state hooks.
import { chromium } from 'playwright-core'
import { build } from 'esbuild'
import assert from 'node:assert/strict'

const bundle = await build({
  entryPoints: ['tests/poses.js'],
  bundle: true,
  loader: { '.glb': 'binary' },
  write: false,
})
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 856 } })
  page.on('pageerror', (e) => console.error(e))
  await page.setContent(
    '<!doctype html><html lang="zh-CN"><body style="margin:0;background:#101c2c"></body></html>',
  )
  const style = process.argv.includes('--anime') ? 'anime' : process.argv.includes('--cel') ? 'cel' : 'classic'
  const cel = style !== 'classic'
  if (cel) await page.evaluate(mode => { document.documentElement.dataset.renderStyle = mode }, style)
  await page.addScriptTag({ content: bundle.outputFiles[0].text })
  if (cel) await page.waitForSelector('html[data-xiaolan="ready"]', { state: 'attached', timeout: 8000 })
  await page.waitForSelector('html[data-athlete="stick"][data-opponent="stick"]', {
    state: 'attached',
    timeout: 8000,
  })
  const report = await page.evaluate(() => window.verifyAthletes())
  console.log(report)
  assert.equal(report.strikes, 60)
  assert.ok(report.contactError < 0.0001)
  assert.ok(report.wristError < 0.0001)
  assert.ok(report.footError < 0.0001)
  assert.ok(report.maxArmLength < 0.59)
  assert.ok(report.readyError < 0.01)
  const receives = await page.evaluate(() => window.verifySixEyesContact())
  assert.equal(receives.length, 6)
  for (const frame of receives) {
    assert.ok(frame.error < 0.0001 && frame.travel < 0.12 && frame.peak < 0.19, JSON.stringify(frame))
  }
  console.log('Gojo forehand/backhand release, tap and hold. Contact-frame travel (mm)',
    receives.map(f => Math.round(f.travel * 1000)))
  const characters = await page.evaluate(() => window.verifyNewPlayers())
  assert.equal(characters.filter(pose => pose.id === 'striker').length, 4)
  assert.equal(characters.filter(pose => pose.id === 'sukuna').length, 4)
  for (const pose of characters) {
    assert.ok(pose.sukunaParts.every(visible=>visible === (pose.id === 'sukuna')), JSON.stringify(pose))
    for (const part of ['windUniform','windHead','windShoes']) {
      assert.equal(pose[part], pose.id === 'striker', JSON.stringify(pose))
    }
    assert.equal(pose.uniform, pose.id === 'gojo', JSON.stringify(pose))
    assert.equal(pose.boots, pose.id === 'gojo', JSON.stringify(pose))
    if (pose.id === 'gojo') {
      assert.ok(pose.guard.neck < 0.06, JSON.stringify(pose))
      assert.ok(pose.guard.height > 1.52 && pose.guard.height - pose.guard.shoulder > 0.18, JSON.stringify(pose))
    }
    assert.ok(pose.impact < 0.0001 && pose.grip < 0.0001 && pose.shoulder > 0, JSON.stringify(pose))
    if (pose.id === 'gibbon') assert.ok(pose.arm > 0.65, JSON.stringify(pose))
    if (pose.id === 'manong') assert.ok(pose.shoulderRadius > 0.09 && pose.kneeRadius > 0.06)
    if (pose.id === 'ma') assert.ok(pose.shoulderRadius < 0.06 && pose.kneeRadius < 0.05)
  }
  console.log('New player contacts and switching hands:', characters.length)
  const hooks = await page.evaluate(() => window.verifyHookView())
  const captain = hooks.filter(sample => sample.id === 'captain' && sample.conceal)
  console.log('Captain hook overlap by receiver position:', captain.map(({ x, visibleCover, judged }) =>
    [x, visibleCover.toFixed(3), judged.toFixed(3)]))
  assert.equal(captain[0].visibleCover, 1)
  assert.equal(captain.at(-1).visibleCover, 0)
  assert.ok(captain[2].visibleCover > captain[3].visibleCover && captain[3].visibleCover < 0.12)
  for (const sample of hooks) {
    const { u, visibleCover, judged } = sample
    assert.ok(Math.abs(visibleCover - judged) < 0.15, JSON.stringify(sample))
    if (!sample.conceal) assert.equal(visibleCover, 0, JSON.stringify(sample))
    else if (sample.id === 'captain') continue
    else if (u === 0.1) assert.equal(visibleCover, 1, JSON.stringify(sample))
    else assert.ok(Math.abs(visibleCover - 0.5) < 0.15, JSON.stringify(sample))
  }
  console.log('Receiver sightlines through open, half-covered and hidden hooks:', hooks.length)
  const cameras = await page.evaluate(() => window.verifyEmoteCamera())
  assert.equal(cameras.length, 20)
  for (const sample of cameras) {
    assert.ok(sample.error < 0.0001 && sample.rotationError < 0.0001 && sample.cancelled, JSON.stringify(sample))
    if (sample.action === 'spin')
      assert.ok(Math.abs(sample.turn - (sample.id === 'ma' ? 1 : -1) * 2 * Math.PI) < 0.05, JSON.stringify(sample))
    if (sample.action === 'bow') assert.ok(sample.depth < -0.9, JSON.stringify(sample))
  }
  console.log('First-person emotes, head alignment, complete mirrored turns and cancellation:', cameras.length)
  const mobility = await page.evaluate(() => window.verifyMobility())
  for (const sample of mobility) {
    assert.ok(sample.drop > 0.23 && sample.feet < 0.001 && sample.contact < 0.0001, JSON.stringify(sample))
    assert.ok(sample.travel > 0.12 && sample.change > 0.09, JSON.stringify(sample))
  }
  console.log('Crouch, low contact and airborne swings checked:', mobility.length)
  const flicks = await page.evaluate(() => window.verifyFlick())
  assert.equal(flicks.length, 8)
  for (const f of flicks) {
    assert.ok(f.lift > 0.09 && f.lead > 0.19, JSON.stringify(f))
    assert.ok(f.inward > 0.8 && f.tuck > 0.12, JSON.stringify(f))
    assert.ok(f.face > 0.9 && f.brush > 0 && f.outward > 0.28, JSON.stringify(f))
    assert.ok(f.impact < 0.0001 && f.wristError < 0.0001, JSON.stringify(f))
    assert.ok(f.jump < 0.09 && f.turn < 0.29, JSON.stringify(f))
  }
  console.log('Backhand flicks checked:', flicks.length)
  const palms = await page.evaluate(() => window.verifyServePalm())
  assert.equal(palms.length, 216)
  for (const p of palms) {
    assert.ok(p.open && p.continuous && p.error < 0.0001, JSON.stringify(p))
    if (p.stance === 'standing') assert.ok(p.crouch === 0 && p.heldY === 1.13, JSON.stringify(p))
    if (p.stance === 'crouched') assert.ok(p.crouch === 1 && p.heldY < 1.03, JSON.stringify(p))
    if (p.stance === 'rising') assert.ok(p.crouch > 0 && p.crouch < 1 && p.heldY < 1.13, JSON.stringify(p))
  }
  console.log('Ball on open palm at setup and release in both seats and first person:', palms.length)
  const draws = await page.evaluate(() => window.verifyDraw())
  assert.equal(draws.length, 36)
  for (const d of draws) {
    assert.ok(d.drift < 0.001 && d.release < 0.001 && d.wristError < 0.0001, JSON.stringify(d))
    assert.ok(d.turn < 0.3 && d.jump < 0.08 && d.contact < 0.0001, JSON.stringify(d))
    if (d.kind === 2) {
      assert.ok(d.sideOn > 0.92 && d.stagger > 0.68 && d.palmReach > 0.15, JSON.stringify(d))
      if (d.top === 0) assert.ok(d.facing > 0.45 && d.leading > 0, JSON.stringify(d))
    }
    if (d.charge === 1) {
      assert.ok(d.red > 0.5 && d.pinch > 0.4, JSON.stringify(d))
      if (d.kind === 0) assert.ok(d.displacement > 0.25 && d.tip > 0.7)
      else assert.ok(d.displacement > 0.38 && d.tip < -0.6)
    }
  }
  console.log('Charge, release and rubber orientation checked:', draws.length)
  const {runs, dives} = await page.evaluate(() => window.verifyFootwork())
  console.log('Moving serves and dive recovery:', runs.length, dives.length)
  for (const r of runs) {
    assert.ok([...r.planted, ...r.lifted].every(n => n >= 2), JSON.stringify(r))
    assert.ok(r.minSpan > 0.34 && r.jump < 0.16 && r.settled < 0.001, JSON.stringify(r))
  }
  for (const d of dives) {
    // Gibbon starts higher and has longer arms. Waixie's guard is lower.
    const long = d.id === 'gibbon'
    const guard = d.id === 'waixie' ? 0.65 : long ? 0.79 : 0.69
    assert.ok(d.landingAngle > 0.22 && d.exitAngle > d.landingAngle + 0.2 && d.palmSlip < 0.001, JSON.stringify(d))
    assert.ok(Math.abs(d.turn - 2 * Math.PI) < 0.001 && d.slip < 0.001 && d.low < 0.4, JSON.stringify(d))
    assert.ok(d.brace >= (long ? 13 : 14) && d.height > guard && d.minGap > 0.44, JSON.stringify(d))
    assert.ok(d.contact < 0.0001 && d.maxJump < 0.095 && d.armReach < (long ? 0.7 : 0.61), JSON.stringify(d))
  }
  if (process.env.CAPTURE) await page.screenshot({ path: 'assets/stroke-preview.jpg', quality: 94 })
  const serves = await page.evaluate(() => window.verifyServes())
  console.log('Serve combinations checked:', serves.length)
  assert.equal(serves.length, 56)
  if (process.env.CAPTURE)
    await page.screenshot({ path: 'assets/serve-preview.jpg', fullPage: true, quality: 92 })
  const peak = (name) => Math.max(...serves.map((r) => r[name])).toFixed(1)
  console.log(
    'Maximum mm per 10 ms (free elbow / wrist / knee / hip)',
    ...['freeElbow', 'freeWrist', 'knee', 'hipJump'].map(peak),
  )
  for (const r of serves) {
    if (r.kind === 2 && r.hand === 1) {
      assert.ok(r.drop > 0.07 && r.trail > 0.14, JSON.stringify(r))
      assert.ok(r.elbowHeight > 0.015 && r.coil < -0.1 && r.arc > 0.12, JSON.stringify(r))
      assert.ok(r.lean > 33 && r.lean < 59, JSON.stringify(r))
      assert.ok(r.inward > 0.15 && r.forward > 0.34 && r.headToWrist > 0.22, JSON.stringify(r))
    }
    assert.ok(r.freeElbow < 55 && r.freeWrist < 42 && r.knee < 56 && r.hipJump < 35, JSON.stringify(r))
    if (r.kind === 2)
      assert.ok(r.hidden ? r.front > 0.12 && r.headGap < 0.05 : r.headGap > 0.15, JSON.stringify(r))
    if (r.kind === 0 || r.kind === 2) assert.ok(r.transfer > 0.042, JSON.stringify(r))
    if (r.kind === 0) assert.ok(r.sideways > 0.99 && r.returned > 0.9, JSON.stringify(r))
    assert.ok(r.contact < 0.0001)
    assert.ok(r.bend < 90 && r.jump < 90 && r.length < 580, JSON.stringify(r))
    assert.ok(r.top < 0 ? r.normalY > 0.85 : r.normalY < -0.19)
  }
} finally {
  await browser.close()
}
