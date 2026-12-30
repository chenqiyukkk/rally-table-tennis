import * as T from 'three'
import { visualRadius } from './physics.js'

const settingsKey = 'rally.courtOptions.v1'

export function courtOptions(saved, touch) {
  const out = { assist: true, easyServe: true, ballFocus: touch, calmCamera: false }
  for (const key of Object.keys(out)) if (typeof saved?.[key] === 'boolean') out[key] = saved[key]
  return out
}

export function setupCourtOptions(touch, refresh) {
  let saved
  try {
    saved = JSON.parse(localStorage.getItem(settingsKey))
  } catch {}
  const choices = courtOptions(saved, touch)
  const system = matchMedia('(prefers-reduced-motion: reduce)')
  const calm = document.getElementById('calmCamera')
  function followSystem() {
    calm.checked = system.matches || choices.calmCamera
    calm.disabled = system.matches
    document.getElementById('cameraNote').textContent = system.matches ? '跟随系统设置' : '简化镜头和动效'
  }
  for (const id of Object.keys(choices)) {
    const el = document.getElementById(id)
    el.checked = choices[id]
    el.addEventListener('change', () => {
      choices[id] = el.checked
      try {
        localStorage.setItem(settingsKey, JSON.stringify(choices))
      } catch {}
      refresh(id)
    })
  }
  followSystem()
  system.addEventListener?.('change', () => {
    followSystem()
    refresh('calmCamera')
  })
  return {
    // The media query updates before its change event reaches a paused tab.
    get matches() {
      return system.matches || choices.calmCamera
    },
    get focus() {
      return choices.ballFocus
    },
  }
}

// This billboard changes only the outline around the visible ball. All
// distances in the fragment shader are in CSS pixels, independent of render
// resolution, zoom and display density. Depth testing preserves occlusion.
export function ballFocus(parent) {
  const height = { value: 1 }
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { viewportHeight: height, radius: { value: visualRadius } },
    vertexShader: `
      uniform float viewportHeight;
      uniform float radius;
      varying vec2 offset;
      varying float ballPx;
      void main() {
        vec4 anchor = modelViewMatrix * vec4(0.0,0.0,0.0,1.0);
        float scale = 0.5 * viewportHeight * projectionMatrix[1][1] / max(-anchor.z,0.01);
        ballPx = radius * scale;
        offset = position.xy * max(8.5, ballPx + 5.0);
        anchor.xy += offset / scale;
        gl_Position = projectionMatrix * anchor;
      }
    `,
    fragmentShader: `
      varying vec2 offset;
      varying float ballPx;
      void main() {
        float d = length(offset);
        float mid = max(4.75, ballPx + 1.95);
        float alpha = smoothstep(ballPx - 0.15, ballPx + 0.55, d)
                    * (1.0 - smoothstep(mid + 1.35, mid + 2.3, d))
                    * (1.0 - smoothstep(10.0,16.0,ballPx));
        float ink = smoothstep(0.52,1.04,abs(d-mid));
        vec3 tint = mix(vec3(0.73,1.0,0.06),vec3(0.002,0.009,0.024),ink);
        gl_FragColor = vec4(tint,alpha * 0.96);
        #include <colorspace_fragment>
      }
    `,
  })
  const ring = new T.Mesh(new T.PlaneGeometry(2, 2), material)
  ring.name = 'ball-focus'
  ring.renderOrder = 4
  ring.visible = false
  parent.add(ring)
  return (g, ball, enabled, viewportHeight) => {
    ring.visible =
      enabled &&
      ball.visible &&
      g.phase === 'play' &&
      !g.review &&
      !g.hideServeSpin &&
      g.diveCut == null &&
      !g.spectating
    if (!ring.visible) return
    ring.position.copy(ball.position)
    height.value = viewportHeight
  }
}
