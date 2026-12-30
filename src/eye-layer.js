// The passive ring follows the ball. Keep its footprint even while the
// overlay is hidden, since hiding a canvas leaves its backing pixels intact.
export function createEyeLayer() {
  let scale = 0, full = false, previousFrame = null
  let left = 0, top = 0, width = 0, height = 0
  return {
    begin(c, pixelRatio, passive, frame) {
      // Erase in backing pixels, even if the projection scale has changed.
      // Other techniques can fill the viewport and need one full erase
      // when control returns to the ring.
      c.setTransform(1, 0, 0, 1, 0, 0)
      // Multiple repaints before presentation can queue thousands of paths
      // on an accelerated canvas. A full clear lets it discard the previous
      // drawing. Keep the small erase on ordinary successive display frames.
      const repeated = frame != null && frame === previousFrame
      previousFrame = frame
      if (!passive || full || (width && repeated)) c.clearRect(0, 0, c.canvas.width, c.canvas.height)
      else if (width) c.clearRect(left, top, width, height)
      width = 0
      full = !passive
      scale = passive ? pixelRatio : 0
      c.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0)
    },
    track(x, y, radius) {
      if (!scale) return
      // sixEyes draws a horizontal glint of radius 7r and a halo of 5r.
      // Include antialiased edges in the previous frame's clear rectangle.
      left = Math.floor((x - 7 * radius) * scale) - 2
      top = Math.floor((y - 5 * radius) * scale) - 2
      width = Math.ceil((x + 7 * radius) * scale) + 2 - left
      height = Math.ceil((y + 5 * radius) * scale) + 2 - top
    },
  }
}
