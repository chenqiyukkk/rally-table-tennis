import * as T from 'three'

// Draw on the table, so the net and the player can still occlude the marks.
// Scale the geometry in camera space to keep a crisp stroke on a phone.
// Both use one shader, one quad apiece, no textures and no extra render pass.
export function courtMarkers(parent) {
  const geometry = new T.PlaneGeometry(2, 2)
  const height = { value: 720 }
  function create(landing) {
    const surface = new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { height, incoming: { value: landing ? 1 : 0 }, distanceLeft: { value: 0 } },
      vertexShader: `
        uniform float height;
        uniform float incoming;
        uniform float distanceLeft;
        varying vec2 offset;
        varying float radius;
        void main() {
          vec4 p = modelViewMatrix * vec4(0.,0.,0.,1.);
          float scale = height*.5*projectionMatrix[1][1]/max(.01,-p.z);
          float slope = abs(cameraPosition.y-modelMatrix[3].y)/max(.01,length(p.xyz));
          radius = clamp(scale*mix(.052,.065,incoming),8.5,15.) + distanceLeft*3.;
          offset = position.xy*(radius+4.);
          vec2 local = offset/scale;
          local.y *= clamp(.57/max(slope,.05),1.,2.65);
          p.xyz += modelViewMatrix[0].xyz*local.x - modelViewMatrix[2].xyz*local.y;
          gl_Position = projectionMatrix*p;
        }
      `,
      fragmentShader: `
        uniform float incoming;
        varying vec2 offset;
        varying float radius;
        void main() {
          vec2 q=abs(offset);
          float r=length(q);
          float axis=min(q.x,q.y);
          float edge=abs(r-radius);
          float dotDist=r-1.3;
          // Lime landing ring. The center remains open under the ball.
          float ring=edge-1.12;
          // White sight with four gaps and a separate center point.
          float sight=min(max(edge-.92,2.15-axis),dotDist);
          float d=mix(sight,ring,incoming);
          float aa=clamp(fwidth(d)*.5,.45,.98);
          float outer=1.-smoothstep(.9-aa,.9+aa,d);
          float inner=1.-smoothstep(-aa,aa,d);
          float fill=incoming*.12*(1.-smoothstep(radius-1.,radius,r));
          vec3 accent=mix(vec3(.86,1.,1.),vec3(.71,1.,.03),incoming);
          vec3 tint=mix(vec3(.001,.014,.037),accent,max(inner,fill*5.));
          gl_FragColor=vec4(tint,max(outer*.96,fill));
          #include <colorspace_fragment>
        }
      `,
    })
    const mark = new T.Mesh(geometry, surface)
    mark.name = landing ? 'shot-landing' : 'shot-aim'
    mark.renderOrder = 2
    mark.frustumCulled = false
    mark.visible = false
    parent.add(mark)
    return mark
  }
  const marker = create(true),
    target = create(false)
  return {
    marker,
    target,
    update(viewportHeight, g, calm) {
      height.value = viewportHeight
      if (marker.visible)
        marker.material.uniforms.distanceLeft.value = calm
          ? 0
          : Math.min(1, Math.abs(g.ball.z - g.landing.z) * 0.61)
    },
  }
}
