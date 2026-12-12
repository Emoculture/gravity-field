/*
 * Specialization of the vendored Liquid Glass kernel; upstream strings and
 * the legacy two-lens adapter remain untouched. See liquid-glass.js (MIT).
 */
import { FRAGMENT } from './liquid-glass.js';
import { OPTICAL_LIMITS } from './optical-physics.js';

export const SHAPES = 32, VERTICES = 12, WAVES = 6;

// As in 0.1, make unused features compile-time constants. In particular,
// labels stay in the DOM and the foreground is never sampled into itself.
const uniforms = (advanced,styled) => `
#define GF_ADVANCED ${advanced?1:0}
#define GF_STYLED ${styled?1:0}
out vec4 outColor;
uniform int gfCount, gfRipples;
uniform int gfIndex[${SHAPES}]; // ordered, conservative candidates for this scissor
uniform vec4 gfBox[${SHAPES}];   // center.xy, half dimensions
uniform vec4 gfPose[${SHAPES}];  // cos, sin, radius (or -vertex count), fusion group
uniform float gfWork[${SHAPES}]; // local work density, zero keeps the preset
uniform vec4 gfWave[${WAVES}];   // origin.xy, age in seconds, amplitude
#if GF_ADVANCED
uniform vec4 gfRippleProfile;    // speed, damping, radians per px, envelope coefficient
uniform int gfLayerCount, gfLightCount;
uniform vec3 gfDepth;           // thickness, pointer shift (xy in .yz)
uniform vec4 gfLayer[${OPTICAL_LIMITS.layers}]; // depth, refraction, dispersion, reflectivity
uniform float gfLayerOpacity[${OPTICAL_LIMITS.layers}];
uniform vec4 gfLamp[${OPTICAL_LIMITS.lights}];  // point or direction (xy), point radius (0=direction), intensity
uniform vec3 gfLampColor[${OPTICAL_LIMITS.lights}];
#endif
uniform highp sampler2D gfPath;
uniform float gfOpacity;
#if GF_STYLED
uniform vec4 gfTintCoverage[${SHAPES}];
uniform float gfSurfaceBend[${SHAPES}];
#endif
uniform vec4 gfOptic;           // merge width, bend gain, light mode, metalness
#define uTextured 1.0
#define uDropCount 0.0
#define uNearCount 0.0
#define uFrostPass vec4(0.,1.,0.,0.)
#define uFrostBlur 0.0
#define uBlobLine vec4(0.)
#define uBlobNeck vec2(0.)
#define uBlobFade vec2(0.)
#define uBlobShape vec2(0.)
#define uDrop vec3(0.)
#define uRadial vec2(0.)
#define uBezel vec4(0.)
#define uBand 0.0
#define uGlow vec4(0.)
#define uMirror vec4(0.,0.,12.,0.)
#define uSeen vec4(0.)
#define uUnder vec2(0.,1.)
#define uBounce vec2(1.,0.)
#define uOutlineWidth 0.0
#define uOutline vec4(0.)
#define uGlowHalo vec2(0.)
#define uFall 1.0
#define uBlobMat vec4(0.)
#define uBlobLook vec4(0.)
#define uBodyX 0.0
`;

// Each polygon texel describes a directed edge. Non-zero winding is not
// assumed: both clockwise and counter-clockwise convex paths work.
const geometry = `
float gfPolygon(vec2 q, int id, int n) {
  float d2 = 1e15;
  bool positive = false, negative = false;
  for (int j = 0; j < n; ++j) {
    vec4 line = texelFetch(gfPath, ivec2(j, id), 0);
    vec2 p = q - line.xy;
    vec2 v = line.zw;
    vec2 nearest = p - v * clamp(dot(p, v) / max(dot(v, v), 1e-8), 0., 1.);
    d2 = min(d2, dot(nearest, nearest));
    float side = p.x * v.y - p.y * v.x;
    positive = positive || side > 0.;
    negative = negative || side < 0.;
  }
  return (positive && negative ? 1. : -1.) * sqrt(d2);
}

// The CPU sorts by group. Smooth-min belongs INSIDE the group reduction,
// never across groups. Interpolate the optical center with that same weight:
// no hard change of magnification at the center line of a liquid neck.
float gfField(vec2 p, out vec4 lens, out float density, out vec4 surface, out float bendStyle) {
  float best = 1e9, g = 1e9, prev = -1.;
  float memberDensity = 0.;
  density = 0.;
  surface = vec4(uBorder,gfOpacity);
  bendStyle = gfOptic.y;
  #if GF_STYLED
  vec4 memberStyle = surface;
  float memberBend = bendStyle;
  #endif
  vec4 member = vec4(0.,0.,1.,1.);
  lens = member;
  for (int j = 0; j < gfCount; ++j) {
    int i = gfIndex[j];
    vec4 b = gfBox[i], pose = gfPose[i];
    vec2 v = p - b.xy;
    vec2 q = vec2(dot(v,pose.xy), dot(v,vec2(-pose.y, pose.x)));
    float d = pose.z < 0. ? gfPolygon(q, i, int(-pose.z)) : roundRect(q,b.zw,pose.z);
    if (pose.w != prev || pose.w < 0. || gfOptic.x <= 0.) {
      if (g < best) { best = g; lens = member; density = memberDensity;
        #if GF_STYLED
        surface = memberStyle; bendStyle = memberBend;
        #endif
      }
      g = d;
      member = b;
      memberDensity = gfWork[i];
      #if GF_STYLED
      memberStyle = gfTintCoverage[i];
      memberBend = gfSurfaceBend[i];
      #endif
    } else {
      float width = gfOptic.x * clamp(min(min(member.z,member.w),min(b.z,b.w)), 7., 42.);
      float t = clamp(.5 + .5 * (g - d) / width, 0., 1.);
      member = mix(member,b,t);
      memberDensity = mix(memberDensity,gfWork[i],t);
      #if GF_STYLED
      memberStyle = mix(memberStyle,gfTintCoverage[i],t);
      memberBend = mix(memberBend,gfSurfaceBend[i],t);
      #endif
      g = mix(g,d,t) - width * t * (1.-t);
    }
    prev = pose.w;
  }
  if (g < best) { best = g; lens = member; density = memberDensity;
        #if GF_STYLED
        surface = memberStyle; bendStyle = memberBend;
        #endif
      }
  return best;
}

vec3 gfRipple(vec2 p) {
  vec3 wave = vec3(0.);
  for (int i = 0; i < gfRipples; ++i) {
    vec4 w = gfWave[i];
    vec2 v = p - w.xy;
    float r = length(v);
    #if GF_ADVANCED
    float phase = r - w.z * gfRippleProfile.x;
    float amp = w.w * exp(-gfRippleProfile.w * phase * phase - gfRippleProfile.y * w.z) * smoothstep(0.,6.,r);
    float theta = phase * gfRippleProfile.z;
    wave += vec3(v / max(r,.001) * cos(theta),sin(theta)) * amp;
    #else
    float phase = r - w.z * 235.;
    float amp = w.w * exp(-.0011 * phase * phase - 1.68 * w.z) * smoothstep(0.,6.,r);
    wave += vec3(v / max(r,.001) * cos(phase*.24),sin(phase*.24)) * amp;
    #endif
  }
  return clamp(wave,vec3(-1.),vec3(1.));
}

#if GF_ADVANCED
// Layers share one virtual scene texture. Walk interfaces front to back:
// each optical deflection carries forward to subsequent interfaces, while
// their smaller secondary returns create depth cues along the rim.
vec3 gfLayered(vec3 primary, vec2 at, vec2 bend, vec2 normal, vec2 outward,
               float crown, float edge, float lod) {
  vec2 ray = bend;
  float previous = 0.;
  float thickness = gfDepth.x;
  vec3 transmitted = primary;
  for (int i = 0; i < gfLayerCount; ++i) {
    vec4 layer = gfLayer[i];
    float distance = (layer.x - previous) * thickness;
    previous = layer.x;
    ray += (normal * (.6 + .4 * crown) - outward * edge * .48) * distance * layer.y;
    vec2 shift = gfDepth.yz * (layer.x * thickness) * (.16 + .84 * crown);
    float softness = lod + layer.x * .66;
    vec3 through = layer.z > .001
      ? bent(at + shift, ray, layer.z * .16, softness)
      : backdrop(toUv(at + shift + ray), softness);
    float reflectivity = layer.w * (.06 + .50 * pow(clamp(1. - crown,0.,1.), 3.));
    if (reflectivity > .001) {
      // A low-weight internal bounce samples the same source with reversed
      // transverse bend. No sampling of the foreground, labels or hit areas.
      vec2 reflected = at - ray * (.31 + layer.x * .44) + outward * distance * .25;
      through = mix(through, backdrop(toUv(reflected), softness + .28), reflectivity);
    }
    transmitted = mix(transmitted, through, gfLayerOpacity[i]);
  }
  return transmitted;
}

vec3 gfLighting(vec2 p, vec2 outward, vec3 normal, float shell, float flare) {
  vec3 sum = vec3(0.);
  for (int i = 0; i < gfLightCount; ++i) {
    vec4 light = gfLamp[i];
    vec2 vector = light.z > 0. ? light.xy - p : light.xy;
    float distance = length(vector);
    vec2 aim = vector / max(distance, .0001);
    float atten = light.z > 0. ? 1. - smoothstep(light.z * .12, light.z, distance) : 1.;
    float incidence = max(0., dot(outward,aim));
    float specular = pow(max(0.,dot(normal,normalize(vec3(aim,1.35)))), 20.);
    float rim = pow(incidence, 4.) * (shell * .30 + flare * .22);
    sum += gfLampColor[i] * (atten * light.w * (rim + specular * (.025 + .08 * flare)));
  }
  // Tone-map the additive term so coincident lights don't just clip to white.
  return sum / (1. + dot(sum,vec3(.2126,.7152,.0722)));
}
#endif
`;

export function materialFragment(advanced=false,styled=false) {
  let src = FRAGMENT;
  const patch = (needle, replacement) => {
    if (!src.includes(needle)) throw Error('Gravity Field: unexpected upstream shader revision: ' + needle);
    src = src.replace(needle, replacement);
  };
  patch('out vec4 outColor;', uniforms(advanced,styled));
  patch('float bodyShape(vec2 p) {', geometry + '\nfloat bodyShape(vec2 p) {');
  patch('float dist = shape(local);', `
  vec4 lens;
  float density;
  vec4 surface;
  float bendStyle;
  float dist = gfField(local, lens, density, surface, bendStyle);
  vec2 arm = local - lens.xy;
  float size = min(lens.z, lens.w);
  float unit = clamp(size / 60., .12, 1.2);
  // One field lookup. Compute derivatives BEFORE any divergent early returns.
  // gl_FragCoord's y direction is the reverse of the CSS coordinate system.
  vec2 deriv = vec2(dFdx(dist),-dFdy(dist)) * uUnit;
  vec2 outward = normalize(deriv + vec2(1e-6));
  float bevelWidth = max(1.,uBevel * unit);
  float crown = heightFromDistance(dist, bevelWidth);
  vec2 slope = vec2(dFdx(crown),-dFdy(crown)) * uUnit;`);
  patch('float height(vec2 p, float bevel) {', 'float heightFromDistance(float d, float bevel) {');
  patch('-shape(p) / bevel', '-d / bevel');
  patch('float scale = 1.0;', 'float scale = unit;');
  patch('float bevel = uBevel;', 'float bevel = bevelWidth;');
  patch('float refract = uRefract;', `float refract = uRefract * unit;
  #if GF_STYLED
  refract = 45. * bendStyle * unit;
  #endif`);
  patch('float ny = local.y / uHalf.y;', 'float ny = clamp(arm.y / lens.w,-1.,1.);');
  patch('float nx = (local.x - uBodyX) / uHalf.x;', 'float nx = clamp(arm.x / lens.z,-1.,1.);');
  patch('float ly = local.y;', 'float ly = arm.y;');
  // Shading by the closest body's normal/height creates a visible Voronoi
  // seam halfway across every gap. Instead cast a continuous ambient field
  // at one offset and use the unshifted union distance for contact. Neither
  // term depends on a specific lens. Only the penumbra needs another lookup.
  patch('float vFade = smoothstep(-0.1, 0.9, ny) * 0.92 + 0.08;', `
  float vFade = mix(.76,.49,gfOptic.z) * gfOpacity;
  float ambient = 1e5;
  if (dist > -2. * uDevicePx && dist < shadowSoft * 1.5 + shadowOffset) {
    vec4 unused;
    float ignoredDensity;
    vec4 unusedStyle;
    float unusedBend;
    ambient = gfField(local - vec2(0.,shadowOffset),unused,ignoredDensity,unusedStyle,unusedBend);
  }`);
  patch('float outside = mix(smoothstep(-4.0 * scale, 14.0 * scale, dist), 1.0, uShadowFlush);',
        'float outside = 1.;');
  patch('smoothstep(-6.0 * scale, shadowSoft, caster(local - vec2(0.0, shadowOffset)))',
        'smoothstep(-1., shadowSoft * .47, dist)');
  patch('smoothstep(-10.0 * scale, shadowSoft * 1.5, caster(local - vec2(0.0, shadowOffset * 1.6)))',
        'smoothstep(-9., shadowSoft * 1.5, ambient)');
  patch('float h = height(local, bevel);','float h = crown;');
  patch('vec2 grad = vec2(height(local + vec2(e, 0.0), bevel) - h, height(local + vec2(0.0, e), bevel) - h) / e;',
        'vec2 grad = slope;\n  vec3 wave = gfRipple(local);');
  patch('vec3 normal = normalize(vec3(-grad * 42.0 * scale, 1.0));',
        'vec3 normal = normalize(vec3(-grad * 42.0 * scale + wave.xy * 1.5, 1.0));');
  patch('vec2 dir = normalize(vec2(shape(local + vec2(e, 0.0)) - dist, shape(local + vec2(0.0, e)) - dist) + 1e-6);',
        'vec2 dir = outward;');
  patch('vec2 magnified = local / (uMag * h + 1.0);','vec2 magnified = lens.xy + arm / (uMag * h + 1.0);');
  patch('float split = uDisp * 0.35 * (1.0 - own);', `
    bend += wave.xy * (12. * gfOptic.y * unit);
    float split = uDisp * 0.35 * (1.0 - own);`);
  patch('glass = bent(at, bend, split, lod);', `
      glass = bent(at, bend, split, lod);
      #if GF_ADVANCED
      if (gfLayerCount > 0) glass = gfLayered(glass,at,bend,normal.xy,dir,h,bendEdge,lod);
      #endif`);
  patch('// Bordered body (outline buttons): a flat line just inside the edge.', `
  // Grazing studio strips trace the contour even where a bridge forms. Their
  // intensity follows the deformed normal, not a painted outline.
  float inset = clamp(-dist / bevel, 0., 1.);
  float key = pow(max(0., dot(dir,vec2(-.6,-.8))),5.);
  float fill = pow(max(0., dot(dir,vec2(.8,.6))),4.);
  float strip = (inset - .105 - .025 * key) * 21.;
  float flare = exp(-strip * strip);
  float shell = exp(-inset * 6.);
  float metallic = gfOptic.w;
  vec3 glint = mix(vec3(1.), uBorder, .45);
  #if GF_STYLED
  glint = mix(vec3(1.),surface.rgb,.55);
  glass = mix(glass,glass * mix(vec3(.48),surface.rgb,.72),.32 * min(1.,length(surface.rgb-uBorder)));
  #endif
  glass += glint * (1. - gfOptic.z * .24) *
      ((.055 + .42 * key + .19 * fill) * shell + (.07 + .42 * fill + .1 * key) * flare
       + .19 * wave.z + .08 * length(wave.xy));
  #if GF_ADVANCED
  if (gfLightCount > 0) glass += gfLighting(local,dir,normal,shell,flare);
  #endif
  float ribbon = 1. - abs(dot(normal.xy,vec2(.84,-.54)));
  glass += metallic * vec3(.73,.88,1.) * pow(max(0., ribbon), 10.) * (.56 * edge + .15 * flare);
  // Bordered body (outline buttons): a flat line just inside the edge.`);
  // Keep the outside shadow independent of density. Tint and opacity belong
  // to the body only, blended continuously at a fused neck, not a DOM overlay.
  patch('vec4 col = mix(outsideCol,', `
  float covering = gfOpacity;
  #if GF_STYLED
  covering = surface.a;
  #endif
  float coverage = covering + .66 * density * covering * (1. - covering);
  vec3 graphite = mix(vec3(.039,.047,.063),vec3(.459,.427,.396),gfOptic.z);
  glass = mix(glass,graphite,density * (.42 - .20 * gfOptic.z));
  vec4 col = mix(outsideCol,`);
  patch('mask * cover);\n  // Front layer','mask * cover * coverage);\n  // Front layer');
  patch('outColor = fg + col * (1.0 - fg.a);', 'outColor = col;');
  return src;
}
