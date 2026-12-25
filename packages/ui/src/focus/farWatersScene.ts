import {
  AdditiveBlending,
  BackSide,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  DataTexture,
  DirectionalLight,
  DoubleSide,
  DynamicDrawUsage,
  FogExp2,
  Group,
  HalfFloatType,
  HemisphereLight,
  InstancedMesh,
  LinearFilter,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  NormalBlending,
  OrthographicCamera,
  PerspectiveCamera,
  PlaneGeometry,
  PointLight,
  Points,
  Quaternion,
  RepeatWrapping,
  RGBAFormat,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  SRGBColorSpace,
  UnsignedByteType,
  Vector2,
  Vector3,
  Vector4,
  WebGLRenderer,
  WebGLRenderTarget,
  Euler,
  type Material,
  type Texture,
} from 'three'
import { Reflector } from 'three/addons/objects/Reflector.js'
import {
  BOAT_TINTS,
  WatersActor,
  boatSpeed,
  heronFlight,
  watersWorldAt,
  waySlope,
  wayX,
  worldOf,
  type WatersLight,
  type WatersMotes,
  type WatersScatter,
  type WatersWorld,
  type WatersWorldId,
} from './farWaters'
import { HANG, PERCH, boat, build, lantern, rng, whale, type Parts } from './farWatersKit'
import { heronIn, heronTones, paintHeron } from './heronPaint'
import { FLY_DOWN, FLY_UP, LOOK_UP, PREEN, REST, STAND, WATCH, blend, type Pose } from './heronRig'
import type { PaintOptions } from './pond'
import { ShaderBuilds } from './shaderBuilds'

// The Far waters nook in 3D (docs/focus/README.md): a boat on a mirror of water, the heron on its
// bow and a lantern at its stern, going down a channel that never ends. Everything that stands
// along the way is built once (farWatersKit.ts) and stood by the hundred; the water is one plane
// that shows the scene upside down and takes rings; the frame then goes through a painter's hands:
// a bloom on what glows, a palette knife over the detail, and the grain of paper.
//
// Only this file and the kit import three.js, and the painter loads them when the nook opens.

const RINGS = 20
const NOISE = /* glsl */ `
float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p){
  float a = 0.5, s = 0.0;
  for (int i = 0; i < 4; i++){ s += a * noise(p); p = p * 2.03 + vec2(17.0, 9.0); a *= 0.5; }
  return s;
}`

const SKY_VERT = /* glsl */ `
varying vec3 vDir;
void main(){
  vDir = normalize(position);
  vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_Position = p.xyww;
}`
const SKY_FRAG = /* glsl */ `
uniform vec3 uTop, uMid, uHor, uFog, uSun, uSunDir, uCloudLit, uCloudShade;
uniform float uSunSize, uGlow, uMoon, uClouds, uStars, uTime;
varying vec3 vDir;
${NOISE}
void main(){
  vec3 d = normalize(vDir);
  float h = d.y;
  vec3 col = mix(uHor, uMid, smoothstep(0.0, 0.3, h));
  col = mix(col, uTop, smoothstep(0.22, 0.95, h));
  // Stars, each with its own breath.
  vec3 g = floor(d * 190.0);
  float star = fract(sin(dot(g, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
  float tw = 0.6 + 0.4 * sin(uTime * (1.0 + star * 3.0) + star * 90.0);
  col += vec3(0.9, 0.95, 1.0) * step(0.9972, star) * tw * uStars * smoothstep(0.0, 0.25, h) * 1.6;
  // The sun or the moon, and the light round it.
  float a = acos(clamp(dot(d, uSunDir), -1.0, 1.0));
  col += uSun * uGlow * (0.3 * exp(-a * a / 0.03) + mix(0.16, 0.07, uMoon) * exp(-a / 0.4));
  float disc = smoothstep(uSunSize, uSunSize * 0.93, a);
  vec3 face = uSun * 1.3;
  if (uMoon > 0.5){
    vec2 q = (d.xy - uSunDir.xy) / uSunSize;
    float seas = fbm(q * 2.2 + 3.0);
    face = uSun * (0.62 + 0.42 * smoothstep(0.3, 0.72, seas));
  }
  col = mix(col, face, disc);
  // Clouds: long bands laid flat over the sky, lit on the side the light is.
  vec2 uv = d.xz / (h + 0.16) * 0.55 + vec2(uTime * 0.004, uTime * 0.0015);
  float c = fbm(uv * vec2(1.0, 2.2));
  float cover = smoothstep(1.0 - uClouds * 0.78, 1.0 - uClouds * 0.78 + 0.26, c + 0.18 * fbm(uv * 4.0));
  float lit = clamp(0.5 + 2.2 * (c - fbm(uv * vec2(1.0, 2.2) + uSunDir.xz * 0.09)), 0.0, 1.0);
  lit = mix(lit, 1.0, 0.55 * exp(-a * a / 0.3));
  vec3 cloud = mix(uCloudShade, uCloudLit, lit);
  col = mix(col, cloud, cover * smoothstep(0.015, 0.2, h) * (1.0 - disc * 0.7));
  // Everything meets the haze at the horizon.
  col = mix(col, uFog, 0.9 * exp(-max(h, 0.0) * 13.0));
  if (h < 0.0) col = uFog;
  gl_FragColor = vec4(col, 1.0);
}`

const WATER_VERT = /* glsl */ `
uniform mat4 textureMatrix;
varying vec4 vUv;
varying vec3 vW;
void main(){
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  vUv = textureMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * viewMatrix * w;
}`
const WATER_FRAG = /* glsl */ `
uniform sampler2D tDiffuse;
uniform vec3 color, uDeep, uShallow, uFog, uSun, uSunDir, uRingCol;
uniform float uTime, uHaze, uMirror, uCalm;
uniform vec4 uRings[${RINGS}];
varying vec4 vUv;
varying vec3 vW;
${NOISE}
float height(vec2 p){
  return 0.6 * noise(p * 0.32 + uTime * vec2(0.05, 0.03))
       + 0.3 * noise(p * 1.05 - uTime * vec2(0.08, 0.05))
       + 0.1 * noise(p * 3.4 + uTime * 0.16);
}
void main(){
  vec2 p = vW.xz;
  vec3 toEye = cameraPosition - vW;
  float dist = length(toEye);
  vec3 V = toEye / dist;
  float e = 0.18;
  float h0 = height(p);
  vec2 slope = vec2(height(p + vec2(e, 0.0)) - h0, height(p + vec2(0.0, e)) - h0) / e;
  slope *= uCalm;
  // Rings: a key, the boat's own way through the water, the end of a sentence.
  float light = 0.0;
  for (int i = 0; i < ${RINGS}; i++){
    vec4 r = uRings[i];
    float age = uTime - r.z;
    if (r.w <= 0.0 || age < 0.0 || age > 11.0) continue;
    vec2 d = p - r.xy;
    float l = length(d) + 0.0001;
    float rad = 0.35 + age * 1.15;
    float band = l - rad;
    float w = exp(-band * band * 5.0) * exp(-age * 0.42) * r.w;
    slope += (d / l) * sin(band * 6.0) * w * 1.6;
    light += exp(-band * band * 26.0) * exp(-age * 0.5) * r.w;
  }
  float near = 1.0 / (1.0 + dist * 0.035);
  vec3 N = normalize(vec3(-slope.x, 1.6, -slope.y));
  float fres = pow(1.0 - max(dot(V, N), 0.0), 3.0);
  vec4 uv = vUv;
  uv.xy += slope * 0.055 * near * uv.w;
  vec3 refl = texture2DProj(tDiffuse, uv).rgb;
  // The water's own body, in long strokes that follow its swell.
  float stroke = noise(p * vec2(0.09, 0.3) + slope * 1.5 + uTime * 0.02);
  vec3 body = mix(uDeep, uShallow, smoothstep(0.3, 0.8, stroke) * 0.45 + 0.4 * near);
  vec3 col = mix(body, refl, clamp(uMirror + (1.0 - uMirror) * fres, 0.0, 1.0));
  // The light's path, broken into dabs.
  vec3 H = normalize(uSunDir + V);
  float spec = pow(max(dot(N, H), 0.0), 260.0);
  float dab = smoothstep(0.35, 0.9, noise(p * 2.6 + uTime * 0.6));
  col += uSun * spec * (0.2 + 1.3 * dab);
  col += uRingCol * light * 0.4;
  col = mix(col, uFog, 1.0 - exp(-uHaze * uHaze * dist * dist));
  gl_FragColor = vec4(col * color, 1.0);
}`

const GLOW_VERT = /* glsl */ `
varying vec3 vC;
varying float vD;
varying vec3 vP;
void main(){
  vec4 p = vec4(position, 1.0);
  vP = position;
  #ifdef USE_INSTANCING
    p = instanceMatrix * p;
  #endif
  vec4 mv = modelViewMatrix * p;
  vD = length(mv.xyz);
  vC = vec3(1.0);
  #ifdef USE_COLOR
    vC = color;
  #endif
  #ifdef USE_INSTANCING_COLOR
    vC *= instanceColor;
  #endif
  gl_Position = projectionMatrix * mv;
}`
const GLOW_FRAG = /* glsl */ `
uniform vec3 uTint, uFog;
uniform float uGain, uHaze, uTime, uFlare;
varying vec3 vC;
varying float vD;
void main(){
  vec3 col = vC * uTint * uGain * (1.0 + uFlare);
  float f = 1.0 - exp(-uHaze * uHaze * vD * vD * 0.45);
  gl_FragColor = vec4(mix(col, uFog, f), 1.0);
}`
const FLOW_FRAG = /* glsl */ `
uniform vec3 uTint, uFog;
uniform float uHaze, uTime;
varying float vD;
varying vec3 vP;
${NOISE}
void main(){
  float across = vP.x * 1.3 + vP.z * 1.7;
  float run = noise(vec2(across * 3.0, vP.y * 0.3 + uTime * 2.4));
  float fine = noise(vec2(across * 9.0, vP.y * 0.8 + uTime * 4.0));
  float foam = smoothstep(2.5, 0.0, vP.y);
  vec3 col = uTint * (0.62 + 0.5 * run + 0.25 * fine + 0.5 * foam);
  float f = 1.0 - exp(-uHaze * uHaze * vD * vD);
  gl_FragColor = vec4(mix(col, uFog, f), 1.0);
}`
const FAR_VERT = /* glsl */ `
varying float vY;
varying float vD;
void main(){
  vec4 p = vec4(position, 1.0);
  vY = position.y;
  #ifdef USE_INSTANCING
    p = instanceMatrix * p;
  #endif
  vec4 mv = modelViewMatrix * p;
  vD = length(mv.xyz);
  gl_Position = projectionMatrix * mv;
}`
const FAR_FRAG = /* glsl */ `
uniform vec3 uTint, uFog;
uniform float uHaze;
varying float vY;
varying float vD;
void main(){
  // A ridge is a wash: its head in its own colour, its foot lost in the haze.
  float k = smoothstep(-0.05, 0.85, vY) * 0.62;
  k *= exp(-uHaze * vD * 0.22);
  gl_FragColor = vec4(mix(uFog, uTint, k), 1.0);
}`

const MOTE_VERT = /* glsl */ `
uniform float uTime, uSize, uPx, uSway, uTwinkle;
uniform vec3 uBox, uCenter, uDrift, uWind;
attribute vec4 aRnd;
varying float vA;
varying float vR;
varying float vSpin;
varying float vD;
void main(){
  vec3 p = position * uBox;
  p += uDrift * uTime * (0.5 + aRnd.x) + uWind * (0.4 + 0.6 * aRnd.y);
  p.x += sin(uTime * (0.2 + 0.5 * aRnd.z) + aRnd.w * 6.283) * uSway;
  p.z += cos(uTime * (0.17 + 0.4 * aRnd.x) + aRnd.z * 6.283) * uSway;
  p.y += sin(uTime * (0.3 + 0.3 * aRnd.y) + aRnd.x * 6.283) * uSway * 0.4;
  vec3 q = vec3(mod(p.x - uCenter.x + uBox.x * 0.5, uBox.x), mod(p.y, uBox.y), mod(p.z - uCenter.z + uBox.z * 0.5, uBox.z));
  vec3 e = q / uBox;
  vec3 w = vec3(q.x - uBox.x * 0.5 + uCenter.x, q.y + 0.05, q.z - uBox.z * 0.5 + uCenter.z);
  float edge = smoothstep(0.0, 0.12, e.x) * smoothstep(1.0, 0.88, e.x) * smoothstep(0.0, 0.12, e.z) * smoothstep(1.0, 0.88, e.z)
             * smoothstep(0.0, 0.05, e.y) * smoothstep(1.0, 0.8, e.y);
  vec4 mv = viewMatrix * vec4(w, 1.0);
  vD = -mv.z;
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp(uSize * uPx * (0.55 + 0.9 * aRnd.x) / max(0.4, -mv.z), 2.5, uPx * 0.03);
  edge *= smoothstep(1.5, 4.0, -mv.z);
  float breath = 0.3 + 0.7 * pow(0.5 + 0.5 * sin(uTime * (0.8 + 2.5 * aRnd.z) + aRnd.w * 40.0), 2.0);
  vA = edge * mix(1.0, breath, uTwinkle);
  vR = aRnd.y;
  vSpin = uTime * (0.6 + aRnd.z * 1.6) + aRnd.w * 6.283;
}`
const MOTE_FRAG = /* glsl */ `
uniform vec3 uA, uB, uFog;
uniform float uGain, uHaze, uPetal;
varying float vA;
varying float vR;
varying float vSpin;
varying float vD;
void main(){
  vec2 p = gl_PointCoord - 0.5;
  vec3 col = mix(uA, uB, vR);
  float fog = exp(-uHaze * uHaze * vD * vD);
  if (uPetal > 0.5){
    float s = sin(vSpin), c = cos(vSpin);
    p = vec2(c * p.x - s * p.y, s * p.x + c * p.y);
    p.y *= 2.0 + 1.6 * abs(sin(vSpin * 0.7));
    float a = smoothstep(0.5, 0.36, length(p) * 2.0) * vA;
    if (a < 0.02) discard;
    gl_FragColor = vec4(mix(uFog, col, fog), a);
  } else {
    float d = length(p) * 2.0;
    float a = pow(max(0.0, 1.0 - d), 2.2) * vA * fog;
    gl_FragColor = vec4(col * uGain * a, 1.0);
  }
}`
const SPARK_VERT = /* glsl */ `
uniform float uPx;
attribute float aLife;
varying float vA;
void main(){
  vec4 mv = viewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = max(1.5, 0.14 * uPx * (0.4 + 0.6 * aLife) / max(0.4, -mv.z));
  vA = aLife;
}`
const SPARK_FRAG = /* glsl */ `
uniform vec3 uA;
varying float vA;
void main(){
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float a = pow(max(0.0, 1.0 - d), 2.0) * vA;
  gl_FragColor = vec4(uA * 3.0 * a, 1.0);
}`
const HALO_FRAG = /* glsl */ `
uniform vec3 uTint;
uniform float uFlare;
varying vec2 vUv;
void main(){
  float d = length(vUv - 0.5) * 2.0;
  float a = pow(max(0.0, 1.0 - d), 2.6) * (0.5 + 0.6 * uFlare);
  gl_FragColor = vec4(uTint * a, 1.0);
}`
const UV_VERT = /* glsl */ `
varying vec2 vUv;
void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`

const POST_VERT = /* glsl */ `
varying vec2 vUv;
void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`
const BRIGHT_FRAG = /* glsl */ `
uniform sampler2D tMap;
uniform vec2 uTexel;
uniform float uThresh;
varying vec2 vUv;
void main(){
  vec3 c = vec3(0.0);
  c += texture2D(tMap, vUv + uTexel * vec2(-1.0, -1.0)).rgb;
  c += texture2D(tMap, vUv + uTexel * vec2(1.0, -1.0)).rgb;
  c += texture2D(tMap, vUv + uTexel * vec2(-1.0, 1.0)).rgb;
  c += texture2D(tMap, vUv + uTexel * vec2(1.0, 1.0)).rgb;
  c *= 0.25;
  float l = max(c.r, max(c.g, c.b));
  gl_FragColor = vec4(min(c, vec3(4.0)) * smoothstep(uThresh, uThresh + 0.5, l), 1.0);
}`
const BLUR_FRAG = /* glsl */ `
uniform sampler2D tMap;
uniform vec2 uDir;
varying vec2 vUv;
void main(){
  vec3 c = texture2D(tMap, vUv).rgb * 0.227;
  c += (texture2D(tMap, vUv + uDir * 1.385).rgb + texture2D(tMap, vUv - uDir * 1.385).rgb) * 0.316;
  c += (texture2D(tMap, vUv + uDir * 3.231).rgb + texture2D(tMap, vUv - uDir * 3.231).rgb) * 0.0703;
  gl_FragColor = vec4(c, 1.0);
}`
const FINAL_FRAG = /* glsl */ `
uniform sampler2D tScene, tBloomA, tBloomB, tPaper;
uniform vec2 uRes;
uniform float uKnife, uVeil, uBloom;
uniform vec3 uVeilCol;
varying vec2 vUv;
vec3 knife(vec2 uv){
  // A palette knife: of the four corners round a point, keep the one that varies least.
  vec2 px = 1.0 / uRes;
  vec3 best = vec3(0.0);
  float least = 1e9;
  for (int q = 0; q < 4; q++){
    vec2 s = vec2(q == 0 || q == 2 ? -1.0 : 1.0, q < 2 ? -1.0 : 1.0);
    vec3 m = vec3(0.0);
    vec3 m2 = vec3(0.0);
    for (int i = 0; i < 2; i++) for (int j = 0; j < 2; j++){
      vec3 c = texture2D(tScene, uv + s * px * (vec2(float(i), float(j)) * 1.7 + 0.4) * uKnife).rgb;
      m += c; m2 += c * c;
    }
    m *= 0.25; m2 = m2 * 0.25 - m * m;
    float v = m2.r + m2.g + m2.b;
    if (v < least){ least = v; best = m; }
  }
  return best;
}
void main(){
  vec4 paper = texture2D(tPaper, gl_FragCoord.xy / 320.0);
  // The hand is never quite steady.
  vec2 uv = vUv + (paper.rg - 0.5) * 2.4 / uRes;
  vec3 c = uKnife > 0.0 ? knife(uv) : texture2D(tScene, uv).rgb;
  c += (texture2D(tBloomA, vUv).rgb * 0.5 + texture2D(tBloomB, vUv).rgb * 0.6) * uBloom;
  // What is brighter than paper rolls off instead of clipping.
  vec3 over = max(c - 0.8, 0.0);
  c = min(c, 0.8) + over / (1.0 + 5.0 * over);
  c = mix(c, uVeilCol, uVeil);
  // The paper's tooth, and a little dark toward the corners.
  c *= 1.0 + (paper.b - 0.5) * 0.15;
  c += (paper.a - 0.5) * 0.02;
  vec2 v = vUv - 0.5;
  c *= 1.0 - 0.32 * pow(dot(v, v) * 1.9, 1.4);
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
}`

const col = (hex: string) => new Color(hex)
const rgbOf = (hex: string): [number, number, number] => {
  const n = parseInt(hex.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}
const BACK = 70
/** Metres from the channel's middle the eye may reach, to the boat's left. */
const EYE_ROOM = 6.8
const AHEAD = 360

/** One kind of thing, stood along the way cell by cell, and moved on as the boat passes. */
class Field {
  readonly meshes: InstancedMesh[] = []
  private first = NaN
  private cells: number
  private back: number
  private glowBase: Color
  constructor(
    private sc: WatersScatter,
    parts: Parts,
    mats: { lit: Material; glow: Material; flow: Material; far: Material },
  ) {
    const far = sc.place === 'far'
    this.back = far ? 400 : BACK
    this.cells = Math.ceil(((far ? 1100 : AHEAD) + this.back) / sc.every) + 1
    const cap = this.cells * sc.count
    const add = (g: BufferGeometry | undefined, m: Material) => {
      if (!g) return
      const mesh = new InstancedMesh(g, m, cap)
      mesh.frustumCulled = false
      mesh.instanceMatrix.setUsage(DynamicDrawUsage)
      this.meshes.push(mesh)
    }
    add(parts.lit, far ? mats.far : mats.lit)
    add(parts.glow, mats.glow)
    add(parts.flow, mats.flow)
    this.glowBase = sc.glow ? col(sc.glow) : new Color(1, 1, 1)
  }

  update(s: number) {
    const sc = this.sc
    const c0 = Math.floor((s - this.back) / sc.every)
    if (c0 === this.first) return
    this.first = c0
    const m = new Matrix4()
    const q = new Quaternion()
    const e = new Euler()
    const pos = new Vector3()
    const scale = new Vector3()
    const tint = new Color()
    const glow = new Color()
    let k = 0
    for (let cell = c0; cell < c0 + this.cells; cell++) {
      const r = rng(sc.seed * 7919 + cell * 104729)
      for (let i = 0; i < sc.count; i++) {
        const along = (cell + r()) * sc.every
        const side = r() < 0.5 ? -1 : 1
        const share = r() ** 1.5
        const lat = sc.near + (sc.far - sc.near) * share
        const span = sc.place === 'span'
        const size =
          sc.scale[0] + (sc.scale[1] - sc.scale[0]) * (span ? r() : 0.3 * r() + 0.7 * share) ** 1.2
        const lift = sc.lift ? sc.lift[0] + (sc.lift[1] - sc.lift[0]) * r() : 0
        // The eye rides to the boat's left: what stands there keeps clear of it.
        const room =
          sc.place === 'sides' && side < 0 && sc.wide !== 0 ? EYE_ROOM + (sc.wide ?? 1.2) * size : 0
        const tilt = sc.tilt ?? 0
        const turn = span
          ? -Math.atan(waySlope(along))
          : sc.place === 'far'
            ? Math.PI / 2 + (r() - 0.5) * 0.9
            : r() * Math.PI * 2
        e.set((r() - 0.5) * 2 * tilt, turn, (r() - 0.5) * 2 * tilt)
        pos.set(wayX(along) + (span ? 0 : side * Math.max(lat, room)), lift, -along)
        scale.setScalar(size)
        m.compose(pos, q.setFromEuler(e), scale)
        const pick = sc.tints ? sc.tints[Math.floor(r() * sc.tints.length)]! : null
        const shade = 0.9 + r() * 0.18
        tint.setRGB(1, 1, 1)
        glow.copy(this.glowBase)
        if (pick) {
          if (sc.tintGlow) {
            tint.lerp(col(pick), 0.3)
            glow.multiply(col(pick))
          } else tint.copy(col(pick))
        }
        tint.multiplyScalar(shade)
        for (const [j, mesh] of this.meshes.entries()) {
          mesh.setMatrixAt(k, m)
          mesh.setColorAt(k, j === 0 ? tint : glow)
        }
        k++
      }
    }
    for (const mesh of this.meshes) {
      mesh.count = k
      mesh.instanceMatrix.needsUpdate = true
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    }
  }

  dispose() {
    for (const mesh of this.meshes) {
      mesh.geometry.dispose()
      mesh.dispose()
    }
  }
}

/** The grain of the paper the scene is painted on: fibres one way, tooth the other. */
function paperTexture(): DataTexture {
  const N = 256
  const data = new Uint8Array(N * N * 4)
  const r = rng(4)
  const grid = (n: number) => {
    const g = new Float32Array(n * n)
    for (let i = 0; i < g.length; i++) g[i] = r()
    return (x: number, y: number) => {
      const fx = (x / N) * n
      const fy = (y / N) * n
      const xi = Math.floor(fx)
      const yi = Math.floor(fy)
      const u = fx - xi
      const v = fy - yi
      const at = (a: number, b: number) => g[(((b % n) + n) % n) * n + (((a % n) + n) % n)]!
      return (
        (at(xi, yi) * (1 - u) + at(xi + 1, yi) * u) * (1 - v) +
        (at(xi, yi + 1) * (1 - u) + at(xi + 1, yi + 1) * u) * v
      )
    }
  }
  const a = grid(8)
  const b = grid(11)
  const tooth = grid(64)
  const fibre = grid(128)
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const i = (y * N + x) * 4
      data[i] = a(x, y) * 255
      data[i + 1] = b(x, y) * 255
      data[i + 2] = (0.55 * tooth(x, y) + 0.45 * fibre(x * 0.35, y * 2)) * 255
      data[i + 3] = r() * 255
    }
  const t = new DataTexture(data, N, N, RGBAFormat, UnsignedByteType)
  t.wrapS = t.wrapT = RepeatWrapping
  t.magFilter = t.minFilter = LinearFilter
  t.needsUpdate = true
  return t
}

interface Spark {
  p: Vector3
  v: Vector3
  born: number
  life: number
}

export class WatersScene {
  private renderer: WebGLRenderer
  private scene = new Scene()
  private camera = new PerspectiveCamera(46, 1.6, 0.3, 2600)
  private hemi = new HemisphereLight(0xffffff, 0x404040, 2)
  private sun = new DirectionalLight(0xffffff, 2)
  private lamp = new PointLight(0xffc46e, 26, 16, 1.6)
  private fog = new FogExp2(0xffffff, 0.008)
  private lit = new MeshLambertMaterial({ vertexColors: true, side: DoubleSide })
  private glow: ShaderMaterial
  private lampGlow: ShaderMaterial
  private flow: ShaderMaterial
  private far: ShaderMaterial
  private sky: Mesh
  private skyMat: ShaderMaterial
  private water: Reflector
  private waterU: ShaderMaterial['uniforms']
  private rings: Vector4[] = []
  private ringAt = 0
  private boat = new Group()
  private lantern = new Group()
  private halo: Mesh
  private haloMat: ShaderMaterial
  private heron: Mesh
  private heronCanvas: HTMLCanvasElement
  private heronTex: CanvasTexture
  private heronKey = ''
  private heronLook = { from: 0, to: 0, pose: STAND as Pose }
  private fields: Field[] = []
  private motes: { points: Points; mat: ShaderMaterial; spec: WatersMotes }[] = []
  private sparks: Spark[] = []
  private sparkPoints: Points
  private sparkMat: ShaderMaterial
  private whales: Mesh[] = []
  private world: WatersWorld | null = null
  private worldId: WatersWorldId | null = null
  private pending: WatersWorldId | null = null
  private veil = 0
  private dark: boolean | null = null
  private light: WatersLight | null = null
  // The frame's way to the screen.
  private post = new Scene()
  private postCam = new OrthographicCamera(-1, 1, 1, -1, 0, 1)
  private quad: Mesh
  private rtScene: WebGLRenderTarget
  private rtA: WebGLRenderTarget
  private rtB: WebGLRenderTarget
  private rtC: WebGLRenderTarget
  private rtD: WebGLRenderTarget
  private bright: ShaderMaterial
  private blur: ShaderMaterial
  private final: ShaderMaterial
  private paper: Texture
  // The writing, and the boat it moves.
  private actor = new WatersActor()
  private s = 12
  private speed = 0.45
  private time = 0
  private lastNow = -1
  private started = -1
  private wake = 0
  private flare = 0
  private gust = new Vector3()
  private wind = new Vector3()
  private roll = 0
  private camYaw = 0
  private W = 2
  private H = 2
  private scale = 1
  private q = 1
  private slow = 0
  private lastFrame = 0
  private random = rng(99)
  private fixed: [number, number] | null = null
  /** The scene has given up moving on a machine that cannot keep up: it paints when asked. */
  private frozen = false
  /** A frame that sets everything up and draws nothing: `prepare`'s. */
  private dry = false
  /** The shader builds `prepare` started, which `dispose` waits for. */
  private builds = new ShaderBuilds()
  /** Disposed: let go once the builds have ended. */
  private gone = false
  private stale = true
  /** Says when the place changes, so the page's text can turn light or dark with it. */
  onWorld: ((id: WatersWorldId) => void) | null = null

  constructor(
    private el: HTMLCanvasElement,
    private sceneId: string,
  ) {
    this.renderer = new WebGLRenderer({
      canvas: el,
      antialias: false,
      alpha: false,
      depth: false,
      stencil: false,
      powerPreference: 'default',
      // A machine that would draw this without its graphics card gets the flat sketch instead.
      failIfMajorPerformanceCaveat: true,
    })
    const r = this.renderer
    r.setPixelRatio(1)
    r.autoClear = true
    const float =
      r.extensions.has('EXT_color_buffer_float') || r.extensions.has('EXT_color_buffer_half_float')
    const type = float ? HalfFloatType : UnsignedByteType
    const target = (samples = 0, depth = false) =>
      new WebGLRenderTarget(4, 4, {
        type,
        samples,
        depthBuffer: depth,
        minFilter: LinearFilter,
        magFilter: LinearFilter,
      })
    this.rtScene = target(4, true)
    this.rtA = target()
    this.rtB = target()
    this.rtC = target()
    this.rtD = target()

    // Paint keeps some of its colour in the shade: nothing here goes black against the light.
    this.lit.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\n  totalEmissiveRadiance += diffuseColor.rgb * 0.24;',
      )
    }
    this.scene.fog = this.fog
    this.scene.add(this.hemi, this.sun, this.sun.target)

    const shared = () => ({
      uFog: { value: new Color() },
      uHaze: { value: 0.008 },
      uTime: { value: 0 },
    })
    const glowMat = (gain: number) =>
      new ShaderMaterial({
        uniforms: {
          ...shared(),
          uTint: { value: new Color(1, 1, 1) },
          uGain: { value: gain },
          uFlare: { value: 0 },
        },
        vertexShader: GLOW_VERT,
        fragmentShader: GLOW_FRAG,
        vertexColors: true,
        side: DoubleSide,
      })
    this.glow = glowMat(2.6)
    this.lampGlow = glowMat(3)
    this.flow = new ShaderMaterial({
      uniforms: { ...shared(), uTint: { value: new Color(1, 1, 1) } },
      vertexShader: GLOW_VERT,
      fragmentShader: FLOW_FRAG,
      vertexColors: true,
      side: DoubleSide,
    })
    this.far = new ShaderMaterial({
      uniforms: { ...shared(), uTint: { value: new Color() } },
      vertexShader: FAR_VERT,
      fragmentShader: FAR_FRAG,
      side: DoubleSide,
    })

    // The sky: a dome that goes where the eye goes.
    this.skyMat = new ShaderMaterial({
      uniforms: {
        uTop: { value: new Color() },
        uMid: { value: new Color() },
        uHor: { value: new Color() },
        uFog: { value: new Color() },
        uSun: { value: new Color() },
        uSunDir: { value: new Vector3(0, 1, 0) },
        uCloudLit: { value: new Color() },
        uCloudShade: { value: new Color() },
        uSunSize: { value: 0.05 },
        uGlow: { value: 1 },
        uMoon: { value: 0 },
        uClouds: { value: 0.5 },
        uStars: { value: 0 },
        uTime: { value: 0 },
      },
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG,
      side: BackSide,
      depthWrite: false,
      depthTest: false,
      fog: false,
    })
    this.sky = new Mesh(new SphereGeometry(900, 32, 16), this.skyMat)
    this.sky.renderOrder = -10
    this.sky.frustumCulled = false
    this.scene.add(this.sky)

    // The water: one plane that shows the scene upside down.
    for (let i = 0; i < RINGS; i++) this.rings.push(new Vector4(0, 0, -100, 0))
    this.water = new Reflector(new PlaneGeometry(2600, 2600), {
      textureWidth: 4,
      textureHeight: 4,
      clipBias: 0.03,
      shader: {
        name: 'FarWater',
        uniforms: {
          color: { value: null },
          tDiffuse: { value: null },
          textureMatrix: { value: null },
          uDeep: { value: new Color() },
          uShallow: { value: new Color() },
          uFog: { value: new Color() },
          uSun: { value: new Color() },
          uSunDir: { value: new Vector3(0, 1, 0) },
          uRingCol: { value: new Color() },
          uTime: { value: 0 },
          uHaze: { value: 0.008 },
          uMirror: { value: 0.5 },
          uCalm: { value: 1 },
          uRings: { value: [] },
        },
        vertexShader: WATER_VERT,
        fragmentShader: WATER_FRAG,
      },
    })
    this.water.rotation.x = -Math.PI / 2
    this.water.frustumCulled = false
    this.waterU = (this.water.material as ShaderMaterial).uniforms
    this.waterU.uRings!.value = this.rings
    ;(this.waterU.color!.value as Color).setRGB(1, 1, 1)
    this.scene.add(this.water)

    // The boat, its lantern, and the heron on the bow.
    const hull = boat(BOAT_TINTS)
    this.boat.add(new Mesh(hull.lit!, this.lit))
    const lamp = lantern(BOAT_TINTS)
    this.lantern.add(new Mesh(lamp.lit!, this.lit), new Mesh(lamp.glow!, this.lampGlow))
    this.lantern.position.set(0, HANG.y, HANG.z)
    this.lamp.position.set(0, -0.3, 0)
    this.lantern.add(this.lamp)
    this.boat.add(this.lantern)
    this.boat.rotation.order = 'YXZ'
    this.scene.add(this.boat)
    this.haloMat = new ShaderMaterial({
      uniforms: { uTint: { value: new Color() }, uFlare: { value: 0 } },
      vertexShader: UV_VERT,
      fragmentShader: HALO_FRAG,
      blending: AdditiveBlending,
      depthWrite: false,
      transparent: true,
    })
    this.halo = new Mesh(new PlaneGeometry(3.4, 3.4), this.haloMat)
    this.halo.renderOrder = 6
    this.scene.add(this.halo)

    this.heronCanvas = document.createElement('canvas')
    this.heronCanvas.width = this.heronCanvas.height = 512
    this.heronTex = new CanvasTexture(this.heronCanvas)
    this.heronTex.colorSpace = SRGBColorSpace
    const card = new PlaneGeometry(HERON_CARD, HERON_CARD)
    card.translate(0, HERON_CARD / 2 - HERON_CARD * (12 / 384), 0)
    this.heron = new Mesh(
      card,
      new MeshBasicMaterial({
        map: this.heronTex,
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
        alphaTest: 0.02,
      }),
    )
    this.heron.renderOrder = 5
    this.scene.add(this.heron)

    // Sparks: what a key wakes from the lantern, and what a goal sends up.
    const sg = new BufferGeometry()
    sg.setAttribute(
      'position',
      new BufferAttribute(new Float32Array(SPARKS * 3), 3).setUsage(DynamicDrawUsage),
    )
    sg.setAttribute(
      'aLife',
      new BufferAttribute(new Float32Array(SPARKS), 1).setUsage(DynamicDrawUsage),
    )
    this.sparkMat = new ShaderMaterial({
      uniforms: { uPx: { value: 600 }, uA: { value: new Color() } },
      vertexShader: SPARK_VERT,
      fragmentShader: SPARK_FRAG,
      blending: AdditiveBlending,
      depthWrite: false,
      transparent: true,
    })
    this.sparkPoints = new Points(sg, this.sparkMat)
    this.sparkPoints.frustumCulled = false
    this.sparkPoints.renderOrder = 7
    this.scene.add(this.sparkPoints)

    // The frame's last pass through the painter's hands.
    const tri = new BufferGeometry()
    tri.setAttribute(
      'position',
      new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3),
    )
    tri.setAttribute('uv', new BufferAttribute(new Float32Array([0, 0, 2, 0, 0, 2]), 2))
    const pass = (frag: string, uniforms: ShaderMaterial['uniforms']) =>
      new ShaderMaterial({
        uniforms,
        vertexShader: POST_VERT,
        fragmentShader: frag,
        depthTest: false,
        depthWrite: false,
      })
    this.bright = pass(BRIGHT_FRAG, {
      tMap: { value: null },
      uTexel: { value: new Vector2() },
      uThresh: { value: float ? 0.92 : 0.84 },
    })
    this.blur = pass(BLUR_FRAG, { tMap: { value: null }, uDir: { value: new Vector2() } })
    this.paper = paperTexture()
    this.final = pass(FINAL_FRAG, {
      tScene: { value: null },
      tBloomA: { value: null },
      tBloomB: { value: null },
      tPaper: { value: this.paper },
      uRes: { value: new Vector2(2, 2) },
      uKnife: { value: 1 },
      uVeil: { value: 0 },
      uBloom: { value: 1 },
      uVeilCol: { value: new Color() },
    })
    this.quad = new Mesh(tri, this.final)
    this.quad.frustumCulled = false
    this.post.add(this.quad)
  }

  // ---------------------------------------------------------------- places

  /** Stands a place's things along the way and fills its air. */
  private enter(id: WatersWorldId) {
    for (const f of this.fields) {
      for (const m of f.meshes) this.scene.remove(m)
      f.dispose()
    }
    for (const m of this.motes) {
      this.scene.remove(m.points)
      m.points.geometry.dispose()
      m.mat.dispose()
    }
    for (const w of this.whales) {
      this.scene.remove(w)
      w.geometry.dispose()
    }
    this.fields = []
    this.motes = []
    this.whales = []
    const world = worldOf(id)
    this.world = world
    this.worldId = id
    const mats = { lit: this.lit, glow: this.glow, flow: this.flow, far: this.far }
    for (const sc of world.scatter) {
      // Two scatters may stand the same thing (a gate over the channel, gates far off): each
      // builds its own, since a field lets go of its solids when the boat leaves the place.
      const parts = build(sc.prop, world.tints)
      const f = new Field(sc, parts, mats)
      f.update(this.s)
      for (const m of f.meshes) this.scene.add(m)
      this.fields.push(f)
    }
    ;(this.far.uniforms.uTint!.value as Color).set(world.tints.ridge ?? world.day.fog)
    const fall = this.flow.uniforms.uTint!.value as Color
    if (world.tints.fall) fall.set(world.tints.fall)
    else fall.setRGB(1, 1, 1)
    for (const spec of world.motes) {
      const n = spec.count
      const pos = new Float32Array(n * 3)
      const rnd = new Float32Array(n * 4)
      const r = rng(n + spec.size * 1000)
      for (let i = 0; i < n * 3; i++) pos[i] = r()
      for (let i = 0; i < n * 4; i++) rnd[i] = r()
      const g = new BufferGeometry()
      g.setAttribute('position', new BufferAttribute(pos, 3))
      g.setAttribute('aRnd', new BufferAttribute(rnd, 4))
      const petal = spec.kind === 'petal'
      const mat = new ShaderMaterial({
        uniforms: {
          uTime: { value: 0 },
          uSize: { value: spec.size },
          uPx: { value: 600 },
          uSway: { value: spec.sway },
          uTwinkle: { value: petal ? 0 : 1 },
          uBox: { value: new Vector3(44, spec.height, 60) },
          uCenter: { value: new Vector3() },
          uDrift: { value: new Vector3(...spec.drift) },
          uWind: { value: new Vector3() },
          uA: { value: col(spec.colors[0]) },
          uB: { value: col(spec.colors[1]) },
          uFog: { value: new Color() },
          uGain: { value: spec.gain },
          uHaze: { value: 0.008 },
          uPetal: { value: petal ? 1 : 0 },
        },
        vertexShader: MOTE_VERT,
        fragmentShader: MOTE_FRAG,
        blending: petal ? NormalBlending : AdditiveBlending,
        transparent: true,
        depthWrite: false,
      })
      const points = new Points(g, mat)
      points.frustumCulled = false
      points.renderOrder = 4
      this.scene.add(points)
      this.motes.push({ points, mat, spec })
    }
    if (world.whales) {
      const g = whale(world.tints)
      for (let i = 0; i < 2; i++) {
        const w = new Mesh(i ? g.clone() : g, this.lit)
        w.scale.setScalar(i ? 24 : 34)
        w.frustumCulled = false
        this.scene.add(w)
        this.whales.push(w)
      }
    }
    this.light = null
    this.onWorld?.(id)
  }

  /** Sets every colour in the scene from one light. */
  private shine(l: WatersLight) {
    this.light = l
    const fog = col(l.fog)
    const sun = col(l.sun)
    const az = (l.sunAt[0] * Math.PI) / 180
    const el = (l.sunAt[1] * Math.PI) / 180
    const dir = new Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el))
    const s = this.skyMat.uniforms
    ;(s.uTop!.value as Color).set(l.sky[0])
    ;(s.uMid!.value as Color).set(l.sky[1])
    ;(s.uHor!.value as Color).set(l.sky[2])
    ;(s.uFog!.value as Color).copy(fog)
    ;(s.uSun!.value as Color).copy(sun)
    ;(s.uSunDir!.value as Vector3).copy(dir)
    ;(s.uCloudLit!.value as Color).set(l.cloud[0])
    ;(s.uCloudShade!.value as Color).set(l.cloud[1])
    s.uSunSize!.value = l.sunSize
    s.uGlow!.value = l.glow
    s.uMoon!.value = l.moon ? 1 : 0
    s.uClouds!.value = l.clouds
    s.uStars!.value = l.stars
    const w = this.waterU
    ;(w.uDeep!.value as Color).set(l.water[0])
    ;(w.uShallow!.value as Color).set(l.water[1])
    ;(w.uFog!.value as Color).copy(fog)
    ;(w.uSun!.value as Color).copy(sun).multiplyScalar(l.glow)
    ;(w.uSunDir!.value as Vector3).copy(dir)
    ;(w.uRingCol!.value as Color).set(l.ring)
    w.uHaze!.value = l.haze
    w.uMirror!.value = l.mirror
    this.fog.color.copy(fog)
    this.fog.density = l.haze
    this.hemi.color.set(l.hemi[0])
    this.hemi.groundColor.set(l.hemi[1])
    this.hemi.intensity = l.light[0]
    this.sun.color.copy(sun)
    this.sun.intensity = l.light[1]
    this.sun.position.copy(dir).multiplyScalar(100)
    this.lamp.color.set(l.lamp)
    this.lamp.intensity = l.dark ? 34 : 14
    for (const m of [this.glow, this.lampGlow, this.flow, this.far]) {
      ;(m.uniforms.uFog!.value as Color).copy(fog)
      m.uniforms.uHaze!.value = l.haze
    }
    ;(this.lampGlow.uniforms.uTint!.value as Color).set(l.lamp)
    ;(this.haloMat.uniforms.uTint!.value as Color).set(l.lamp).multiplyScalar(l.dark ? 0.9 : 0.5)
    ;(this.sparkMat.uniforms.uA!.value as Color).set(l.lamp)
    ;(this.final.uniforms.uVeilCol!.value as Color).copy(fog)
    for (const m of this.motes) {
      ;(m.mat.uniforms.uFog!.value as Color).copy(fog)
      m.mat.uniforms.uHaze!.value = l.haze
    }
    this.heronKey = ''
  }

  // ---------------------------------------------------------------- the writing

  private ring(x: number, z: number, strength: number) {
    this.rings[this.ringAt]!.set(x, z, this.time, strength)
    this.ringAt = (this.ringAt + 1) % RINGS
  }

  private forward() {
    const y = this.boat.rotation.y
    return new Vector3(-Math.sin(y), 0, -Math.cos(y))
  }

  private spark(from: Vector3, v: Vector3, life: number) {
    if (this.sparks.length >= SPARKS) this.sparks.shift()
    this.sparks.push({ p: from.clone(), v, born: this.time, life })
  }

  /** A key: a ring somewhere on the water ahead, and a spark out of the lantern. */
  typed(now: number, _key = '') {
    this.actor.typed(now)
    const r = this.random
    const f = this.forward()
    const side = new Vector3(-f.z, 0, f.x)
    const p = this.boat.position
      .clone()
      .addScaledVector(f, 1 + r() * 16)
      .addScaledVector(side, (r() - 0.5) * 20)
    this.ring(p.x, p.z, 0.55 + r() * 0.3)
    const at = this.lantern.getWorldPosition(new Vector3())
    at.y -= 0.3
    this.spark(
      at,
      new Vector3((r() - 0.5) * 0.5, 0.5 + r() * 0.5, (r() - 0.5) * 0.5),
      2.4 + r() * 1.5,
    )
  }

  /** The end of a sentence: a wide ring off the bow, and the lantern flares. */
  ripple(now: number) {
    this.actor.typed(now)
    const p = this.boat.position.clone().addScaledVector(this.forward(), 2.9)
    this.ring(p.x, p.z, 1.5)
    this.flare = 1
  }

  /** A new paragraph: a gust across the water. */
  paragraph(now: number) {
    this.actor.typed(now)
    const f = this.forward()
    this.gust.set(-f.z, 0, f.x).multiplyScalar(5).addScaledVector(f, 1.5)
    this.roll += 0.05
  }

  /** A goal or a sprint's end: the heron takes a turn of the sky and the lantern throws sparks. */
  celebrate(now: number) {
    this.actor.celebrate(now)
    this.flare = 1.6
    const r = this.random
    const at = this.lantern.getWorldPosition(new Vector3())
    for (let i = 0; i < 70; i++) {
      const a = r() * Math.PI * 2
      const out = 0.4 + r() * 2.2
      this.spark(
        at,
        new Vector3(Math.cos(a) * out, 1.2 + r() * 3.4, Math.sin(a) * out),
        3 + r() * 4,
      )
    }
  }

  /** Puts the boat `metres` down the way at once: for a thumbnail, or a test. */
  warp(metres: number) {
    this.s = metres
  }

  /** Shows one place at once, with no mist to cross, on a canvas of a set size: a thumbnail's. */
  show(id: WatersWorldId, width: number, height: number) {
    this.sceneId = id
    this.pending = null
    this.veil = 0
    if (this.worldId !== id) this.enter(id)
    this.fixed = [width, height]
    this.resize(1)
  }

  get place(): WatersWorldId | null {
    return this.worldId
  }

  // ---------------------------------------------------------------- frames

  resize(scale: number) {
    const r = this.fixed
      ? { width: this.fixed[0], height: this.fixed[1] }
      : this.el.getBoundingClientRect()
    this.scale = scale
    const k = scale * this.q
    this.W = Math.max(2, Math.round(r.width * k))
    this.H = Math.max(2, Math.round(r.height * k))
    this.renderer.setSize(this.W, this.H, false)
    this.camera.aspect = this.W / this.H
    this.camera.updateProjectionMatrix()
    this.rtScene.setSize(this.W, this.H)
    const half = (v: number, by: number) => Math.max(2, Math.round(v / by))
    this.water.getRenderTarget().setSize(half(this.W, 2), half(this.H, 2))
    this.rtA.setSize(half(this.W, 4), half(this.H, 4))
    this.rtB.setSize(half(this.W, 4), half(this.H, 4))
    this.rtC.setSize(half(this.W, 8), half(this.H, 8))
    this.rtD.setSize(half(this.W, 8), half(this.H, 8))
    this.stale = true
    ;(this.final.uniforms.uRes!.value as Vector2).set(this.W, this.H)
  }

  /** Paints fewer pixels, step by step, when frames come slower than about 20 a second. */
  private pace() {
    const t = performance.now()
    const gap = t - this.lastFrame
    this.lastFrame = t
    if (gap > 1500 || this.frozen) return
    // A frame that takes four times too long counts four times.
    this.slow = Math.max(0, this.slow + (gap > 130 ? 4 : gap > 50 ? 1 : -0.5))
    if (this.slow <= 24) return
    this.slow = 0
    if (this.q > 0.45) {
      this.q = Math.max(0.45, this.q * 0.7)
      this.resize(this.scale)
    } else {
      // Even small it cannot keep up: better a still picture than a page that lags.
      this.frozen = true
      this.stale = true
    }
  }

  /**
   * Gets the scene ready before its first frame: enters the place, then has every shader built.
   * Where the browser can build them aside, the page stays free meanwhile; either way the first
   * frame then comes at once. Gives up waiting after a few seconds and lets the frame do it.
   */
  async prepare(now: number, opts: PaintOptions) {
    this.dry = true
    try {
      this.frame(now, opts)
    } finally {
      this.dry = false
    }
    const r = this.renderer
    const built = (p: Promise<unknown>) => this.builds.wait(p, 6000)
    r.setRenderTarget(this.rtScene)
    await built(r.compileAsync(this.scene, this.camera))
    for (const [mat, to] of [
      [this.bright, this.rtA],
      [this.blur, this.rtA],
      [this.final, null],
    ] as const) {
      // Left while the shaders built: the rest is not wanted.
      if (this.gone) return
      this.quad.material = mat
      r.setRenderTarget(to)
      await built(r.compileAsync(this.post, this.postCam))
    }
    if (this.gone) return
    r.setRenderTarget(null)
    // The wait is not a slow frame.
    this.lastFrame = 0
    this.slow = 0
  }

  frame(now: number, opts: PaintOptions) {
    if (this.lastNow < 0) {
      this.lastNow = now
      this.started = now
    }
    const dt = Math.min(0.1, Math.max(0, now - this.lastNow))
    this.lastNow = now
    this.pace()
    // Frozen, the picture is only painted again when the place, the theme or the size changes.
    const wanted = watersWorldAt(this.sceneId, opts.day ?? 0, now - this.started)
    if (this.frozen) {
      if (wanted !== this.worldId) {
        this.enter(wanted)
        this.stale = true
      }
      if (this.dark !== opts.dark) this.stale = true
      if (!this.stale) return
    }
    this.stale = false
    const still = opts.still || this.frozen
    if (!still) this.time += dt

    // The place: the backdrop's own, or the crossing's next, reached through a bank of mist.
    const want = watersWorldAt(this.sceneId, opts.day ?? 0, now - this.started)
    if (!this.worldId) this.enter(want)
    else if (want !== this.worldId && !this.pending) this.pending = want
    if (this.pending) {
      this.veil = Math.min(1, this.veil + dt / 4)
      if (this.veil >= 1) {
        this.enter(this.pending)
        this.pending = null
      }
    } else this.veil = Math.max(0, this.veil - dt / 5)
    const world = this.world!
    if (this.dark !== opts.dark || !this.light) {
      this.dark = opts.dark
      this.shine(opts.dark ? world.night : world.day)
    }
    const l = this.light!

    // The boat: the writing is its wind.
    const heat = this.actor.heat(now)
    const idle = this.actor.idle(now)
    const target = still ? 0 : boatSpeed(heat, idle)
    this.speed += (target - this.speed) * Math.min(1, dt * 0.5)
    const step = this.speed * dt
    this.s += step
    this.wake += step
    const t = this.time
    const yaw = -Math.atan(waySlope(this.s))
    this.roll *= Math.exp(-dt * 1.2)
    this.boat.position.set(wayX(this.s), 0.02 * Math.sin(t * 0.9) - 0.01, -this.s)
    this.boat.rotation.set(
      0.012 * Math.sin(t * 0.7 + 1) - 0.01 * (this.speed / 3),
      yaw,
      0.02 * Math.sin(t * 0.55) + this.roll * Math.sin(t * 2.4),
    )
    this.boat.updateMatrixWorld(true)
    const f = this.forward()
    const side = new Vector3(-f.z, 0, f.x)
    if (this.wake > 1.7) {
      this.wake = 0
      const bow = this.boat.position.clone().addScaledVector(f, 2.5)
      this.ring(bow.x, bow.z, 0.42)
    }
    this.flare *= Math.exp(-dt * 1.5)
    this.lantern.rotation.set(
      0.07 * Math.sin(t * 1.3) + this.flare * 0.12 * Math.sin(t * 9),
      0,
      0.05 * Math.sin(t * 1.1 + 2),
    )
    this.gust.multiplyScalar(Math.exp(-dt * 0.9))
    this.wind.addScaledVector(this.gust, dt)

    // The eye: behind the boat and to its left, so the boat sits right of the page.
    const cam = this.camera
    this.camYaw += (yaw - this.camYaw) * Math.min(1, dt * 0.6)
    const cf = new Vector3(-Math.sin(this.camYaw), 0, -Math.cos(this.camYaw))
    const cs = new Vector3(-cf.z, 0, cf.x)
    const narrow = Math.min(1, Math.max(0, (1.25 - cam.aspect) / 0.6))
    const breathe = still ? 0 : Math.sin(t * 0.07)
    cam.position
      .copy(this.boat.position)
      .addScaledVector(cs, -4.7 + 2.6 * narrow + 0.7 * breathe)
      .addScaledVector(cf, -9.6 - 3 * narrow)
    cam.position.y = 3.3 + 0.9 * narrow + 0.3 * Math.sin(t * 0.05 + 1)
    const look = this.boat.position
      .clone()
      .addScaledVector(cf, 7)
      .addScaledVector(cs, -1.2 + 1.2 * narrow)
    look.y = 1.3
    cam.lookAt(look)
    cam.updateMatrixWorld(true)
    this.sky.position.copy(cam.position)
    this.water.position.set(cam.position.x, 0, cam.position.z)

    for (const fld of this.fields) fld.update(this.s)
    this.whalesAt(t, f, side)
    this.heronAt(now, t, f, side, l)

    // The lantern's halo faces the eye.
    this.lantern.getWorldPosition(this.halo.position)
    this.halo.position.y -= 0.3
    this.halo.quaternion.copy(cam.quaternion)

    // What drifts keeps a box of air round the eye.
    const px = this.H / (2 * Math.tan((cam.fov * Math.PI) / 360))
    const centre = cam.position.clone().addScaledVector(cf, 22)
    for (const m of this.motes) {
      const u = m.mat.uniforms
      u.uTime!.value = t
      u.uPx!.value = px
      ;(u.uCenter!.value as Vector3).copy(centre)
      ;(u.uWind!.value as Vector3).copy(this.wind)
    }
    this.sparksAt(dt, px)

    this.skyMat.uniforms.uTime!.value = t
    this.waterU.uTime!.value = t
    this.waterU.uCalm!.value = 0.75 + 0.5 * heat
    this.glow.uniforms.uFlare!.value = 0.08 * Math.sin(t * 0.8)
    this.lampGlow.uniforms.uFlare!.value = this.flare + 0.06 * Math.sin(t * 7.3) * Math.sin(t * 3.1)
    this.haloMat.uniforms.uFlare!.value = this.flare
    this.flow.uniforms.uTime!.value = t
    this.lamp.intensity = (l.dark ? 34 : 14) * (1 + this.flare)

    if (!this.dry) this.draw()
  }

  private whalesAt(t: number, f: Vector3, side: Vector3) {
    for (const [i, w] of this.whales.entries()) {
      const u = (t / 210 + i * 0.47) % 1
      w.position
        .copy(this.boat.position)
        .addScaledVector(f, 175 - 45 * i)
        .addScaledVector(side, -190 + 380 * u + 30 * i)
      w.position.y = 30 + 15 * i + 4 * Math.sin(t * 0.21 + i)
      w.rotation.set(
        0.07 * Math.sin(t * 0.33 + i),
        this.boat.rotation.y - Math.PI / 2,
        0.06 * Math.sin(t * 0.4),
      )
    }
  }

  /** The heron: on the bow, looking about; asleep after a long pause; round the sky after a goal. */
  private heronAt(now: number, t: number, f: Vector3, side: Vector3, l: WatersLight) {
    const cam = this.camera
    const perch = this.boat.localToWorld(new Vector3(0, PERCH.y, PERCH.z))
    const u = this.actor.flying(now)
    const idle = this.actor.idle(now)
    let pose: Pose
    let facing: number
    const right = new Vector3().setFromMatrixColumn(cam.matrixWorld, 0)
    if (u >= 0) {
      const at = heronFlight(u)
      const next = heronFlight(Math.min(1, u + 0.01))
      const flap = blend(FLY_DOWN, FLY_UP, 0.5 + 0.5 * Math.sin(t * 7.5))
      pose = blend(STAND, flap, at.open)
      const move = new Vector3()
        .addScaledVector(side, next.x - at.x)
        .addScaledVector(f, next.z - at.z)
      perch.addScaledVector(side, at.x).addScaledVector(f, at.z)
      perch.y += at.y
      if (at.open > 0.3) facing = move.dot(right) >= 0 ? 1 : -1
      else facing = f.dot(right) >= 0 ? 1 : -1
    } else {
      // Now and then it looks up, watches the water, or preens.
      const look = this.heronLook
      if (t > look.to + 5 + 9 * this.random()) {
        look.from = t
        look.to = t + 3 + 4 * this.random()
        look.pose = [LOOK_UP, WATCH, PREEN, WATCH][Math.floor(this.random() * 4)]!
      }
      const k = Math.min(1, (t - look.from) / 1.2, (look.to - t) / 1.2)
      const e = k <= 0 ? 0 : k * k * (3 - 2 * k)
      pose = blend(blend(STAND, look.pose, e), REST, idle)
      facing = f.dot(right) >= 0 ? 1 : -1
    }
    this.heron.position.copy(perch)
    this.heron.rotation.set(0, Math.atan2(cam.position.x - perch.x, cam.position.z - perch.z), 0)
    this.heron.scale.set(facing, 1, 1)
    const breath = Math.round(Math.sin(t * 1.1) * 2)
    const key = JSON.stringify(pose) + breath
    if (key === this.heronKey) return
    this.heronKey = key
    const c = this.heronCanvas.getContext('2d')!
    const S = this.heronCanvas.width / 384
    c.setTransform(1, 0, 0, 1, 0, 0)
    c.clearRect(0, 0, this.heronCanvas.width, this.heronCanvas.height)
    c.setTransform(S, 0, 0, S, 190 * S, 372 * S)
    const tones = heronTones(rgbOf(l.ink), rgbOf(l.air), rgbOf(l.sun), l.dark)
    paintHeron(c, heronIn(pose), tones, { tone: l.dark ? l.lamp : l.sun, dx: 2.5, dy: -2.5 })
    this.heronTex.needsUpdate = true
  }

  private sparksAt(dt: number, px: number) {
    const pos = this.sparkPoints.geometry.getAttribute('position') as BufferAttribute
    const life = this.sparkPoints.geometry.getAttribute('aLife') as BufferAttribute
    this.sparks = this.sparks.filter((s) => this.time - s.born < s.life)
    let i = 0
    for (const s of this.sparks) {
      s.v.multiplyScalar(Math.exp(-dt * 0.7))
      s.v.y += 0.25 * dt
      s.p.addScaledVector(s.v, dt).addScaledVector(this.gust, dt * 0.3)
      const u = (this.time - s.born) / s.life
      pos.setXYZ(i, s.p.x, s.p.y, s.p.z)
      life.setX(i, Math.min(1, u * 8) * (1 - u) ** 1.5)
      i++
    }
    this.sparkPoints.geometry.setDrawRange(0, i)
    pos.needsUpdate = true
    life.needsUpdate = true
    this.sparkMat.uniforms.uPx!.value = px
  }

  private run(mat: ShaderMaterial, to: WebGLRenderTarget | null) {
    this.quad.material = mat
    this.renderer.setRenderTarget(to)
    this.renderer.render(this.post, this.postCam)
  }

  private draw() {
    const r = this.renderer
    r.setRenderTarget(this.rtScene)
    r.render(this.scene, this.camera)
    // What glows spreads: twice, the second wider.
    const b = this.bright.uniforms
    b.tMap!.value = this.rtScene.texture
    ;(b.uTexel!.value as Vector2).set(1 / this.W, 1 / this.H)
    this.run(this.bright, this.rtA)
    const blur = (from: WebGLRenderTarget, to: WebGLRenderTarget, x: number, y: number) => {
      this.blur.uniforms.tMap!.value = from.texture
      ;(this.blur.uniforms.uDir!.value as Vector2).set(x / from.width, y / from.height)
      this.run(this.blur, to)
    }
    blur(this.rtA, this.rtB, 1, 0)
    blur(this.rtB, this.rtA, 0, 1)
    blur(this.rtA, this.rtD, 1.6, 0)
    blur(this.rtD, this.rtC, 0, 1.6)
    blur(this.rtC, this.rtD, 2.2, 0)
    blur(this.rtD, this.rtC, 0, 2.2)
    const u = this.final.uniforms
    u.tScene!.value = this.rtScene.texture
    u.tBloomA!.value = this.rtA.texture
    u.tBloomB!.value = this.rtC.texture
    u.uKnife!.value = this.q > 0.7 ? Math.max(1, this.H / 900) : 0
    const v = this.veil
    u.uVeil!.value = v * v * (3 - 2 * v)
    this.run(this.final, null)
  }

  dispose() {
    if (this.gone) return
    this.gone = true
    // A shader build still running reads what is let go here: wait for it to end.
    this.builds.whenIdle(() => this.release())
  }

  private release() {
    for (const f of this.fields) f.dispose()
    for (const m of this.motes) {
      m.points.geometry.dispose()
      m.mat.dispose()
    }
    this.scene.traverse((o) => {
      const mesh = o as Mesh
      mesh.geometry?.dispose()
    })
    for (const m of [
      this.lit,
      this.glow,
      this.lampGlow,
      this.flow,
      this.far,
      this.skyMat,
      this.haloMat,
      this.sparkMat,
    ])
      m.dispose()
    for (const m of [this.bright, this.blur, this.final]) m.dispose()
    ;(this.heron.material as Material).dispose()
    this.heronTex.dispose()
    this.paper.dispose()
    for (const t of [this.rtScene, this.rtA, this.rtB, this.rtC, this.rtD]) t.dispose()
    this.water.dispose()
    this.renderer.dispose()
    // Let the old canvas finish fading out before its context goes.
    const r = this.renderer
    setTimeout(() => r.forceContextLoss(), 4000)
  }
}

const SPARKS = 120
/** The heron's card, in metres: the bird stands about 1.75 m on it, a little larger than life. */
const HERON_CARD = (384 / 306) * 1.75
