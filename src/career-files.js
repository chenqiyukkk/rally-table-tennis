import { decodeSeason, encodeSeason } from './career.js'
import { playableId } from './characters.js'
import { normalizeEquipment } from './equipment.js'

export const saveId = 'rally.career.v1'
export const previousId = 'rally.career.previous.v1'
const format = 'RALLY-CAREER'
const limit = 1024 * 1024

// Reconstruct fixtures on both ends. Keep only the documented fields of
// nested objects, even when the original storage came from an older build.
function clean(data) {
  const s = decodeSeason(data)
  const { ratings, floor, configured } = s.build
  s.build = { ratings, floor, configured }
  s.history = s.history.map(({ season, tier, rank, wins, losses, qualifiers, practice }) => ({
    season,
    tier,
    rank,
    wins,
    losses,
    ...(qualifiers === undefined ? {} : { qualifiers }),
    ...(practice === undefined ? {} : { practice }),
  }))
  if (s.checkpoint) {
    const { scores, athleteId, equipment, credits } = s.checkpoint
    s.checkpoint = {
      scores,
      athleteId: playableId(athleteId),
      equipment: normalizeEquipment(equipment),
      credits,
    }
  }
  return s
}

export function careerFile(s) {
  const season = JSON.parse(encodeSeason(clean(encodeSeason(s))))
  return new Blob([JSON.stringify({ format, version: 1, season })], { type: 'application/json' })
}

export async function readCareerFile(file) {
  if (file.size > limit) throw Error('存档文件过大，最多可读取 1 MB')
  try {
    const data = JSON.parse((await file.text()).replace(/^\uFEFF/, ''))
    if (data?.format !== format || data.version !== 1 || !data.season) throw Error()
    return clean(JSON.stringify(data.season))
  } catch {
    throw Error('读不到有效进度，请选择完整的 .rallycareer 生涯存档')
  }
}

function valid(data) {
  try {
    return data ? clean(data) : null
  } catch {
    return null
  }
}
export function previousSeason(storage) {
  try {
    return valid(storage.getItem(previousId))
  } catch {
    return null
  }
}

export function commitSeason(storage, expected, next, replacing = false) {
  if (!valid(next)) return { ok: false }
  let undo,
    rotated = false,
    missedBackup = false
  try {
    if (storage.getItem(saveId) !== expected) return { ok: false, conflict: true }
    if (next === expected) return { ok: true }
    if (valid(expected)) {
      try {
        undo = storage.getItem(previousId)
        storage.setItem(previousId, expected)
        rotated = true
      } catch {
        // Never discard a good save on explicit import or reset. For
        // autosaves, try to keep the latest game even if disk space is low.
        if (replacing) return { ok: false }
        missedBackup = true
      }
    }
    storage.setItem(saveId, next)
    return { ok: true, missedBackup }
  } catch {
    if (rotated) {
      try {
        if (storage.getItem(previousId) === expected) {
          if (undo == null) storage.removeItem(previousId)
          else storage.setItem(previousId, undo)
        }
      } catch {
        /* The current game is still intact. */
      }
    }
    return { ok: false }
  }
}
