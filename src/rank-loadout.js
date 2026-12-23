import { athlete, playableId } from './characters.js'
import { equipmentName, normalizeEquipment } from './equipment.js'
import { playerKey } from './player-profiles.js'

// Local two-window games share a storage area. Identify the seat by its
// confirmed name, never by the most recent login in another tab.
const unsaved = new Map()
function keyFor(mode, name) {
  const id = playerKey(name)
  return id && 'rally.ranked.' + mode + '.' + id
}

export function lastRankedPick(mode, name) {
  const key = keyFor(mode, name)
  if (!key) return
  try {
    const pick = JSON.parse(unsaved.get(key) ?? localStorage.getItem(key))
    if (pick?.athleteId !== playableId(pick?.athleteId) || !pick.equipment) return
    return { athleteId: pick.athleteId, equipment: normalizeEquipment(pick.equipment) }
  } catch {
    // A damaged or unavailable save should leave the menu defaults in place.
  }
}

export function rememberRankedPick(mode, name, { athleteId, equipment }) {
  const key = keyFor(mode, name)
  if (!key || athleteId !== playableId(athleteId) || !equipment) return
  const value = JSON.stringify({ athleteId, equipment: normalizeEquipment(equipment) })
  try {
    localStorage.setItem(key, value)
    unsaved.delete(key)
  } catch {
    unsaved.set(key, value)
  }
}

// The solo form shares a screen with practice. Keep its editable match
// choices separate so restoring a ranked game never changes the home kit.
export function setupSoloPicks(roster, editor, defaults) {
  const $ = id => document.getElementById(id)
  const input = $('rankName')
  let owner, draft, unnamed
  function render() {
    const profile = athlete(draft.athleteId)
    $('rankPortrait').src = 'assets/' + profile.id + '.webp'
    $('rankPlayer').textContent = profile.name
    $('rankKit').textContent = equipmentName(draft.equipment)
    $('rankFront').style.backgroundColor = draft.equipment.forehand.color
    $('rankBack').hidden = !draft.equipment.backhand
    $('rankBack').style.backgroundColor = draft.equipment.backhand?.color ?? ''
  }
  function restore() {
    const next = playerKey(input.value)
    if (owner !== next) {
      owner = next
      draft = lastRankedPick('solo', owner) ?? unnamed
      render()
    }
    return draft
  }
  function edit(change) {
    draft = { ...draft, ...change }
    // Allow selecting a character and racket before entering a nickname.
    if (!owner) unnamed = draft
    render()
  }
  const choose = athleteId => edit({ athleteId })
  input.addEventListener('input', restore)
  $('rankCharacter').onclick = () => roster.open(athlete(draft.athleteId), choose, draft.equipment)
  $('rankEquipment').onclick = () => editor.openPick(
    draft.equipment, equipment => edit({ equipment }), athlete(draft.athleteId), true)
  return {
    open() {
      owner = null
      unnamed = defaults()
      restore()
    },
    choose,
    current: restore,
  }
}
