// Portraits made with tools/portraits.mjs --anime or --cel. Preserve the original
// posters for special costumes, old announcements and the classic renderer.
export const paintedPlayers = [
  'ma',
  'fan',
  'captain',
  'waixie',
  'heart',
  'xiaozhan',
  'gibbon',
  'dazuo',
  'liuge',
  'manong',
]

export function cardArt(id, poster = false) {
  const style = globalThis.document?.documentElement?.dataset?.renderStyle
  const painted = (style === 'cel' || style === 'anime') && paintedPlayers.includes(id)
  return 'assets/' + (painted ? style + '-' : '') + id + (poster ? '-shot.webp' : '.webp')
}

export function setCard(image, id, poster = false) {
  const src = cardArt(id, poster)
  image.dataset.cardArt = id
  if (poster) image.dataset.cardPoster = 'true'
  if (image.getAttribute('src') !== src) image.src = src
}

export function repaintCards() {
  setCard(document.querySelector('.red-shot'), 'fan', true)
  for (const image of document.querySelectorAll('img[data-card-art]'))
    setCard(image, image.dataset.cardArt, !!image.dataset.cardPoster)
}
