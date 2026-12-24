import { fade, glint, halo, paint } from './gojo-art.js'

// The plate is drawn in 1190 × 670 design units. Separate the foreground
// hand from the face so the two planes can be staged independently on phones.
const art = typeof Image === 'function' ? new Image() : null
if (art) {
  art.decoding = 'async'
  art.src = 'assets/gojo-purple.webp'
}

// Two hinged phalanges rotate about the PIP and DIP joints. Both ends of
// each ink contour share a joint, including on the two frames of overshoot.
// Hand coordinates are at double the plate resolution for the thin nail line.
function indexFinger(c, t) {
  const pinch = fade(t, 0.24, 0.89)
  const snap = fade(t, 1.023, 1.144)
  const relax = fade(t, 1.146, 1.42)
  const a = -0.14 + 0.16 * pinch - 0.115 * snap + 0.033 * relax
  const b = -0.45 + 0.53 * pinch - 0.76 * snap + 0.16 * relax
  const d = -0.11 + 0.21 * pinch - 0.45 * snap + 0.13 * relax
  function rotate(x, y, px, py, angle) {
    return [
      px + (x - px) * Math.cos(angle) - (y - py) * Math.sin(angle),
      py + (x - px) * Math.sin(angle) + (y - py) * Math.cos(angle),
    ]
  }
  const base = (x, y) => rotate(x, y, 286, 428, a)
  const mid = (x, y) => base(...rotate(x, y, 361, 166, b))
  const tip = (x, y) => mid(...rotate(x, y, 510, 119, d))
  const outline = `M89 581 Q93 537 126 494 L${base(298, 140)}
    Q${base(305, 116)} ${mid(329, 113)}
    Q${mid(413, 98)} ${mid(475, 68)}
    Q${mid(505, 52)} ${tip(538, 67)}
    Q${tip(585, 94)} ${tip(623, 108)}
    Q${tip(690, 132)} ${tip(712, 149)}
    Q${tip(711, 199)} ${tip(664, 204)}
    Q${tip(586, 211)} ${mid(512, 176)}
    Q${mid(464, 198)} ${mid(416, 217)}
    Q${base(390, 256)} ${base(335, 369)}
    Q${base(304, 444)} 350 482 L235 497 L163 571 L94 633Z`
  const skin = c.createLinearGradient(...mid(352, 75), ...tip(676, 188))
  skin.addColorStop(0, '#ab72a8')
  skin.addColorStop(0.76, '#bd7bb6')
  skin.addColorStop(1, '#e69cda')
  paint(c, outline, skin)
  c.save()
  c.clip(new Path2D(outline))
  paint(
    c,
    `M65 608 L${base(240, 118)} L${mid(502, 21)} L${tip(748, 109)}
    L${tip(736, 168)} Q${tip(660, 122)} ${tip(615, 116)}
    Q${tip(572, 104)} ${tip(525, 78)}
    L${tip(536, 87)} Q${mid(506, 70)} ${mid(481, 83)}
    Q${mid(415, 122)} ${mid(337, 147)}
    L${base(305, 217)} L${base(322, 153)} L${base(276, 246)} L${base(298, 176)}
    L${base(204, 434)} Q185 521 130 547 L88 583Z`,
    '#fff5ff',
  )
  paint(c, `M${base(330, 374)} L${base(335, 324)} L${mid(380, 245)} L${mid(384, 287)}Z`, '#fff1ff')
  paint(
    c,
    `M${mid(365, 189)} Q${mid(389, 225)} ${mid(430, 208)}
    L${mid(376, 278)} Q${mid(387, 220)} ${mid(365, 189)}
    M${mid(501, 141)} Q${mid(507, 172)} ${mid(532, 184)} L${mid(504, 178)}Z
    M279 400 Q314 458 349 483 Q308 467 279 400`,
    '#613559',
  )
  c.restore()
  paint(
    c,
    `M${tip(606, 201)} Q${tip(685, 195)} ${tip(711, 151)}
    Q${tip(702, 220)} ${tip(606, 201)}`,
    '#fff8ff',
  )
  paint(
    c,
    `M${tip(617, 109)} Q${tip(615, 136)} ${tip(688, 158)}
    Q${tip(705, 161)} ${tip(713, 149)}
    Q${tip(693, 164)} ${tip(637, 134)}
    Q${tip(621, 126)} ${tip(617, 109)}`,
    '#683467',
  )
}

function hand(c, t) {
  // Back of the hand and the three tucked fingers. The thumb is the pivot
  // for the discharge, so the star stays fixed to its pad through recoil.
  c.save()
  c.clip(
    new Path2D(`M45 860 L85 633 Q86 565 99 538 L173 444 L303 420 L338 473
    Q409 406 460 336 Q463 333 470 331 Q548 310 639 259 Q705 222 741 293
    Q752 315 729 403 Q736 432 730 452 L732 577 Q767 572 781 628
    Q785 646 739 739 L718 814 Q713 827 648 860Z`),
  )
  c.drawImage(art, -1340, -480, 2380, 1340)
  c.restore()
  indexFinger(c, t)
  // The folded fingers sit in front of the moving index knuckle.
  c.save()
  c.clip(new Path2D('M93 860 L158 585 Q163 553 240 496 L357 481 L458 516 L405 860Z'))
  c.drawImage(art, -1340, -480, 2380, 1340)
  c.restore()
}

function portrait(c, t) {
  c.save()
  c.clip(new Path2D('M0 0 H1190 V176 L864 212 L783 360 L712 490 L679 670 H0 Z'))
  c.drawImage(art, 0, 0, 1190, 670)
  c.restore()
  const sky = c.createLinearGradient(729, 288, 826, 312)
  sky.addColorStop(0, '#14082a00')
  sky.addColorStop(1, '#14082a')
  c.fillStyle = sky
  c.fillRect(701, -1, 510, 366)
  // Continue the high collar behind the wrist as the hand rises.
  paint(c, 'M788 362 L952 537 L1000 695 L664 695 L696 553 L586 527Z', '#100920')
  paint(c, 'M788 362 L879 454 L786 419 L699 470 L752 433 L593 524 L709 430Z', '#3d1a67')
  paint(c, 'M788 362 L879 454 L788 369 L715 424Z', '#772eb1')
  paint(c, 'M699 470 L785 420 L722 489 L835 448 L727 515 L574 558Z', '#250d49')
  // Inked flyaways move at their roots, with a short gust on release.
  const gust = fade(t, 0, 0.54) + 2.1 * fade(t, 1.02, 1.19)
  for (const [x, y, r, tilt] of [
    [490, 118, 1, 0.17],
    [598, 50, 0.77, -0.2],
    [483, 68, 0.85, 0.36],
    [679, 57, 0.63, -0.72],
  ]) {
    c.save()
    c.translate(x, y)
    c.rotate(tilt + (0.03 + gust * 0.041) * Math.sin(t * 6 + x))
    c.scale(r, r)
    paint(c, 'M0 0 Q-87 91 -77 202 Q-83 104 0 0', '#fdf1ff')
    paint(c, 'M-7 13 Q-86 113 -84 164 Q-77 102 -7 13', '#ad8ddb')
    c.restore()
  }
  const light = fade(t, 0.09, 0.32) * (1 - 0.79 * fade(t, 0.39, 0.83))
  c.save()
  c.globalCompositeOperation = 'lighter'
  c.globalAlpha *= light
  for (const [x, y, r] of [
    [444, 289, 19],
    [630, 236, 13],
  ]) {
    halo(c, x, y, r * 2.6, '#91edffba', '#1fceff56', '#324bff00')
    glint(c, x - 3, y - 5, r * 0.86, '#edffff', 0.47)
  }
  c.restore()
}

// A continuous move from the eyes to the pinch. Keep the two in the same
// frame at all aspect ratios. Return the thumb position in screen space.
export function purpleCel(c, w, h, t) {
  const tall = fade(w / h, 1.58, 0.64)
  const pull = fade(t, 0.045, 0.805)
  const snap = fade(t, 1.028, 1.16)
  const recoil = fade(t, 1.12, 1.43)
  const x = w * (0.834 - 0.11 * tall + 0.11 * (1 - pull) - 0.022 * snap + 0.053 * recoil)
  const y = h * (0.533 + 0.11 * tall + 0.87 * (1 - fade(t, 0.11, 0.79)) - 0.033 * snap + 0.068 * recoil)
  if (!art?.naturalWidth) return { x, y }
  c.save()
  const zoom = 1 + (1.28 - 0.66 * tall) * (1 - pull) + 0.06 * t + 0.081 * snap - 0.055 * recoil
  const scale = Math.max(w / 1190, (h * (1 - 0.26 * tall)) / 670) * zoom
  const left = Math.min(0, w * (0.405 + 0.085 * tall + 0.13 * (1 - pull)) - scale * 530)
  const top = Math.min(0, h * (0.39 - 0.097 * tall + 0.11 * (1 - pull)) - scale * 264)
  c.translate(left, top)
  c.scale(scale, scale)
  portrait(c, t)
  c.restore()
  const edge = Math.min(h, top + scale * 664)
  if (edge < h) {
    const end = c.createLinearGradient(0, edge - 0.18 * h, 0, edge)
    end.addColorStop(0, '#10051f00')
    end.addColorStop(1, '#10051f')
    c.fillStyle = end
    c.fillRect(0, edge - 0.18 * h, w, h - edge + 0.18 * h)
  }
  const size = Math.min((1.31 * w) / 760, (h * (1 - 0.31 * tall)) / 1100) * (1 + 0.103 * snap - 0.05 * recoil)
  c.save()
  c.translate(x, y)
  c.rotate(-0.132 * (1 - pull) + 0.035 * pull - 0.01 * snap + 0.044 * recoil)
  c.scale(size, size)
  c.translate(-704, -254)
  hand(c, t)
  c.restore()
  return { x, y }
}
