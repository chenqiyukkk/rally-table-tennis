// Offline play cannot fetch WAVs from file://. Copy only approved Sound clips,
// with no original takes, voice data or review metadata in the client.
import { readFileSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'

const groups = {
  toss: 2,
  touch: 2,
  block: 2,
  flick: 2,
  drive: 3,
  loop: 3,
  smash: 2,
  power: 2,
  brush: 2,
  table: 5,
  edge: 2,
  floor: 3,
  swing: 3,
  feed: 2,
}
const names = [
  ...Object.entries(groups).flatMap(([key, count]) =>
    Array.from({ length: count }, (_, i) => key + '.' + (i + 1)),
  ),
  'serve.fh',
  'serve.bh',
  'serve.hook',
  'serve.axe',
  'net.tick',
  'net.tape',
  'net.stop',
  'net.rattle',
  'score.up',
  'score.down',
  'score.game',
  'ref.flip',
  'ref.clear',
  'ui.select',
  'manong.critical',
  'manong.swap',
  'chop.scrape',
]
names.push(
  'ui.tap',
  'ui.back',
  'ui.swipe',
  'ui.lock',
  'hall.enter',
  'hall.ready',
  'hall.pair',
  'hall.watch',
  'hall.notify',
  'feed.start',
)
const clips = {}
for (const key of names) {
  const wav = readFileSync(new URL('../audio-review/clips/' + key + '.wav', import.meta.url))
  assert.equal(wav.toString('ascii', 8, 16), 'WAVEfmt ', key)
  assert.equal(wav.readUInt32LE(16), 16, key)
  assert.equal(wav.readUInt16LE(20), 1, key)
  assert.equal(wav.readUInt16LE(22), 1, key)
  assert.equal(wav.readUInt32LE(24), 32000, key)
  assert.equal(wav.readUInt16LE(34), 16, key)
  assert.equal(wav.toString('ascii', 36, 40), 'data', key)
  assert.equal(wav.readUInt32LE(40), wav.length - 44, key)
  clips[key] = wav.toString('base64', 44)
}
const data = JSON.stringify(clips, null, 1) + '\n'
writeFileSync(new URL('../assets/court-bank.json', import.meta.url), data)
console.log(names.length, 'court clips,', data.length, 'bytes')

// Keep the immediate attack bank lossless. Longer cues decode on the first
// gesture, in small batches. No runtime fetch, including file:// and LAN play.
const manifest = JSON.parse(readFileSync(new URL('../audio-review/manifest.json', import.meta.url)))
const dir = new URL('../audio-review/live/encoded/', import.meta.url)
mkdirSync(dir, { recursive: true })
const extended = {}
for (const [key, info] of Object.entries({ ...manifest.clips, ...manifest.existing })) {
  if (clips[key] || key === 'curse.break' || key === 'fire.burst' || /^(?:wind|striker|combo)\./.test(key))
    continue
  const original = new URL('../audio-review/' + info.file, import.meta.url)
  const mp3 = new URL(key + '.mp3', dir)
  if (manifest.clips[key])
    execFileSync(
      'ffmpeg',
      [
        '-v',
        'error',
        '-y',
        '-i',
        fileURLToPath(original),
        '-map_metadata',
        '-1',
        '-c:a',
        'libmp3lame',
        '-b:a',
        '96k',
        fileURLToPath(mp3),
      ],
      { windowsHide: true },
    )
  extended[key] = readFileSync(manifest.clips[key] ? mp3 : original).toString('base64')
}
const second = JSON.stringify(extended)
writeFileSync(new URL('../assets/court-extra.json', import.meta.url), second)
console.log(Object.keys(extended).length, 'extra clips,', second.length, 'bytes')
