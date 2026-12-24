// All times in ms. Compare consecutive sends and consecutive arrivals
// separately, so no clock synchronization is needed across machines.
export class NetworkStats {
  buckets = Array.from({ length: 15 }, () => ({}))

  record(key, value, now) {
    if (!Number.isFinite(value) || value < 0) return
    const second = Math.floor(now / 1000)
    const slot = second % this.buckets.length
    if (this.buckets[slot].second !== second) this.buckets[slot] = { second }
    const bucket = this.buckets[slot]
    bucket[key] = Math.max(bucket[key] ?? 0, Math.round(value))
  }

  frame(now) {
    if (this.lastFrame != null) this.record('frame', now - this.lastFrame, now)
    this.lastFrame = now
  }

  snapshot(state, sent, now) {
    // Idle courts deliberately send less frequently. Exclude timeouts,
    // replays and the wait before serving from active packet gaps.
    const active = state.phase === 'play' && !state.timeout && !state.review && state.diveCut == null
    if (active && this.arrived != null) {
      this.record('receive', now - this.arrived, now)
      this.record('send', sent - this.sent, now)
    }
    this.arrived = active ? now : null
    this.sent = sent
  }

  interrupt() {
    this.lastFrame = this.arrived = null
  }

  peaks(now) {
    const second = Math.floor(now / 1000)
    const result = {}
    for (const bucket of this.buckets) {
      if (second - bucket.second >= this.buckets.length) continue
      for (const key of ['rtt', 'send', 'receive', 'frame']) {
        if (bucket[key] != null) result[key] = Math.max(result[key] ?? 0, bucket[key])
      }
    }
    return result
  }
}
