import * as T from 'three'
import { animePaint } from './anime-shader.js'

// Standalone pose tests and the classic player don't require a preferences UI.
export function activeLook() {
  const style = globalThis.document?.documentElement?.dataset?.renderStyle
  return style === 'anime' || style === 'cel' ? style : 'classic'
}

// Keep the original boolean API for the two legacy renderers.
export function inkMode(style = activeLook()) {
  return style === 'anime' ? 'anime' : style === 'cel'
}

// Use the renderer's own skinning, morphs, vertex colours, colour management
// and UV transforms for both passes. Quantise the key light, not the image:
// logos, irises, red/black rubbers and the spin seam retain their actual colour.
const vertex = /* glsl */ `
  varying vec3 penNormal;
  varying vec3 penEye;
  varying float headMask;
  varying vec3 penBind;
`

const shade = /* glsl */ `
  float edge(float t, float v) {
    float aa = clamp(fwidth(v) * 0.66, 0.009, 0.11);
    return smoothstep(t - aa, t + aa, v);
  }
  vec3 painted(vec3 base) {
    vec3 eye = isOrthographic ? vec3(0.,0.,1.) : normalize(penEye);
    vec3 n = normalize(penNormal);
    if (!gl_FrontFacing) n = -n;
    vec3 c = sqrt(max(vec3(0.),base));
    float key = dot(n, vec3(-0.57,0.70,0.43));
    float view = clamp(dot(n,eye),0.,1.);
    #ifdef BALL
      // Keep the two hemispheres bright and easy to follow across the net.
      vec3 ball = c * mix(vec3(0.77,0.72,0.82),vec3(1.04),edge(-.15,key));
      return ball * ball;
    #endif
    float skin = smoothstep(.095,.21,c.r-c.b) * smoothstep(.17,.39,c.g)
                 * (1. - smoothstep(.31,.43,c.r-c.g));
    float dark = 1. - smoothstep(.17,.35,max(c.r,max(c.g,c.b)));
    float face = headMask * skin;
    float lum = dot(c,vec3(.27,.63,.1));
    c = max(vec3(0.), mix(vec3(lum),c,1.15-.22*skin));
    vec3 warm = mix(c*vec3(1.1,1.07,1.09),c*vec3(1.12,1.13,1.16)+vec3(.026,.024,.035),skin);
    #ifdef FEATURES
      // Use the facial palette on the animated lids. Keep iris and brow
      // artwork independent of the normals on the expression strips.
      return mix(min(base * 1.17,vec3(1.)), warm*warm, skin);
    #endif
    vec3 shadow = mix(c*vec3(.52,.54,.73)+vec3(.02,.012,.046),
                      c*vec3(.84,.63,.65)+vec3(.028,.022,.06),skin);
    vec3 deep = mix(c*vec3(.28,.31,.52)+vec3(.021,.028,.071),
                    c*vec3(.63,.39,.49)+vec3(.08,.024,.039),skin);
    // Give the face a broad light plane. A plane change at the jaw reads
    // better at match distance than a stack of fine bands across the nose.
    float light = key + face * (.42 * view + .155);
    float highlight = dot(n, vec3(-.44,.83,.32));
    vec3 tone = mix(deep,shadow,edge(-.45,light));
    tone = mix(tone,warm,edge(.08,light));
    tone += edge(.84,highlight) * (1. - face) *
            mix(vec3(.105,.1,.081),vec3(.1,.14,.24),dark);
    float rim = (1. - edge(.31,view)) * edge(.04,dot(n,vec3(.88,.41,-.24)));
    tone = mix(tone,vec3(1.0,.825,.50),rim*(.61 - .29*dark)*(1.-.93*face));
    tone = mix(vec3(.056,.052,.120),tone,.56+.44*edge(.095,view));
    return tone*tone;
  }
`

function celMaterial(source, kind, anime = false) {
  const mat = new T.MeshBasicMaterial({
    name: (anime ? 'Anime / ' : 'Ink / ') + kind,
    map: source.map,
    side: source.side,
    vertexColors: source.vertexColors,
    alphaTest: source.alphaTest,
    fog: source.fog,
    toneMapped: false,
  })
  // Equipment and costumes update their dye without replacing the mesh.
  mat.color = source.color
  mat.defines = { [kind]: 1 }
  if (anime) mat.defines.RALLY_ANIME = 1
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader =
      vertex +
      shader.vertexShader.replace('#if defined ( USE_ENVMAP ) || defined ( USE_SKINNING )', '#if 1').replace(
        '#include <project_vertex>',
        `
        #include <project_vertex>
        penNormal = transformedNormal;
        penEye = -mvPosition.xyz;
        penBind = position;
        #ifdef MATCH
          headMask = smoothstep(1.50,1.56,position.y);
        #else
          headMask = 0.;
        #endif
      `,
      )
    shader.fragmentShader =
      vertex +
      (anime ? animePaint : shade) +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        'outgoingLight = painted(outgoingLight);\n#include <opaque_fragment>',
      )
  }
  return mat
}

function inkCostume(source) {
  const surface = source.clone()
  surface.name = 'Anime / Costume'
  surface.uniforms = source.uniforms
  surface.fragmentShader = source.fragmentShader.replace(
    'gl_FragColor = vec4(outColor, 1.);',
    `
    #ifdef HEAD
      if (paint.x > 3.5) {
        outColor = mix(vec3(.24,.31,.53),vec3(.97,.99,1.),smoothstep(.194,.216,paint.y*.75+.2*key));
        outColor += tint*power*.22;
      }
      outColor = mix(vec3(.003,.005,.021),outColor,smoothstep(.065,.174,edge));
    #else
      outColor=mix(outColor,vColor*mix(vec3(.29,.24,.51),vec3(1.14,1.08,1.04),lit),.27*(1.-power));
    #endif
    gl_FragColor = vec4(outColor,1.);
  `,
  )
  return surface
}

// Inverted hull. Project the skinned normal, compensate for the camera aspect,
// and cap the width in world space on far players. This does not read the
// framebuffer, so the crowd, text, scenery and ball trail never gain outlines.
const nibs = new Map()
function nib(width) {
  if (nibs.has(width)) return nibs.get(width)
  const material = new T.ShaderMaterial({
    name: 'Ink outline',
    uniforms: { nib: { value: width } },
    side: T.BackSide,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 2,
    vertexShader: /* glsl */ `
      #include <common>
      #include <morphtarget_pars_vertex>
      #include <skinning_pars_vertex>
      uniform float nib;
      void main() {
        #include <beginnormal_vertex>
        #include <morphnormal_vertex>
        #include <skinbase_vertex>
        #include <skinnormal_vertex>
        #include <begin_vertex>
        #include <morphtarget_vertex>
        #include <skinning_vertex>
        #include <project_vertex>
        vec3 n = normalize(normalMatrix * objectNormal);
        vec2 d = n.xy;
        if (!isOrthographic) d += mvPosition.xy * n.z / max(.03,-mvPosition.z);
        float px = min(.00315 * gl_Position.w, .0058 * projectionMatrix[1][1]);
        vec2 aspect = vec2(projectionMatrix[0][0] / projectionMatrix[1][1],1.);
        gl_Position.xy += d * inversesqrt(.07+dot(d,d)) * aspect * px * nib * (.94-.17*n.y);
      }`,
    fragmentShader: /* glsl */ `
      void main(){
        gl_FragColor = vec4(.0036,.0047,.016,1.);
        #include <colorspace_fragment>
      }`,
  })
  nibs.set(width, material)
  return material
}

function outline(source, width) {
  const geometry = source.geometry,
    mat = nib(width)
  const line = source.isSkinnedMesh ? new T.SkinnedMesh(geometry, mat) : new T.Mesh(geometry, mat)
  line.name = 'InkContour'
  if (source.isSkinnedMesh) {
    line.skeleton = source.skeleton
    line.bindMatrix.copy(source.bindMatrix)
    line.bindMode = source.bindMode
  }
  line.morphTargetInfluences = source.morphTargetInfluences
  line.frustumCulled = false
  line.renderOrder = 1
  line.raycast = () => {}
  source.add(line)
  return line
}

// One small cache per rig. Skin/arm-only LOD changes can replace geometry;
// equipment swaps detach complete branches and restore them later.
export function inkAthlete(root, ball = false) {
  const entries = new Map(),
    surfaces = new Map()
  let anime = false, compact = false
  const paint = (mesh) => {
    if (!mesh.isMesh || mesh.name === 'InkContour') return
    // The existing uniform shader also animates the cloth/skill tint.
    // Keep its uniforms live and draw its silhouette in the same ink.
    const bespoke =
      mesh.material?.isShaderMaterial && !!mesh.material.uniforms?.clock && !!mesh.material.uniforms?.power
    if (bespoke && !anime && !entries.has(mesh)) return
    let pair = entries.get(mesh)
    if (
      !pair ||
      (mesh.material !== pair.cel && mesh.material !== pair.original && mesh.material !== pair.anime)
    ) {
      // Some outfits swap the material on an existing cuff or shoe.
      if (pair?.line) mesh.remove(pair.line)
      entries.delete(mesh)
      const original = mesh.material
      if (
        (!bespoke && !original?.isMeshStandardMaterial) ||
        original.transparent ||
        !original.depthWrite ||
        !mesh.geometry.attributes.normal ||
        original.onBeforeCompile !== T.Material.prototype.onBeforeCompile
      )
        return
      const kind = ball
        ? 'BALL'
        : mesh.name === 'XiaoLan_Expression'
          ? 'FEATURES'
          : original.name === 'Blue 01'
            ? 'MATCH'
            : 'FABRIC'
      const thin = mesh.name === 'Grip' || mesh.name === 'XiaoLan_Free' || mesh.name.endsWith('Rubber')
      const width = ball ? 0.72 : thin ? 0.55 : kind === 'MATCH' ? 1.1 : 0.94
      const key = kind === 'FEATURES' ? mesh : original
      const portrait = mesh.parent?.name === 'IllustratedPortrait'
      // The powered head offsets its hair in the original vertex shader.
      // A second undeformed hull would leave doubled tips. Draw the ink
      // in that shader instead, sharing its live clock and skill uniforms.
      const movingHead = bespoke && original.defines?.HEAD
      const locks = mesh.name === 'SukunaLocks'
      const marked = mesh.name === 'SukunaFace'
      const throat = mesh.name === 'JerseyNeck'
      if (!surfaces.has(key)) surfaces.set(key, { cel: bespoke ? original : celMaterial(original, kind) })
      const bank = surfaces.get(key)
      const stroke = ball ? 0.93 : thin ? 0.86 : kind === 'MATCH' ? 1.84 : portrait ? 1.3 : 1.65
      pair = {
        bank,
        original,
        bespoke,
        thin,
        width,
        stroke,
        kind: portrait ? 'PORTRAIT' : locks ? 'LOCKS' : marked ? 'FACE_MAP' : throat ? 'NECK' : kind,
        cel: bank.cel,
        line: kind === 'FEATURES' || movingHead ? null : outline(mesh, width),
      }
      entries.set(mesh, pair)
    }
    if (pair.line) {
      // In smooth mode leave the blade outline intact. The separate ink
      // passes on the fingers and both rubber sheets are sub-pixel detail.
      pair.line.visible = (anime || !pair.bespoke) && !(compact && pair.thin)
      pair.line.material = nib(anime ? pair.stroke : pair.width)
      pair.line.geometry = mesh.geometry
      pair.line.layers.mask = mesh.layers.mask
    }
    if (anime && !pair.anime) {
      pair.anime = pair.bank.anime ??= pair.bespoke
        ? inkCostume(pair.original)
        : celMaterial(pair.original, pair.kind, true)
    }
    const surface = anime ? pair.anime : pair.cel
    if (surface.map !== pair.original.map) {
      surface.map = pair.original.map
      surface.needsUpdate = true
    }
    mesh.material = surface
  }
  let applied = false
  return (enabled, simplify = false) => {
    compact = simplify
    anime = enabled === 'anime'
    if (enabled) {
      if (ball) paint(root)
      else root.traverseVisible(paint)
    } else if (applied) {
      for (const [mesh, { original, cel, line, anime: painted }] of entries) {
        if (mesh.material === cel || mesh.material === painted) mesh.material = original
        if (line) line.visible = false
      }
    }
    applied = enabled
  }
}
