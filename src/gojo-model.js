import { updateClothNormals } from './cloth-normals.js'
import { sealHand } from './gojo-hand.js'
import * as T from 'three'
import { mesh, texture } from './arena.js'
import { combine } from './details.js'
import { headGeometry } from './gojo-head.js'

const vec = (...xyz) => new T.Vector3(...xyz)
const up = vec(0, 1, 0)
const tau = Math.PI * 2
const smooth = T.MathUtils.smoothstep
const { sin, cos } = Math
const ink = 0x100f22
const palette = { blue: 0x258cff, red: 0xff214a, domain: 0x41eaff, portrait: 0x69ceff }

// Cel shading keeps the face readable under both stadium lights and the near-black
// backgrounds of the technique cut-ins. The edge light follows the active spell.
function cel(part = 'hand') {
  return new T.ShaderMaterial({
    vertexColors: true,
    defines: { [part.toUpperCase()]: 1 },
    uniforms: {
      tint: { value: new T.Color(0x74d7ff) },
      power: { value: 0 },
      clock: { value: 0 },
    },
    vertexShader: `
      uniform float clock, power;
      varying vec3 vNormal, vColor, view;
      varying vec2 paint;
      void main() {
        vec3 pos = position;
        paint = uv;
        #ifdef HEAD
        float bend = smoothstep(.088,.23,pos.y);
        pos.x += bend * (.004 + power * .004) * sin(3.7*clock + pos.z * 18.);
        pos.z += bend * (.007 * cos(clock*2.6+pos.x*14.) + .012*power);
        #endif
        vColor = color;
        vNormal = normalMatrix * normal;
        vec4 p = modelViewMatrix * vec4(pos,1.);
        view = isOrthographic ? vec3(0.,0.,1.) : -p.xyz;
        gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: `
      varying vec3 vNormal, vColor, view;
      varying vec2 paint;
      uniform vec3 tint;
      uniform float power;

      #ifdef CLOTH
      // Signed distance from a fold in garment space. A tapered highlight
      // meets a narrower ink shadow and stays on the fabric as joints move.
      float crease(float d, float width, float aa) {
        float ridge = smoothstep(-width-aa,-width+aa,d) - smoothstep(-aa,aa,d);
        float shadow = smoothstep(-aa,aa,d) - smoothstep(width*.5-aa,width*.5+aa,d);
        return ridge - .76*shadow;
      }
      #endif
      void main() {
        vec3 n = normalize(vNormal) * (gl_FrontFacing ? 1. : -1.);
        float edge = max(0., dot(n,normalize(view)));
        float key = dot(n, vec3(.48,.74,.47));
        float lit = smoothstep(.045,.082,key);
        vec3 outColor = vColor * mix(vec3(.61,.49,.53),vec3(1.,.98,.99),lit);
        #ifdef HEAD
        // UV.x marks the painted surface, UV.y stores local pigment value.
        if (paint.x > 3.5) {
          float v = paint.y * .75 + .2 * key;
          vec3 frost = mix(vec3(.29,.34,.53),vec3(.66,.73,.91),smoothstep(.09,.33,v));
          outColor = mix(frost,vec3(.982,.989,1.),smoothstep(.36,.45,v));
          outColor += .04*smoothstep(.70,.80,v);
        } else if (paint.x > 2.5) {
          float sheen = smoothstep(.49,.87,paint.y) * (.47+.53*smoothstep(-.25,.62,key));
          outColor = vec3(.002,.002,.006) + vec3(.033,.029,.057)*sheen;
          outColor += vec3(.009,.009,.018)*paint.y;
        } else if (paint.x > 1.5) {
          outColor = vColor * mix(vec3(.61,.51,.60),vec3(.99,.98,.97),smoothstep(-.08,-.04,key));
          outColor.gb *= paint.y;
        }
        #endif
        #ifdef CLOTH
        float x = paint.x, y = paint.y, a = abs(x);
        float aa = clamp(fwidth(y)*.72,.002,.085);
        float fold = 0.;
        if (y < 2.) {
          float arc = abs(x+.17)*.55 + x*x*.45;
          fold += crease(y-.83-.225*arc+.052*x,.037*max(0.,1.-1.25*arc),aa)*.79;
          fold += crease(y-.69-.19*a*a-.12*x,.049*max(0.,1.-abs(x-.35)*1.6),aa)*.54;
          fold += crease(y-.216-.165*arc+.106*x,.062*max(0.,1.-abs(x+.28)*1.36),aa)*.74;
          fold += crease(y-.124+.10*x-.05*x*x,.034*max(0.,1.-abs(x-.25)*1.32),aa)*.69;
          fold += crease(y-.18-.75*a+.23*x,.033*max(0.,1.-abs(x+.4)*2.3),aa)*.46;
        } else if (y < 5.) {
          fold = crease(y-3.19-.31*a*a+.11*x,.1*(1.-a),aa)*.84;
        } else {
          y -= 5.;
          fold = crease(y-.865-.17*x,.078*(1.-a),aa)*.67
               + crease(y-1.065+.12*x,.063*(1.-a),aa)*.45
               + crease(y-1.71-.19*x,.08*(1.-a),aa)*.63;
        }
        float band = .36 + .52*lit + .44*smoothstep(.72,.75,key);
        outColor = vColor * max(.13,band+min(fold,0.));
        outColor += vec3(.067,.049,.114)*max(fold,0.)*(.34+.66*lit);
        #endif
        outColor += tint * (.031 + .23*power) * pow(1.-edge,2.65);
        outColor += tint * (.055 + .45*power) * (1.-smoothstep(.12,.16,edge)) * (.66+n.y*.34);
        outColor *= .12 + .88*smoothstep(.02,.088,edge);
        gl_FragColor = vec4(outColor, 1.);
        #include <colorspace_fragment>
      }`,
  })
}

// Stacked closed contours. Keep their winding and seam continuous around every joint.
function contours(rows, n) {
  const geo = new T.BufferGeometry(),
    index = []
  const count = rows * n
  geo.setAttribute('position', new T.BufferAttribute(new Float32Array(count * 3), 3))
  geo.setAttribute('uv', new T.BufferAttribute(new Float32Array(count * 2), 2))
  for (let k = 0; k < count - n; k++) {
    const next = (k + 1) % n ? k + 1 : k + 1 - n
    index.push(k, k + n, next, next, k + n, next + n)
  }
  geo.setIndex(index)
  return geo
}

let flareMap
function spark(root, color) {
  flareMap ??= texture(128, 128, (c) => {
    const g = c.createRadialGradient(64, 64, 0, 64, 64, 64)
    for (const [p, alpha] of [
      [0, 1],
      [0.09, 0.96],
      [0.21, 0.48],
      [0.44, 0.14],
      [1, 0],
    ])
      g.addColorStop(p, 'rgba(255,255,255,' + alpha + ')')
    c.fillStyle = g
    c.fillRect(0, 0, 128, 128)
  })
  const s = new T.Sprite(
    new T.SpriteMaterial({
      map: flareMap,
      color,
      blending: T.AdditiveBlending,
      transparent: true,
      depthWrite: false,
    }),
  )
  root.add(s)
  return s
}

export function gojoPortrait() {
  const head = new T.Group()
  const face = mesh(headGeometry(), cel('head'), head)
  face.scale.setScalar(0.94)
  head.animate = (t, power, color) => {
    const { uniforms } = face.material
    uniforms.clock.value = t
    uniforms.power.value = power
    uniforms.tint.value.copy(color)
  }
  return head
}

// Use the free hand for quick casts. Only the portrait and already dead
// points take control of the stance, so a live stroke always meets the ball.
export function gojoPose(cast, t) {
  if (!cast) return null
  const { kind, age, duration } = cast
  const portrait = kind === 'portrait'
  if (!portrait && kind !== 'domain') return null
  const w = portrait ? 1 : smooth(age, 0, 0.47) * (1 - smooth(age, duration - 0.45, duration))
  const lift = portrait ? 1 : smooth(age, 0.06, 0.68)
  const breath = sin(2.9 * t)
  return {
    weight: w,
    shift: 0.009 * breath + (portrait ? 0.066 : 0),
    narrowStance: portrait,
    lean: portrait ? -0.018 : -0.041,
    twist: portrait ? -0.38 : -0.19,
    tilt: portrait ? 0.062 : -0.022,
    lift: 0.095 + 0.005 * breath,
    hips: -0.12,
    head: [0.035 + 0.056 * lift, portrait ? 0.27 : 0.13, -0.082 + 0.028 * breath],
    free: [portrait ? -0.046 : 0.049, -0.24 + 0.322 * lift + 0.008 * breath, -0.26 - 0.013 * lift],
    palm: [0.87 + 0.76 * lift, portrait ? -0.205 : 0.19, -0.12 + 0.052 * breath],
    freePole: [-0.48, -1, 0.08],
    grip: portrait ? [0.014, -0.487, -0.072] : [0.054, -0.51, -0.054],
    gripPole: [0.8, -0.6, 0.35],
    blade: [0.06, portrait ? 0.04 : 0.4, portrait ? -2.3 : -2.74],
    seal: true,
  }
}

// Two tapered trails with detached sparks orbit the fingertip. Parent them
// to the gesture to keep the arcs centred through rapid shoulder rotations.
function sealLight(seal) {
  const glow = spark(seal, 0x40deff)
  glow.material.opacity = 0.58
  glow.position.set(...(seal.userData.spark ?? [0.02, 0, -0.126]))
  const line = new T.MeshBasicMaterial({
    color: 0xa7edff,
    transparent: true,
    blending: T.AdditiveBlending,
    depthWrite: false,
    side: T.DoubleSide,
  })
  const paths = [-1, 1].map((s) => {
    const r = s < 0 ? 0.034 : 0.046
    const g = new T.RingGeometry(r - 0.002, r, 44, 1, 0, tau * 0.8)
    const pos = g.attributes.position
    for (let i = 0; i < 45; i++) {
      const a = (i * tau * 0.8) / 44,
        width = 0.0017 * sin((Math.PI * i) / 44)
      pos.setXYZ(i, (r - width) * cos(a), (r - width) * sin(a), 0)
    }
    const arc = new T.Group()
    seal.add(arc)
    mesh(g, 0xffffff, arc)
    arc.position.copy(glow.position)
    arc.rotation.set(0.87 * s, 0.28 * s, 0, 'YXZ')
    for (let j = 0; j < 3; j++) {
      const a = -0.25 * j - 0.24
      const dot = mesh(new T.OctahedronGeometry(0.0018), 0xffffff, arc, r * cos(a), r * sin(a), 0)
      dot.scale.y = j === 0 ? 2.8 : 1
    }
    combine(arc)
    arc.children[0].material = line
    return arc
  })
  const white = new T.Color(0xffffff)
  return (t, energy, color) => {
    line.color.copy(color).lerp(white, 0.31)
    line.opacity = 0.56 + 0.34 * energy
    glow.material.color.copy(color)
    glow.scale.setScalar(0.056 + 0.023 * sin(4 * t) + 0.089 * energy)
    for (const [i, path] of paths.entries()) {
      path.rotation.z = t * (i ? 3.41 : -4.3)
      path.scale.setScalar(0.92 + 0.08 * sin(5 * t + i) + 0.23 * energy)
    }
  }
}

// Each row is [position along the joint chain, width, depth, optional panel colour].
// The sleeve and trouser seams bend over their joints in one continuous surface.
const sleeve = [
  [-0.215, 0.002],
  [-0.19, 0.046],
  [-0.115, 0.073],
  [0.04, 0.078],
  [0.32, 0.073],
  [0.68, 0.064],
  [0.76, 0.058],
  [0.87, 0.067],
  [0.93, 0.058],
  [1, 0.06],
  [1.08, 0.065],
  [1.18, 0.059],
  [1.33, 0.063],
  [1.61, 0.05],
  [1.75, 0.054],
  [1.8, 0.044],
  [1.82, 0.045, 0.045, ink],
  [1.87, 0.045],
  [1.96, 0.04],
  [1.97, 0.023, 0.023, ink],
]
const trouser = [
  [-0.17, 0.008],
  [-0.09, 0.075],
  [0.04, 0.082],
  [0.29, 0.094],
  [0.59, 0.086],
  [0.79, 0.072],
  [0.88, 0.078],
  [0.94, 0.069],
  [1, 0.072],
  [1.08, 0.068],
  [1.24, 0.075],
  [1.55, 0.064],
  [1.79, 0.059],
  [1.85, 0.069],
  [1.91, 0.059],
  [1.96, 0.063],
  [2.04, 0.056],
  [2.05, 0.034, 0.034, ink],
]
const tunic = [
  [-0.13, 0.003, 0.003],
  [-0.128, 0.228, 0.137, ink],
  [-0.122, 0.231, 0.14],
  [-0.04, 0.217, 0.13],
  [0.11, 0.181, 0.117],
  [0.2, 0.167, 0.118],
  [0.26, 0.171, 0.115],
  [0.32, 0.16, 0.114],
  [0.47, 0.166, 0.11],
  [0.64, 0.183, 0.121],
  [0.77, 0.201, 0.127],
  [0.91, 0.235, 0.119],
  [0.99, 0.25, 0.113],
  [1.085, 0.219, 0.102],
  [1.152, 0.115, 0.081],
  [1.18, 0.03, 0.03],
]
const collar = [
  [-0.03, 0.118, 0.106],
  [0.18, 0.119, 0.112],
  [0.26, 0.117, 0.111, ink],
  [0.32, 0.115, 0.115],
  [0.515, 0.107, 0.109],
  [0.55, 0.108, 0.11, 0x534d74],
  [0.553, 0.1, 0.101, ink],
  [0.35, 0.095, 0.098, ink],
  [0.29, 0.04, 0.045, ink],
  [0.31, 0.067, 0.066, 0x39233a],
  [0.9, 0.06, 0.062, 0xefa484],
  [0.96, 0.005, 0.005, 0xefa484],
]
function cloth(parent, material, rows, n, base, part) {
  const geo = contours(rows.length, n)
  const pos = geo.attributes.position.setUsage(T.DynamicDrawUsage)
  const color = [],
    grid = []
  const piece = mesh(geo, material, parent)
  piece.frustumCulled = false
  piece.name = part
  const coat = rows === tunic,
    neck = rows === collar
  rows.forEach(([h, w, d = w, dye = base], j) => {
    const row = []
    for (let i = 0; i < n; i++) {
      const a = (tau * i) / n
      const pleat = sin(5 * a + 8 * h) + 0.45 * sin(7 * a - 21 * h)
      const fold = (neck ? 0.001 : coat ? 0.006 * (1 - smooth(h, 0.37, 0.88)) : 0.0035) * pleat
      const y = neck
        ? Math.min(0.024, h * 0.05) * (0.25 - cos(a))
        : coat
          ? 0.014 * (Math.abs(sin(a)) - 1) * (1 - smooth(h, 0.34, 0.58))
          : 0
      geo.attributes.uv.setXY(j * n + i, sin(a), (coat ? 0 : neck ? 3 : 5) + h)
      const seam = (coat || (neck && j < 7)) && i === 0
      const fit = neck
        ? 1
        : coat
          ? 0.94 + 0.06 * smooth(h, 0.6, 1)
          : rows === sleeve
            ? 0.88 + 0.12 * smooth(h, 1.44, 1.9)
            : 0.9
      const x = (w * fit + fold) * sin(a),
        z = -(d * fit + fold) * cos(a)
      row.push(vec(x, y, z))
      const panel = new T.Color(seam ? ink : dye)
      panel.multiplyScalar(1 + 0.18 * pleat)
      color.push(panel.r, panel.g, panel.b)
    }
    grid.push(row)
  })
  geo.setAttribute('color', new T.Float32BufferAttribute(color, 3))
  const center = vec(),
    point = vec(),
    frame = new T.Quaternion()
  const q1 = new T.Quaternion(),
    q2 = new T.Quaternion()
  const axis = vec()
  return (a, b, c, waist, shoulders) => {
    if (c) {
      q1.setFromUnitVectors(up, axis.subVectors(a, b).normalize())
      q2.setFromUnitVectors(up, axis.subVectors(b, c).normalize())
    }
    for (let j = 0; j < rows.length; j++) {
      const h = rows[j][0]
      if (c) {
        if (h < 1) center.lerpVectors(a, b, h)
        else center.lerpVectors(b, c, h - 1)
        frame.slerpQuaternions(q1, q2, smooth(h, 0.8, 1.2))
      } else {
        center.lerpVectors(a, b, h)
        frame.slerpQuaternions(waist, shoulders, smooth(h, 0, 1))
      }
      for (let i = 0; i < n; i++) {
        point.copy(grid[j][i]).applyQuaternion(frame).add(center)
        pos.setXYZ(j * n + i, point.x, point.y, point.z)
      }
    }
    pos.needsUpdate = true
    updateClothNormals(geo)
  }
}

// A close ankle and low vamp, with the same planted sole as the other shoes.
function boot(shoe, material, side) {
  const rows = [
    [-108, 1, -60, -62, 0x080815],
    [-108, 51, 61, -198, 0x080815],
    [-103, 55, 66, -207, 0x100f21],
    [-90, 56, 66, -210, 0x100f21],
    [-87, 56, 65, -209, 0x494565],
    [-85, 54, 64, -206, 0x1d1c32],
    [-69, 53, 62, -201, 0x212039],
    [-56, 51, 61, -186, 0x2b2942],
    [-47, 50, 60, -141, 0x232139],
    [-31, 47, 59, -96, 0x25233a],
    [-13, 45, 55, -69, 0x1b1a31],
    [6, 46, 51, -54, 0x151428],
    [44, 44, 49, -53, 0x161527],
    [45, 1, 1, -1, 0x101020],
  ]
  const n = 28,
    geo = contours(rows.length, n),
    colors = []
  const round = (x) => Math.sign(x) * Math.pow(Math.abs(x), 0.74)
  rows.forEach(([y, w, heel, toe, dye], j) => {
    const color = new T.Color(dye)
    for (let i = 0; i < n; i++) {
      const a = (tau * i) / n,
        t = (1 + round(cos(a))) * 0.5
      const x = w * round(sin(a)) * (0.89 + 0.16 * t) - side * 5 * t ** 3
      const lift = Math.max(0, 1 - j / 8) * 9 * t ** 5
      geo.attributes.position.setXYZ(j * n + i, x / 1000, (y + lift) / 1000, (heel + (toe - heel) * t) / 1000)
      geo.attributes.uv.setXY(j * n + i, 0, 9)
      colors.push(color.r, color.g, color.b)
    }
  })
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  geo.computeVertexNormals()
  const shoeMesh = mesh(geo, material, shoe)
  shoeMesh.name = 'GojoBoot'
  return shoeMesh
}

export function gojoUniform(root, limbs, face) {
  const outfit = new T.Group()
  root.add(outfit)
  outfit.name = 'GojoUniform'
  const silk = cel('cloth')
  silk.side = T.DoubleSide
  const suit = new T.Group()
  outfit.add(suit)
  const jacket = cloth(suit, silk, tunic, 36, 0x282643, 'Jacket')
  const high = cloth(suit, silk, collar, 36, 0x211f37, 'HighCollar')
  const seal = sealHand(limbs[0].hand, cel)
  const light = sealLight(seal)
  const parts = limbs.map((limb) => {
    const arm = new T.Group()
    outfit.add(arm)
    return {
      arm,
      limb,
      trainer: limb.shoe.children[0],
      boot: boot(limb.shoe, silk, limb.s),
      joints: limb.joints,
      sleeve: cloth(arm, silk, sleeve, 16, 0x25233e, 'Sleeve'),
      pants: cloth(suit, silk, trouser, 16, 0x19182b, 'Trouser'),
    }
  })
  const waist = new T.Quaternion(),
    shoulders = new T.Quaternion(),
    neck = new T.Quaternion()
  const axis = vec(),
    direction = vec()
  return {
    outfit,
    seal,
    boots(active) {
      for (const part of parts) {
        part.trainer.visible = !active
        part.boot.visible = active
      }
    },
    update(body, hipYaw, head, chest, t, cast, showSeal, first) {
      const { tint, power } = silk.uniforms
      const kind = cast?.kind
      const energy = !cast
        ? 0
        : kind === 'portrait'
          ? 0.39
          : smooth(cast.age, 0, 0.12) * (1 - smooth(cast.age, cast.duration * 0.69, cast.duration))
      tint.value.setHex(palette[kind] ?? 0x74d7ff)
      power.value = energy
      face.animate(t, energy, tint.value)
      seal.visible = showSeal
      if (showSeal) {
        seal.sign(cast?.gojo ? null : kind, tint.value, energy)
        light(t, energy, tint.value)
      }
      suit.visible = !first
      if (!first) {
        waist.setFromAxisAngle(up, hipYaw)
        axis.set(1, 0, 0).applyQuaternion(body.quaternion)
        direction.subVectors(limbs[1].shoulder.position, limbs[0].shoulder.position).normalize()
        shoulders.setFromUnitVectors(axis, direction).multiply(body.quaternion)
        neck.identity().slerp(head.quaternion, 0.68).premultiply(body.quaternion)
        jacket(body.position, chest, null, waist, shoulders)
        high(
          chest,
          axis.copy(head.position).applyQuaternion(body.quaternion).add(body.position),
          null,
          shoulders,
          neck,
        )
      }
      for (const part of parts) {
        const { shoulder, elbow, wrist, hip, knee, ankle } = part.joints
        part.arm.visible = !first || part.limb.s > 0 || part.limb.hand.visible
        if (part.arm.visible) part.sleeve(shoulder, elbow, wrist)
        if (!first) part.pants(hip, knee, ankle)
      }
    },
  }
}
