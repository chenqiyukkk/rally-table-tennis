// Paint at the surface, before colour management. Preserve texture and
// vertex colour boundaries, but replace the original baked lighting on skin,
// dark hair, and XiaoLan's jersey. Normals here are already posed.
export const animePaint = /* glsl */ `
float lineStep(float t, float v) {
  float w=clamp(.56*fwidth(v), .001, .069);
  return smoothstep(t-w,t+w,v);
}
vec3 painted(vec3 base) {
  vec3 n=normalize(penNormal);
  if(!gl_FrontFacing)n=-n;
  vec3 c=sqrt(max(vec3(0.),base));
  float lum=dot(c,vec3(.26,.64,.10));
  float key=dot(n,normalize(vec3(-.53,.74,.49)));
  vec3 ink=vec3(.049,.056,.129);
  float h=penBind.y;
  float x=abs(penBind.x);
  float light=lineStep(-.04,key);
  #ifdef BALL
    vec3 mark = mix(vec3(1.,.723,.01),vec3(1.),lineStep(.45,c.b));
    vec3 result = mix(mark*vec3(.81,.73,.78),mark,lineStep(-.37,key));
    return result * result;
  #endif
  float skin=smoothstep(.112,.182,c.r-c.b)*smoothstep(.235,.345,c.g)
    *smoothstep(.405,.6,c.g/max(.01,c.r))*smoothstep(.115,.22,c.b)
    *(1.-smoothstep(.897,.99,c.g/max(.01,c.r)))*(1.-smoothstep(.002,.045,c.b-c.g));
  #ifdef LOCKS
    skin=0.;
  #endif
  vec3 peach=vec3(1.,.795,.652);
  vec3 umber=vec3(.823,.386,.309);
  #ifdef FACE_MAP
    // The face texture already includes dark line art, eyes and markings.
    // Preserve filtered texels on the boundary, even in the far seat.
    float front = isOrthographic ? n.z : dot(n,normalize(penEye));
    vec3 tone = mix(vec3(.85,.58,.61),vec3(1.07,1.04,1.04),
                    lineStep(.04,key+.29*max(0.,front)));
    vec3 printColor = max(vec3(.04,.04,.09), (c-.25)*1.18+.205);
    printColor = mix(ink,printColor*tone,lineStep(.083,front));
    return printColor*printColor;
  #endif
  #if defined(FEATURES)
    // Preserve the actual blinking lids and tracking irises.
    vec3 detail=mix(ink*.65,c*1.18,smoothstep(.045,.17,lum));
    detail=mix(detail,peach,skin);
    return detail*detail;
  #endif
  vec3 paper=mix(vec3(lum),c,1.19);
  paper=clamp(paper*1.075 + vec3(.013,.004,.017),ink,vec3(1.));
  vec3 fill=paper*vec3(.47,.49,.66)+vec3(.006,.008,.054);
  // Recesses use a single cool ink colour rather than a specular ramp.
  vec3 color=mix(fill,paper,light);
  float coal = 1.-smoothstep(.135,.274,max(c.r,max(c.g,c.b)));
  vec3 dark=mix(ink,vec3(.13,.176,.316),lineStep(.025,key));
  dark+=vec3(.078,.112,.137)*lineStep(.888,key);
  color=mix(color,mix(dark,color,.23),coal);
  float head=0.;
  #if defined(MATCH)
    head=smoothstep(1.512,1.552,h);
    float cloth=smoothstep(.092,.155,c.b-c.r)*(1.-step(1.506,h));
    float blue=c.b-.28*c.g;
    // Preserve logos and cyan binding, replace the baked jersey gradients.
    vec3 jersey=mix(ink,vec3(.024,.129,.352),lineStep(.242,blue));
    jersey=mix(jersey,vec3(.017,.312,.798),lineStep(.417,blue));
    jersey=mix(jersey,vec3(.025,.557,.99),lineStep(.598,blue));
    jersey=mix(jersey,vec3(.172,.955,1.),lineStep(.732,c.g));
    jersey=mix(jersey,paper,smoothstep(.39,.57,c.r));
    color=mix(color,jersey*mix(vec3(.41,.49,.696),vec3(1.),light),cloth);
    float shorts=step(.49,h)*(1.-step(1.018,h))*(1.-smoothstep(.21,.30,c.b))*(1.-skin);
    color=mix(color,mix(ink,vec3(.106,.16,.301),light),shorts);
    float hair=coal*head*(1.-smoothstep(.10,.23,c.r-c.b));
    float comb=1.755+.096*penBind.z-.195*x +.005*sin(350.*penBind.x);
    float ribbon=(1.-lineStep(.011,abs(h-comb)))*lineStep(.04,n.y+n.x*.31);
    vec3 locks=mix(ink*.8,vec3(.139,.192,.342),lineStep(.08,key));
    locks=mix(locks,vec3(.296,.377,.604),ribbon*.94);
    color=mix(color,locks,hair);
  #elif defined(PORTRAIT)
    head=1.;
    // A narrow broken streak across locks. Keep white bands and eyes clear.
    float band=.115-.23*x+.003*sin(200.*x)+.15*penBind.z;
    float glint=(1.-lineStep(.008,abs(h-band)))*lineStep(.12,n.y)*step(.026,h);
    color+=vec3(.145,.155,.207)*glint*(1.-smoothstep(.39,.79,lum));
    float tone=smoothstep(.76,.99,c.r);
    peach=mix(vec3(.875,.602,.44),peach,tone);
    umber=mix(vec3(.663,.239,.215),umber,tone);
  #endif
  // The broad cheek stays open. Reserve the darkest patch for the jaw.
  float facing=isOrthographic?n.z:dot(n,normalize(penEye));
  float faceKey = key+.45*max(0.,facing)+.165;
  float skinBand=lineStep(-.04,mix(key,faceKey,head));
  vec3 skinLit=mix(umber,peach,skinBand);
  skinLit=mix(skinLit,vec3(.54,.195,.206),.57*(1.-lineStep(-.73,key))*(1.-head));
  #ifdef NECK
    // One angular cast shadow connects the jaw to the collar.
    float jawline = h+.085-2.17*abs(penBind.x+.006)+.35*penBind.z;
    skinLit = mix(skinLit,vec3(.754,.349,.293),lineStep(.00,jawline));
  #endif
  color=mix(color,skinLit,skin);
  color=mix(ink,color,.1+.9*lineStep(.095,facing));
  return color*color;
}
`
