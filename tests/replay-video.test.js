import test from 'node:test'
import assert from 'node:assert/strict'
import { encodeVideo } from '../src/replay-video.js'

function install(t, globals) {
  for (const [key, value] of Object.entries(globals)) {
    const old = Object.getOwnPropertyDescriptor(globalThis, key)
    Object.defineProperty(globalThis, key, { configurable: true, value })
    t.after(() => (old ? Object.defineProperty(globalThis, key, old) : delete globalThis[key]))
  }
}

const canvas = { width: 960, height: 540 }
const job = { canvas, render() {}, duration: 1 }

test('offline replay uses a bounded queue, exact 24 fps and a seekable MP4 with no audio track', async (t) => {
  const frames = [],
    progress = [],
    times = []
  let highWater = 0,
    closed = false
  class VideoFrame {
    constructor(source, timing) {
      assert.equal(source, canvas)
      Object.assign(this, timing)
    }
    close() {
      this.closed = true
    }
  }
  class VideoEncoder {
    static async isConfigSupported(config) {
      return { supported: config.codec.startsWith('avc1') && config.avc.format === 'avc' }
    }
    constructor({ output }) {
      this.output = output
    }
    configure({ framerate }) {
      assert.equal(framerate, 24)
    }
    encodeQueueSize = 0
    encode(frame, options) {
      frames.push({ frame, key: options.keyFrame })
      highWater = Math.max(highWater, ++this.encodeQueueSize)
    }
    async flush() {
      while (this.encodeQueueSize) {
        const index = frames.length - this.encodeQueueSize--
        const { frame, key } = frames[index]
        this.output(
          {
            timestamp: frame.timestamp,
            duration: frame.duration,
            type: key ? 'key' : 'delta',
            byteLength: 5,
            copyTo: (data) => data.set([0, 0, 0, 1, index]),
          },
          index ? {} : { decoderConfig: { description: Uint8Array.of(1, 66, 0, 31) } },
        )
      }
    }
    close() {
      closed = true
    }
  }
  install(t, { VideoEncoder, VideoFrame })
  const blob = await encodeVideo({
    canvas,
    duration: 2.25,
    render: (s) => times.push(s),
    progress: (p) => progress.push(p),
  })
  assert.equal(blob.type, 'video/mp4')
  assert.equal(frames.length, 54)
  assert.ok(closed && highWater <= 5)
  assert.deepEqual(
    times,
    frames.map((_, i) => i / 24),
  )
  for (const [i, { frame, key }] of frames.entries()) {
    assert.equal(frame.timestamp, Math.round((i * 1e6) / 24))
    assert.equal(frame.timestamp + frame.duration, Math.round(((i + 1) * 1e6) / 24))
    assert.equal(key, i % 48 === 0)
    assert.ok(frame.closed)
  }
  assert.equal(progress[0], 0)
  assert.equal(progress.at(-1), 1)
  assert.ok(progress.every((value, i) => i === 0 || value >= progress[i - 1]))
  const bytes = Buffer.from(await blob.arrayBuffer())
  const boxes = []
  for (let offset = 0; offset < bytes.length; ) {
    const size = bytes.readUInt32BE(offset)
    assert.ok(size >= 8 && offset + size <= bytes.length)
    boxes.push(bytes.toString('ascii', offset + 4, offset + 8))
    offset += size
  }
  assert.deepEqual(boxes, ['ftyp', 'moov', 'free', 'mdat'])
  assert.ok(bytes.includes('avc1') && !bytes.includes('soun'))
  assert.equal(bytes.at(-1), 53)
})

test('abort interrupts a stalled hardware flush and never starts a fallback recording', async (t) => {
  const abort = new AbortController()
  let closed = false,
    released = 0
  class VideoEncoder {
    static async isConfigSupported() {
      return { supported: true }
    }
    configure() {}
    encode() {}
    flush() {
      setTimeout(() => abort.abort(), 0)
      return new Promise(() => {})
    }
    close() {
      closed = true
    }
  }
  class VideoFrame {
    close() {
      released++
    }
  }
  install(t, { VideoEncoder, VideoFrame })
  await assert.rejects(encodeVideo({ ...job, duration: 0.1, signal: abort.signal }), { name: 'AbortError' })
  assert.equal(released, 3)
  assert.ok(closed)
})

test('real-time WebM fallback closes the stream after success or cancellation', async (t) => {
  let stopped = 0,
    tracksClosed = 0
  class MediaRecorder {
    static isTypeSupported(type) {
      return type === 'video/webm'
    }
    constructor(stream, { mimeType }) {
      this.mimeType = mimeType
    }
    start() {
      this.state = 'recording'
    }
    stop() {
      stopped++
      this.state = 'inactive'
      this.ondataavailable?.({ data: new Blob(['sample'], { type: 'video/webm;codecs=vp8' }) })
      this.onstop?.()
    }
  }
  install(t, { VideoEncoder: undefined, MediaRecorder })
  const source = {
    ...canvas,
    captureStream: () => ({ getTracks: () => [{ stop: () => tracksClosed++ }] }),
  }
  const blob = await encodeVideo({ ...job, canvas: source, duration: 0.01 })
  assert.equal(blob.type, 'video/webm')
  assert.equal(await blob.text(), 'sample')
  const abort = new AbortController()
  await assert.rejects(
    encodeVideo({
      canvas: source,
      duration: 5,
      signal: abort.signal,
      render: () => abort.abort(),
    }),
    { name: 'AbortError' },
  )
  assert.equal(stopped, 2)
  assert.equal(tracksClosed, 2)
})

test('invalid time, excessive size and missing codecs fail before any frames are rendered', async (t) => {
  install(t, { VideoEncoder: undefined, MediaRecorder: undefined })
  const input = { ...job, render: () => assert.fail('unexpected frame') }
  await assert.rejects(encodeVideo({ ...input, duration: NaN }), /没有可导出/)
  await assert.rejects(encodeVideo({ ...input, duration: 1e7 }), /较大/)
  await assert.rejects(encodeVideo({ ...input, canvas: { width: 9000, height: 9000 } }), /尺寸/)
  await assert.rejects(encodeVideo(input), /浏览器/)
})
