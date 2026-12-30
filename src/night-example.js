// A file: page cannot fetch a sibling binary on all supported browsers.
// Load the bundled, fixed example as a classic script only on request.
// User-selected .rally files always follow the binary MatchTape.open path.
export function exampleAvailable() {
  // All distributions ship the same example. Only download it on request.
  return typeof DecompressionStream === 'function'
}

export async function exampleFile() {
  const encoded = await new Promise((resolve, reject) => {
    const tag = document.createElement('script')
    const timeout = setTimeout(() => finish(false), 12000)
    function finish(ok) {
      clearTimeout(timeout)
      tag.onload = tag.onerror = null
      tag.remove()
      if (ok && typeof tag.replayGzip === 'string') resolve(tag.replayGzip)
      else reject(new Error('Demo replay unavailable'))
    }
    tag.onload = () => finish(true)
    tag.onerror = () => finish(false)
    tag.src = 'assets/night-match.js'
    document.head.append(tag)
  })
  const raw = atob(encoded)
  const bytes = Uint8Array.from(raw, (c) => c.charCodeAt(0))
  const decoded = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))
  return new Response(decoded).blob()
}
