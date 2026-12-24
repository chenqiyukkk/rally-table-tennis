// Original impact model. A short, irregular contact impulse excites
// the ball shell and either the laminated blade or the heavier tabletop.
// [frequency in Hz, decay in ms, weight]; each group has two strikes.
const modes = [
  [
    [1180, 5.2, 0.33],
    [2440, 3.9, 0.57],
    [3100, 2.6, 0.48],
    [4080, 2.4, 0.27],
  ],
  [
    [970, 6.1, 0.33],
    [1650, 5.2, 0.68],
    [2780, 3.4, 0.49],
    [4160, 1.8, 0.32],
  ],
  [
    [930, 7, 0.41],
    [1760, 4.5, 0.62],
    [3320, 3.3, 0.88],
    [4510, 2, 0.31],
  ],
  [
    [525, 9, 0.24],
    [935, 7.6, 0.52],
    [1250, 7.1, 0.73],
    [2710, 4.3, 0.34],
  ],
]
const rate = 44100
const banks = new WeakMap()

export function synthContact(index) {
  const group = index >> 1
  const table = group === 3
  const signal = new Float32Array(5292)
  let seed = 19539 + index * 997
  const noise = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 2147483648 - 1
  }
  let peak = 0
  const partials = modes[group].map(([freq, decay, amp]) => [
    (2 * Math.PI * freq * (1 + 0.024 * noise())) / rate,
    Math.exp(-1000 / (rate * decay)),
    amp * (0.92 + noise() * 0.15),
    noise() * 0.57,
  ])
  let previous = 0
  for (let i = 0; i < 3100; i++) {
    const n = noise()
    const crack = (n - previous * 0.23) * (table ? 0.68 : 1.23)
    previous = n
    let value = crack * (Math.exp(-i / 83) + 0.22 * Math.exp(-i / 394))
    for (const mode of partials) {
      value += mode[2] * Math.sin(mode[0] * (i + 3 * Math.exp(-i / 57)) + mode[3])
      mode[2] *= mode[1]
    }
    value *= Math.min(1, i / 9)
    signal[i] += value
    signal[i + 638] += 0.126 * value
    signal[i + 1167] -= 0.075 * value
    signal[i + 1849] += 0.038 * value
    peak = Math.max(peak, Math.abs(signal[i]))
  }
  const scale = (table ? 0.63 : 0.95) / peak
  for (let i = 0; i < signal.length; i++) signal[i] *= scale
  return signal
}

export function prepareContacts(ctx) {
  if (banks.has(ctx)) return banks.get(ctx)
  const buffers = Array.from({ length: 8 }, (_, i) => {
    const samples = synthContact(i)
    const buffer = ctx.createBuffer(1, samples.length, rate)
    buffer.copyToChannel(samples, 0)
    return buffer
  })
  const result = { buffers, next: [0, 0, 0, 0], count: 0 }
  banks.set(ctx, result)
  return result
}

export function playContact(ctx, speed, x, far, swing = null) {
  const kit = prepareContacts(ctx)
  const strength = swing
    ? Math.min(1, 0.58 * swing.power + (0.42 * Math.abs(speed)) / 12)
    : Math.min(1, Math.abs(speed) / 4)
  const group = !swing ? 3 : swing.kind != null || strength < 0.36 ? 0 : strength < 0.71 ? 1 : 2
  const src = ctx.createBufferSource()
  const gain = ctx.createGain()
  src.buffer = kit.buffers[group * 2 + kit.next[group]]
  kit.next[group] ^= 1
  // Keep audio variation independent of the game's random sequence.
  src.playbackRate.value = 0.94 + 0.105 * strength + 0.022 * Math.sin(++kit.count * 2.4)
  gain.gain.value = (far ? 0.71 : 1) * (swing ? 0.45 + 0.52 * strength : 0.28 + 0.36 * strength)
  src.connect(gain)
  if (ctx.createStereoPanner) {
    const pan = ctx.createStereoPanner()
    pan.pan.value = Math.max(-0.43, Math.min(0.43, x * 0.31))
    gain.connect(pan).connect(ctx.destination)
  } else gain.connect(ctx.destination)
  src.start()
}
