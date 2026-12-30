import * as T from 'three'
import { clamp, H, NET, W } from './physics.js'

// A damped travelling wave constrained at both posts and the table seam.
// Evaluate from rest at a supplied age, so seeking never integrates a
// previous frame twice. Simulation and collision have no rendering state.
const columns = 48
const duration = 0.48
const post = W + NET - H

export function makeNet(scene, map, tapeColor) {
  const panel = new T.Mesh(
    new T.PlaneGeometry(2 * post - 0.03, NET - H, columns, 6),
    new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false, side: T.DoubleSide }),
  )
  panel.name = 'NetMesh'
  panel.material.forceSinglePass = true
  panel.position.y = (H + NET) / 2
  const tape = new T.Mesh(
    new T.BoxGeometry(2 * post - 0.043, 0.012, 0.005, columns, 1, 1),
    new T.MeshStandardMaterial({ color: tapeColor, roughness: 0.8 }),
  )
  tape.name = 'NetBinding'
  tape.position.y = NET - 0.006
  scene.add(panel, tape)
  const parts = [panel, tape].map((mesh) => {
    const pos = mesh.geometry.attributes.position
    pos.setUsage(T.DynamicDrawUsage)
    return { mesh, pos, base: pos.array.slice(), half: mesh.geometry.parameters.width / 2 }
  })
  let contact = null,
    age = 0
  function reset() {
    if (!contact) return
    for (const { pos, base } of parts) {
      pos.array.set(base)
      pos.needsUpdate = true
    }
    contact = null
    age = 0
  }
  function seek(hit, seconds) {
    if (!hit || seconds < 0 || seconds >= duration || !Number.isFinite(hit.vz)) return reset()
    contact = hit
    age = seconds
    const grazing = hit.surface === 'clipnet'
    const height = clamp((hit.y - H) / (NET - H), 0.15, 1)
    const peak =
      clamp(0.016 + 0.0026 * Math.abs(hit.vz), 0.016, 0.051) * Math.sign(hit.vz) * (grazing ? 0.59 : 1)
    for (const { mesh, pos, base, half } of parts) {
      for (let i = 0; i < base.length; i += 3) {
        const x = base[i]
        const u = clamp((base[i + 1] + mesh.position.y - H) / (NET - H), 0, 1)
        const d = Math.abs(x - hit.x)
        const time = age - d / 5.8
        const seam = clamp((half - Math.abs(x)) / 0.125, 0, 1) * clamp(u * 3.7, 0, 1)
        const weight = mesh === panel ? Math.exp(-1.95 * Math.abs(u - height)) : 0.98
        const wave = time > 0 ? Math.sin(74 * time) * Math.exp(-12 * time - 4.8 * d) : 0
        const pull = peak * seam * wave * weight
        pos.array[i + 1] = base[i + 1] - Math.abs(pull) * u * (grazing ? 0.23 : 0.1)
        pos.array[i + 2] = base[i + 2] + pull
      }
      pos.needsUpdate = true
    }
  }
  return {
    hit(event) {
      seek(event, 0)
    },
    tick(elapsed) {
      if (contact) seek(contact, age + elapsed)
    },
    seek,
    reset,
  }
}
