import { Muxer, StreamTarget } from 'mp4-muxer'

const fps = 24
const frameTime = (i) => Math.round((i * 1e6) / fps)
const byteLimit = 128 * 1024 * 1024
const tooLarge = '录像较大，请改为保存轻量回放。'
const unsupported = '当前浏览器无法导出视频，请改为保存轻量回放。'
const interrupted = '录制中断，请保持页面在前台并重试。'
class ExportError extends Error {}

function cancelled() {
  return new DOMException('已取消视频导出', 'AbortError')
}

// A hardware encoder can stall while a device is locked or another tab
// takes over its resources. Allow cancellation even during a native flush.
async function bounded(operation, signal) {
  let timeout, abort
  const stop = new Promise((_, reject) => {
    abort = () => reject(cancelled())
    if (signal?.aborted) return abort()
    signal?.addEventListener('abort', abort, { once: true })
    timeout = setTimeout(() => reject(new Error('视频编码超时')), 15000)
  })
  try {
    return await Promise.race([operation, stop])
  } finally {
    clearTimeout(timeout)
    signal?.removeEventListener('abort', abort)
  }
}

// Keep encoded blocks in Blob storage rather than growing (and copying)
// a single large ArrayBuffer. The muxer backfills the MP4 header at the end.
function mp4Output(width, height, frames) {
  const parts = []
  let size = 0,
    payload = 0
  const target = new StreamTarget({
    onData(data, offset) {
      const end = offset + data.byteLength
      if (end > byteLimit) throw new ExportError(tooLarge)
      const block = new Blob([data])
      if (offset < size) {
        const prior = new Blob(parts)
        parts.length = 0
        parts.push(prior.slice(0, offset), block, prior.slice(end))
      } else {
        if (offset > size) parts.push(new Uint8Array(offset - size))
        parts.push(block)
      }
      size = Math.max(size, end)
    },
  })
  const muxer = new Muxer({
    target,
    video: { codec: 'avc', width, height, frameRate: fps },
    fastStart: { expectedVideoChunks: frames },
  })
  return {
    add(chunk, meta) {
      payload += chunk.byteLength
      if (payload > byteLimit) throw new ExportError(tooLarge)
      const bytes = new Uint8Array(chunk.byteLength)
      chunk.copyTo(bytes)
      muxer.addVideoChunkRaw(bytes, chunk.type, chunk.timestamp, chunk.duration ?? frameTime(1), meta)
    },
    finish() {
      muxer.finalize()
      return new Blob(parts, { type: 'video/mp4' })
    },
  }
}

async function offline({ canvas, render, duration, signal, progress }, bitrate) {
  const { width, height } = canvas
  const config = {
    codec: 'avc1.42E01F',
    avc: { format: 'avc' },
    width,
    height,
    bitrate,
    framerate: fps,
    latencyMode: 'quality',
  }
  const support = await bounded(VideoEncoder.isConfigSupported(config), signal)
  if (signal?.aborted) throw cancelled()
  if (!support.supported) return null
  const frames = Math.ceil(duration * fps)
  const mp4 = mp4Output(width, height, frames)
  let failure,
    encoded = 0
  const encoder = new VideoEncoder({
    error(error) {
      failure ??= error
    },
    output(chunk, meta) {
      if (failure || signal?.aborted) return
      try {
        mp4.add(chunk, meta)
        encoded++
      } catch (error) {
        failure = error
      }
    },
  })
  function check() {
    if (signal?.aborted) throw cancelled()
    if (failure) throw failure
  }
  try {
    encoder.configure(config)
    let lastYield = performance.now()
    for (let i = 0; i < frames; i++) {
      check()
      // Feed only a few raw frames at once. Periodic flushes also bound
      // browser-internal work that no longer counts toward encodeQueueSize.
      if (encoder.encodeQueueSize >= 5 || i - encoded >= 48) {
        await bounded(encoder.flush(), signal)
        check()
      }
      render(i / fps)
      check()
      const timestamp = frameTime(i)
      const frame = new VideoFrame(canvas, { timestamp, duration: frameTime(i + 1) - timestamp })
      try {
        encoder.encode(frame, { keyFrame: i % (fps * 2) === 0 })
      } finally {
        frame.close()
      }
      if (performance.now() - lastYield >= 16 || i % 24 === 23) {
        progress(((i + 1) / frames) * 0.99)
        await new Promise((resolve) => setTimeout(resolve, 0))
        lastYield = performance.now()
      }
    }
    check()
    await bounded(encoder.flush(), signal)
    check()
    if (encoded !== frames) throw new Error('视频帧不完整')
    return mp4.finish()
  } finally {
    if (encoder.state !== 'closed') encoder.close()
  }
}

function startRecorder(stream, bitrate) {
  for (const mimeType of [
    'video/mp4;codecs=avc1.42E01F',
    'video/mp4',
    'video/webm;codecs=vp8',
    'video/webm',
  ]) {
    try {
      if (MediaRecorder.isTypeSupported && !MediaRecorder.isTypeSupported(mimeType)) continue
      const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: bitrate })
      recorder.start(1000)
      return recorder
    } catch {
      /* Some devices can play MP4 but only record WebM. */
    }
  }
  throw new ExportError(unsupported)
}

// MediaRecorder uses the wall clock. Sample the current position rather
// than queueing overdue frames after a long paint on a slower device.
async function realtime({ canvas, render, duration, signal, progress }, bitrate) {
  const doc = globalThis.document
  if (doc?.hidden) throw new ExportError(interrupted)
  const stream = canvas.captureStream(fps)
  const parts = []
  let recorder,
    timer,
    abort,
    hidden,
    size = 0
  try {
    recorder = startRecorder(stream, bitrate)
    await new Promise((resolve, reject) => {
      const start = performance.now()
      const fail = () => reject(new ExportError(interrupted))
      let stopping = false
      abort = () => reject(cancelled())
      hidden = () => {
        if (doc.hidden) fail()
      }
      signal?.addEventListener('abort', abort, { once: true })
      doc?.addEventListener('visibilitychange', hidden)
      recorder.onerror = fail
      recorder.ondataavailable = ({ data }) => {
        size += data.size
        if (size > byteLimit) reject(new ExportError(tooLarge))
        else if (data.size) parts.push(data)
      }
      recorder.onstop = () => (stopping && size ? resolve() : fail())
      function tick() {
        try {
          if (signal?.aborted) return abort()
          if (stopping) {
            recorder.stop()
            timer = setTimeout(fail, 10000)
            return
          }
          const time = Math.min(duration, (performance.now() - start) / 1000)
          render(time)
          progress((time / duration) * 0.99)
          stopping = time >= duration
          // Leave the last frame on the canvas for one capture interval.
          const next = stopping ? time + 1 / fps : (Math.floor(time * fps) + 1) / fps
          timer = setTimeout(tick, Math.max(1, start + next * 1000 - performance.now()))
        } catch (error) {
          reject(error)
        }
      }
      tick()
    })
    const type = (parts[0].type || recorder.mimeType).split(';')[0]
    return new Blob(parts, { type })
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', abort)
    doc?.removeEventListener('visibilitychange', hidden)
    try {
      if (recorder) {
        recorder.ondataavailable = recorder.onstop = recorder.onerror = null
        if (recorder.state !== 'inactive') recorder.stop()
      }
    } finally {
      for (const track of stream.getTracks()) track.stop()
    }
  }
}

export async function encodeVideo({ canvas, render, duration, signal, progress = () => {} }) {
  if (signal?.aborted) throw cancelled()
  if (!Number.isFinite(duration) || duration <= 0) throw new ExportError('这场对局还没有可导出的画面。')
  const { width, height } = canvas
  if (!(width > 0 && height > 0 && width <= 1280 && height <= 720))
    throw new ExportError('录像画面尺寸不支持。')
  // Leave room for the container and variable-size keyframes on long matches.
  const bitrate = Math.min(2400000, Math.floor((byteLimit * 6) / duration))
  if (bitrate < 360000) throw new ExportError(tooLarge)
  const job = {
    canvas,
    duration,
    signal,
    progress,
    render(time) {
      // A failed replay render cannot be fixed by switching video codecs.
      try {
        render(time)
      } catch {
        throw new ExportError('无法绘制录像画面，请改为保存轻量回放。')
      }
    },
  }
  let blob
  progress(0)
  if (globalThis.VideoEncoder?.isConfigSupported && globalThis.VideoFrame) {
    try {
      blob = await offline(job, bitrate)
    } catch (error) {
      if (signal?.aborted) throw cancelled()
      if (error instanceof ExportError) throw error
      // Capability probes cannot guarantee that a hardware encoder is free.
    }
  }
  if (signal?.aborted) throw cancelled()
  if (!blob && globalThis.MediaRecorder && canvas.captureStream) {
    try {
      blob = await realtime(job, bitrate)
    } catch (error) {
      if (signal?.aborted) throw cancelled()
      if (error instanceof ExportError) throw error
    }
  }
  if (!blob?.size) throw new ExportError(unsupported)
  progress(1)
  return blob
}
