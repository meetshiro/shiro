import type { PaintOptions } from './pond'
import { SERIES_FADE, SERIES_HOLD, type MonetScene, type Particles, type Region } from './monet'
import { loadPainting } from './paintings'

// The Monet painter (docs/focus/README.md): the painting itself, untouched, moved by a shader
// through soft masks drawn for it. Every brushstroke stays Monet's: nothing is repainted, the paint
// is only displaced by a few pixels and lit.
//
// - It arrives the way it was made: the toned canvas, then its masses washed in, then the strokes,
//   the darks first and the lights last. Then it starts to breathe.
// - Water shivers sideways, takes rings in perspective and lets Monet's own dabs of light twinkle.
//   Mist, fog and steam drift for good (the paint streams with the wind, in two crossed phases, so
//   it never has to snap back) and breathe. Grass, reeds and leaves sway.
// - The masks follow the painting's tones, so a locomotive stays put under its steam and the sky
//   holds still between the trees.
// - A light rakes the paint from the upper left and wanders, so its thickness shows as it does on
//   a wall; the day's words are the hour, from a cool morning through the painting as it hangs to
//   gold at the day's goal and a rose dusk past it, and in the Ink theme the painting is seen by
//   moonlight, with fireflies in the gardens.
// - The pointer moves the eye a little: what is near shifts more than what is far.
//
// The writing touches it lightly: a key drops a ring on the water (or stirs the leaves where there
// is none), a new paragraph sends a gust across, a sentence's end passes a band of light that
// catches the paint, and a goal or a sprint's end fills it with light and brings the next painting
// of the series through, stroke by stroke. A series (the Stacks of Wheat) also turns by itself
// over a session. Left alone for PAUSE seconds the painting settles until it is all but a canvas
// again, and the next key wakes it with a breath of wind. The canvas fills the screen and drifts
// slowly across the painting; a few things (motes of light, fireflies, poppy petals, snow) live on
// a second canvas over it.

/** How long a painting takes to arrive, in seconds; half that once it has been seen this session. */
export const ARRIVAL = 6.5
/** How long without a key before the painting settles, in seconds. */
export const PAUSE = 40

const VS = `attribute vec2 p;varying vec2 v;void main(){v=p*.5+.5;v.y=1.-v.y;gl_Position=vec4(p,0,1);}`

const FS = `precision highp float;varying vec2 v;
uniform sampler2D A,B,M,U,N;
uniform float t,mixv,arr,plain,amt,mv,glint,dark,bloom,heat,tilt,sweep,la,stir,nr;
uniform vec2 sc,of,asp,wind,px,gust,fa,fb,par;uniform vec3 g0,g1,hi,lo;uniform vec3 rip[8];
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return texture2D(N,(i+f+.5)/256.).r;}
vec2 n2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return texture2D(N,(i+f+.5)/256.).gb;}
float fbm(vec2 p){float s=0.,a=.5;for(int i=0;i<3;i++){s+=a*n(p);p=p*2.03+17.;a*=.5;}return s*1.143;}
float lum(vec3 c){return dot(c,vec3(.3,.55,.15));}
vec2 fit(vec2 u,vec2 f){return (u-.5)*f+.5;}
float stroke(vec2 u){vec2 r=mat2(.8,-.6,.6,.8)*(u+(n2(u*5.)-.5)*.09);return fbm(r*vec2(19.,8.))*.7+n(r*vec2(66.,24.))*.3;}
void main(){
 vec2 uv=v*sc+of+par*vec2(.0045,.003)*(.4+1.2*v.y);vec4 m=texture2D(M,uv);float k=amt*mv,live=.8+.45*heat;
 float gx=(uv.x+uv.y*.15-gust.x)*3.4,gw=gust.y*exp(-gx*gx);
 vec2 d=vec2(0);
 if(m.r>.004){float wx=fbm(vec2(uv.x*2.5,uv.y*55.-t*.55))-.5,wy=fbm(vec2(uv.x*7.,uv.y*24.+t*.25))-.5;
  d+=vec2(wx*.0078,wy*.0027)*m.r;
  d.x+=(n(vec2(uv.x*34.-t*2.2,uv.y*260.))-.5)*.005*gw*m.r;}
 if(m.g>.004){vec2 q=uv*2.2+vec2(t*.012,-t*.018);d+=(vec2(fbm(q),fbm(q+9.))-.5)*.007*m.g;}
 if(m.b>.004){float g=.5+.5*sin(uv.x*3.-t*.45);g=g*g*live+stir+gw*1.7;
  d.x+=(sin(t*1.3+uv.y*28.+fbm(uv*6.)*6.)*.0018+(fbm(vec2(uv.x*4.-t*.35,uv.y*9.))-.5)*.008*g+gw*.0035)*m.b;
  d.y+=cos(t*1.1+uv.x*22.)*.0009*m.b;}
 float rl=0.;
 if(nr>0.)for(int i=0;i<8;i++){vec3 r=rip[i];float age=t-r.z;if(r.z<0.||age>5.||age<0.)continue;
  vec2 dv=(uv-r.xy)*asp;dv.y/=tilt;float dist=length(dv)/(.5+r.y),R=age*.07+.003;
  float ring=sin((dist-R)*190.)*exp(-age*.7)*exp(-abs(dist-R)*44.)*smoothstep(0.,.15,age);
  d+=normalize(dv+1e-5)*vec2(1.,tilt)*ring*.0046*m.r;rl+=ring;}
 d*=k;
 vec2 ua=uv+d,ub=ua;float w=0.;
 if(m.g>.004&&k>0.){
  vec2 F=(wind+(n2(uv*3.+vec2(0.,t*.03))-.5)*length(wind)*1.5)*m.g*k*live*(1.+gw*2.+bloom*1.6);
  float ph=t/10.+n(uv*2.3),p0=fract(ph);w=abs(1.-2.*p0);
  ua=uv+d-F*(p0-.5)*10.;ub=uv+d-F*(fract(ph+.5)-.5)*10.;}
 vec3 c0=texture2D(A,fit(ua,fa)).rgb,c=c0;
 if(w>0.)c=mix(c,texture2D(A,fit(ub,fa)).rgb,w);
 if(mixv>0.){vec3 c2=texture2D(B,fit(ua,fb)).rgb;if(w>0.)c2=mix(c2,texture2D(B,fit(ub,fb)).rgb,w);
  float o=stroke(uv);c=mix(c,c2,smoothstep(o-.11,o+.11,mix(-.12,1.12,mixv)));}
 float L0=lum(c0),bx=uv.x+uv.y*.35-(sweep*1.9-.4),band=sweep<0.?0.:exp(-bx*bx*24.)*sin(sweep*3.1416);
 vec2 gr=vec2(lum(texture2D(A,fit(ua,fa)+vec2(px.x,0.)).rgb),lum(texture2D(A,fit(ua,fa)+vec2(0.,px.y)).rgb))-L0;
 c*=1.+clamp(dot(gr,vec2(cos(la),sin(la)))*1.3,-.13,.13)*(1.-mixv)*(1.+.8*band);
 float L=lum(c);
 if(m.g>.01){float veil=fbm(uv*3.+vec2(-t*.02,t*.008))*(.75+.25*sin(t*.07));c=mix(c,vec3(L)*1.05+.03,m.g*veil*.2*amt);}
 if(m.r*glint>.01){float hl=L0-lum(texture2D(U,fit(uv,fa)).rgb);
  float s=n(vec2(uv.x*60.+t*.3,uv.y*230.-t*.45))*n(vec2(uv.x*84.-t*.25,uv.y*300.+t*.5));
  c+=smoothstep(.34,.6,s)*smoothstep(.03,.15,hl)*m.r*glint*amt*(.45+.8*band+.5*bloom)*.4*vec3(1.,.96,.86);}
 c+=rl*.085*m.r*amt*vec3(1.,.98,.94);
 c*=1.-.07*gw*m.r*amt;
 c+=band*.075*vec3(1.,.85,.6);
 if(arr<1.){
  vec3 gd=mix(g0,g1,smoothstep(0.,1.,v.y*.8+v.x*.2))*(.965+.07*n(gl_FragCoord.xy*.37));
  if(plain>0.)c=mix(gd,c,smoothstep(0.,1.,arr));
  else{vec2 r=mat2(.8,-.6,.6,.8)*uv;float o1=fbm(r*vec2(7.,2.2)+3.);
   float a1=smoothstep(o1-.22,o1+.22,mix(-.25,1.25,clamp(arr/.45,0.,1.)));
   float o2=stroke(uv)*.62+L*.38;
   float a2=smoothstep(o2-.1,o2+.1,mix(-.12,1.12,clamp((arr-.2)/.8,0.,1.)));
   vec3 un=texture2D(U,fit(uv+(n2(r*vec2(9.,3.))-.5)*.035,fa)).rgb;
   c=mix(gd,mix(mix(un,gd,.12),c,a2),a1);}}
 L=lum(c);
 c=c*mix(vec3(1.),hi,L)+lo*(1.-L)*(1.-L);
 c=mix(vec3(L),c,1.+.18*bloom)*(1.+.06*bloom);
 if(dark>0.){vec3 nt=mix(vec3(L),c,.7)*vec3(.43,.51,.72)+L*L*L*vec3(.1,.13,.18);c=mix(c,nt,dark);}
 vec2 vc=(v-.5)*vec2(1.,.9);c*=1.-.2*smoothstep(.1,.5,dot(vc,vc));
 c+=(texture2D(N,gl_FragCoord.xy/256.).a-.5)/255.;
 gl_FragColor=vec4(c,1);}`

type Src = TexImageSource

const MASK = 256

/** A small canvas to read pixels back from. */
function scratch(w: number, h: number) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return [c, c.getContext('2d', { willReadFrequently: true })!] as const
}

/** How light the painting is at each point of the mask, 0 to 1. */
function tonesOf(pic: Src): Float32Array {
  const [, x] = scratch(MASK, MASK)
  x.drawImage(pic as CanvasImageSource, 0, 0, MASK, MASK)
  const d = x.getImageData(0, 0, MASK, MASK).data
  const out = new Float32Array(MASK * MASK)
  for (let i = 0; i < out.length; i++)
    out[i] = (0.3 * d[i * 4]! + 0.55 * d[i * 4 + 1]! + 0.15 * d[i * 4 + 2]!) / 255
  return out
}

/** A box blur along both axes, twice: near enough a Gaussian, and it works in every browser. */
function soften(a: Float32Array, r: number) {
  const b = new Float32Array(a.length)
  const pass = (src: Float32Array, dst: Float32Array, dx: number, dy: number) => {
    for (let y = 0; y < MASK; y++)
      for (let x = 0; x < MASK; x++) {
        let s = 0
        for (let k = -r; k <= r; k++) {
          const xx = Math.min(MASK - 1, Math.max(0, x + k * dx))
          const yy = Math.min(MASK - 1, Math.max(0, y + k * dy))
          s += src[yy * MASK + xx]!
        }
        dst[y * MASK + x] = s / (2 * r + 1)
      }
  }
  for (let k = 0; k < 2; k++) {
    pass(a, b, 1, 0)
    pass(b, a, 0, 1)
  }
}

/**
 * The masks as a small picture: water in red, air in green, leaves in blue, feathered. With the
 * painting's tones in hand, a region that names a `tone` keeps to the paint it is about.
 */
function maskPixels(regions: Region[], tones: Float32Array | null): ImageData {
  const [, x] = scratch(MASK, MASK)
  const ch = { water: 0, air: 1, leaf: 2 }
  const planes = [0, 1, 2].map(() => new Float32Array(MASK * MASK))
  for (const r of regions) {
    x.clearRect(0, 0, MASK, MASK)
    x.fillStyle = '#fff'
    x.beginPath()
    r.p.forEach(([a, b], i) => (i ? x.lineTo(a * MASK, b * MASK) : x.moveTo(a * MASK, b * MASK)))
    x.closePath()
    x.fill()
    const cover = x.getImageData(0, 0, MASK, MASK).data
    const own = new Float32Array(MASK * MASK)
    const toned = r.tone && tones
    const [from, to] = r.tone ?? [0, 0]
    for (let i = 0; i < own.length; i++) {
      let a = (cover[i * 4 + 3]! / 255) * (r.a ?? 1)
      if (toned) {
        const u = Math.min(1, Math.max(0, (tones[i]! - from) / (to - from)))
        a *= u * u * (3 - 2 * u)
      }
      own[i] = a
    }
    // A wide feather where only the outline says where the region ends; a narrow one where the
    // paint does.
    soften(own, toned ? 2 : 6)
    const plane = planes[ch[r.k]]!
    for (let i = 0; i < plane.length; i++) plane[i] = Math.min(1, plane[i]! + own[i]!)
  }
  const out = new ImageData(MASK, MASK)
  planes.forEach((p, k) => {
    for (let i = 0; i < p.length; i++) out.data[i * 4 + k] = Math.round(p[i]! * 255)
  })
  for (let i = 3; i < out.data.length; i += 4) out.data[i] = 255
  return out
}

/**
 * The painting's masses, with no stroke in them: what a painter lays in first. A few dozen pixels
 * of it, spread smoothly (a cubic B-spline, so no grid shows through).
 */
function underpainting(pic: Src): ImageData {
  const w = 32
  const h = 24
  const [, x] = scratch(w, h)
  x.imageSmoothingQuality = 'high'
  x.drawImage(pic as CanvasImageSource, 0, 0, w, h)
  const src = x.getImageData(0, 0, w, h).data
  const up = 4
  const out = new ImageData(w * up, h * up)
  const bs = (u: number) => {
    const a = Math.abs(u)
    return a < 1 ? 2 / 3 - a * a + (a * a * a) / 2 : a < 2 ? (2 - a) ** 3 / 6 : 0
  }
  for (let Y = 0; Y < h * up; Y++)
    for (let X = 0; X < w * up; X++) {
      const fx = (X + 0.5) / up - 0.5
      const fy = (Y + 0.5) / up - 0.5
      const acc = [0, 0, 0]
      for (let j = -1; j <= 2; j++)
        for (let i = -1; i <= 2; i++) {
          const sx = Math.floor(fx) + i
          const sy = Math.floor(fy) + j
          const k = bs(fx - sx) * bs(fy - sy)
          const at = (Math.min(h - 1, Math.max(0, sy)) * w + Math.min(w - 1, Math.max(0, sx))) * 4
          for (let c = 0; c < 3; c++) acc[c]! += src[at + c]! * k
        }
      const o = (Y * w * up + X) * 4
      for (let c = 0; c < 3; c++) out.data[o + c] = acc[c]!
      out.data[o + 3] = 255
    }
  return out
}

/** A soft round light, drawn once and stamped for every mote, firefly and flake. */
function glow(rgb: string, core: number): HTMLCanvasElement {
  const [c, x] = scratch(64, 64)
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32)
  g.addColorStop(0, `rgba(${rgb},1)`)
  g.addColorStop(core, `rgba(${rgb},.55)`)
  g.addColorStop(1, `rgba(${rgb},0)`)
  x.fillStyle = g
  x.fillRect(0, 0, 64, 64)
  return c
}

const hex = (h: string): [number, number, number] => [
  parseInt(h.slice(1, 3), 16) / 255,
  parseInt(h.slice(3, 5), 16) / 255,
  parseInt(h.slice(5, 7), 16) / 255,
]

/**
 * The light of the hour, which the day's words set: `day` is today's words over the day's goal. A
 * cool morning before the first word, the painting as it hangs at half the goal, gold at the goal
 * and a rose dusk half as far again past it. With no day told, the painting as it hangs. What the
 * lights are multiplied by, and what is lent to the shadows.
 */
export function hourLight(day?: number): { hi: number[]; lo: number[] } {
  const keys = [
    { hi: [0.972, 1, 1.05], lo: [0.012, 0.018, 0.036] },
    { hi: [1, 1, 1], lo: [0, 0, 0] },
    { hi: [1.075, 1.008, 0.885], lo: [0.034, 0.014, 0] },
    { hi: [1.05, 0.965, 1.025], lo: [0.034, 0, 0.044] },
  ]
  if (day === undefined || !Number.isFinite(day)) return { hi: [1, 1, 1], lo: [0, 0, 0] }
  // Two keys to a goal: each light eases into the next.
  const at = Math.min(keys.length - 1, Math.max(0, day * 2))
  const i = Math.min(keys.length - 2, Math.floor(at))
  const u = at - i
  const w = u * u * (3 - 2 * u)
  const mix = (f: 'hi' | 'lo') => keys[i]![f].map((v, c) => v + (keys[i + 1]![f][c]! - v) * w)
  return { hi: mix('hi'), lo: mix('lo') }
}

/** The paintings that have arrived once this session come through quicker the next time. */
const seen = new Set<string>()

interface Particle {
  x: number
  y: number
  s: number
  ph: number
}

export class MonetPainter {
  private gl: WebGLRenderingContext | null
  private u: Record<string, WebGLUniformLocation | null> = {}
  private tex: WebGLTexture[] = []
  private W = 0
  private H = 0
  /** The pictures in hand, by their place in the series; null while one downloads. */
  private pics: (Src | null)[]
  /** Each picture's width over its height; the first one's is the scene's. */
  private aspects: number[]
  /** Which pictures are on the two painting textures now. */
  private shown = ''
  private ripples: [number, number, number][] = []
  private sweepAt = -99
  /** The leaves stirred by the typing, where there is no water to ring. */
  private stir = 0
  /** A new paragraph: a gust crosses from here; a waking painting takes a lighter one. */
  private gustAt = -99
  private gustK = 1
  /** The last key, and how far the painting has settled since, 0 to 1. */
  private keyAt = -1
  private calm = 0
  /** The drift across the painting keeps its own time, so it can slow to a halt. */
  private camT = 0
  /** Where the pointer is, -1 to 1 from the middle, and where the eye has followed it to. */
  private ptr: [number, number] = [0, 0]
  private eye: [number, number] = [0, 0]
  /** The light on the painting now: it follows the hour slowly. */
  private light: { hi: number[]; lo: number[] } | null = null
  /** How hot the typing runs, 0 to 1: it lifts the wind a little. */
  private heat = 0
  /** A goal or a sprint's end: the light fills the painting, and a series moves on, quickly. */
  private bloomAt = -99
  private turnAt = -1
  private turns = 0
  /** When the painting first arrived, and how long it takes to come through its ground. */
  private arrived = -1
  private arrival = ARRIVAL
  private night = -1
  private overlay: HTMLCanvasElement | null = null
  private parts = new Map<Particles, Particle[]>()
  private sprites: Record<string, HTMLCanvasElement> = {}
  private lastT = -1
  /** How many pixels it paints, against the screen's: lowered on a machine that cannot keep up. */
  private q = 1
  private scale = 1
  private slow = 0
  private lastNow = 0
  private gone = false
  /** The painting of the series on show, told as it changes: the label under it follows. */
  private work = -1
  onWork: ((i: number) => void) | null = null

  /**
   * `motion` scales how far the painting moves, as a share of the canvas: a small canvas (the
   * website's card) needs more to show the same few pixels as the full screen.
   */
  constructor(
    private el: HTMLCanvasElement,
    private scene: MonetScene,
    private motion = 1,
  ) {
    this.gl = el.getContext('webgl', { antialias: false, premultipliedAlpha: false })
    this.pics = scene.works.map(() => null)
    this.aspects = scene.works.map(() => 4 / 3)
    if (this.gl) this.setup(this.gl)
    this.makeOverlay()
    scene.works.forEach((w, i) => {
      void loadPainting(w).then((b) => {
        if (!b || this.gone) return
        this.pics[i] = b
        this.aspects[i] = b.width / b.height
        this.shown = ''
      })
    })
  }

  private setup(gl: WebGLRenderingContext) {
    const sh = (type: number, src: string) => {
      const o = gl.createShader(type)!
      gl.shaderSource(o, src)
      gl.compileShader(o)
      return o
    }
    const pr = gl.createProgram()!
    gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS))
    gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS))
    gl.linkProgram(pr)
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) {
      this.gl = null
      return
    }
    gl.useProgram(pr)
    const b = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, b)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)
    const loc = gl.getAttribLocation(pr, 'p')
    gl.enableVertexAttribArray(loc)
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0)
    for (const n of (
      'A B M U N t mixv arr plain amt mv glint dark bloom heat tilt sweep la stir nr ' +
      'sc of asp wind px gust fa fb par g0 g1 hi lo rip'
    ).split(' '))
      this.u[n] = gl.getUniformLocation(pr, n)
    // The two paintings, the masks, the underpainting and a tile of noise.
    ;['A', 'B', 'M', 'U', 'N'].forEach((n, i) => {
      gl.uniform1i(this.u[n]!, i)
      const t = gl.createTexture()!
      const wrap = n === 'N' ? gl.REPEAT : gl.CLAMP_TO_EDGE
      gl.activeTexture(gl.TEXTURE0 + i)
      gl.bindTexture(gl.TEXTURE_2D, t)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap)
      // One pixel, so nothing is sampled from an empty texture before its picture is in.
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        1,
        1,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        new Uint8Array([128, 128, 128, 255]),
      )
      this.tex.push(t)
    })
    // The noise every movement is cut from: the same on every machine, and one lookup a sample.
    const noise = new Uint8Array(256 * 256 * 4)
    let a = 20240
    for (let i = 0; i < noise.length; i++) noise[i] = ((a = (a * 16807) % 2147483647) >> 8) & 255
    gl.activeTexture(gl.TEXTURE4)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 256, 256, 0, gl.RGBA, gl.UNSIGNED_BYTE, noise)
    this.upload(2, maskPixels(this.scene.regions, null))
    gl.uniform3fv(this.u.g0!, hex(this.scene.ground[0]))
    gl.uniform3fv(this.u.g1!, hex(this.scene.ground[1]))
  }

  private upload(unit: number, src: Src) {
    const gl = this.gl
    if (!gl) return
    gl.activeTexture(gl.TEXTURE0 + unit)
    gl.bindTexture(gl.TEXTURE_2D, this.tex[unit]!)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, src)
  }

  /** What lives over each painting of the scene. */
  private kindOf(i: number): Particles {
    return this.scene.works[i]?.particles ?? this.scene.particles
  }

  /** The motes, petals and flakes live on a canvas of their own, over the painting. */
  private makeOverlay() {
    const parent = this.el.parentElement
    parent?.querySelector('canvas.monet-overlay')?.remove()
    const kinds = new Set(this.scene.works.map((_, i) => this.kindOf(i)))
    kinds.delete('none')
    if (!kinds.size || !parent) return
    const c = document.createElement('canvas')
    c.className = 'monet-overlay'
    Object.assign(c.style, {
      position: 'absolute',
      inset: '0',
      width: '100%',
      height: '100%',
      pointerEvents: 'none',
    })
    parent.append(c)
    this.overlay = c
    let a = 7
    const rnd = () => (a = (a * 16807) % 2147483647) / 2147483647
    const N = { motes: 54, petals: 30, snow: 150, none: 0 }
    for (const kind of kinds)
      this.parts.set(
        kind,
        Array.from({ length: N[kind] }, () => ({ x: rnd(), y: rnd(), s: rnd(), ph: rnd() * 6.28 })),
      )
    this.sprites = {
      mote: glow('255,238,196', 0.25),
      fly: glow('214,255,150', 0.18),
      flake: glow('250,249,255', 0.55),
    }
  }

  resize(scale: number) {
    const r = this.el.getBoundingClientRect()
    // The painting is soft already: no need for more pixels than the screen's own.
    this.scale = scale
    const s = Math.min(1, scale) * this.q
    this.el.width = this.W = Math.max(2, Math.round(r.width * s))
    this.el.height = this.H = Math.max(2, Math.round(r.height * s))
    if (this.overlay) {
      this.overlay.width = this.W
      this.overlay.height = this.H
    }
  }

  /** The series' two paintings now and how far the second has come through, 0 to 1. */
  private series(t: number): [number, number, number] {
    const n = this.scene.works.length
    if (n < 2) return [0, 0, 0]
    // The clock: each painting holds, then gives way to the next over SERIES_FADE.
    const step = SERIES_HOLD + SERIES_FADE
    let i = Math.floor(t / step) + this.turns
    let f = Math.max(0, (t % step) - SERIES_HOLD) / SERIES_FADE
    // A goal brings the next one through in a few seconds.
    if (this.turnAt >= 0) {
      const u = (t - this.turnAt) / 8
      if (u >= 1) {
        this.turns++
        this.turnAt = -1
        i++
      } else f = Math.max(f, u)
    }
    // Only paintings in hand: one still downloading is skipped.
    let a = ((i % n) + n) % n
    for (let k = 0; k < n && !this.pics[a]; k++) a = (a + n - 1) % n
    const b = (a + 1) % n
    return this.pics[b] ? [a, b, f] : [a, a, 0]
  }

  /** How a picture of another shape is cut to the scene's, so nothing is stretched. */
  private fitOf(i: number): [number, number] {
    const r = this.aspects[i]! / this.aspects[0]!
    return r > 1 ? [1 / r, 1] : [1, r]
  }

  frame(t: number, o: PaintOptions) {
    const gl = this.gl
    if (!gl || !this.W) return
    const dt = this.lastT < 0 ? 0 : Math.min(0.1, Math.max(0, t - this.lastT))
    this.lastT = t
    this.keepUp()
    const ready = !!this.pics[0]
    if (ready && this.arrived < 0) {
      this.arrived = t
      if (this.keyAt < 0) this.keyAt = t
      this.arrival = seen.has(this.scene.id) ? ARRIVAL / 2 : ARRIVAL
      seen.add(this.scene.id)
      // Now the painting can say which of its paint each mask is about.
      if (this.scene.regions.some((r) => r.tone))
        this.upload(2, maskPixels(this.scene.regions, tonesOf(this.pics[0]!)))
    }
    const [a, b, f] = this.series(t)
    const want = ready ? `${a}:${b}` : ''
    if (ready && want !== this.shown) {
      const was = this.shown.split(':')[0]
      this.upload(0, this.pics[a]!)
      if (was !== String(a)) this.upload(3, underpainting(this.pics[a]!))
      if (b !== a) this.upload(1, this.pics[b]!)
      this.shown = want
    }
    const now = ready ? (f < 0.5 ? a : b) : -1
    if (now !== this.work) {
      this.work = now
      if (now >= 0) this.onWork?.(now)
    }
    const age = ready ? t - this.arrived : 0
    const arr = ready ? Math.min(1, age / this.arrival) : 0
    const move = o.still ? 0 : 1
    // Left alone, it settles over some ten seconds; a key wakes it in one.
    const resting = ready && t - this.keyAt > PAUSE
    this.calm += ((resting ? 1 : 0) - this.calm) * Math.min(1, dt * (resting ? 0.25 : 2.2))
    this.camT += dt * (1 - 0.88 * this.calm)
    const cam = this.camT
    gl.viewport(0, 0, this.W, this.H)
    // Cover the screen a little closer than it needs, so there is always room to drift across the
    // painting; it eases back from closer still as it arrives.
    const ca = this.W / this.H
    const ia = this.aspects[0]!
    const zoom = 1.05 + move * (0.02 * Math.sin(cam / 97) + 0.045 * Math.exp(-age / 5))
    let sx = 1 / zoom
    let sy = 1 / zoom
    if (ca > ia) sy *= ia / ca
    else sx *= ca / ia
    const [fx, fy] = this.scene.focus
    const px = Math.sin(cam / 47) * 0.5 * move
    const py = Math.cos(cam / 61) * 0.5 * move
    // A margin is kept on every side for the eye to move into.
    const mg = 0.008
    const ox = Math.min(1 - sx - mg, Math.max(mg, fx - sx / 2 + px * (1 - sx) * 0.5))
    const oy = Math.min(1 - sy - mg, Math.max(mg, fy - sy / 2 + py * (1 - sy) * 0.5))
    // The eye follows the pointer, a little behind it.
    for (const k of [0, 1] as const)
      this.eye[k] += (this.ptr[k] * move - this.eye[k]) * Math.min(1, dt * 3.2)
    gl.uniform2fv(this.u.par!, this.eye)
    const U = this.u
    gl.uniform2f(U.sc!, sx, sy)
    gl.uniform2f(U.of!, ox, oy)
    gl.uniform2f(U.asp!, ia, 1)
    gl.uniform2fv(U.fa!, this.fitOf(a))
    gl.uniform2fv(U.fb!, this.fitOf(b))
    const pic = this.pics[a] as { width: number; height: number } | null
    gl.uniform2f(U.px!, 1.5 / (pic?.width ?? 1600), 1.5 / (pic?.height ?? 1200))
    gl.uniform1f(U.t!, t)
    gl.uniform1f(U.mixv!, f)
    gl.uniform1f(U.arr!, arr)
    gl.uniform1f(U.plain!, o.still ? 1 : 0)
    // Painted first, then it starts to breathe.
    const wake = Math.min(1, Math.max(0, (age - this.arrival * 0.6) / 4))
    gl.uniform1f(U.amt!, move * wake * wake * (3 - 2 * wake) * (1 - 0.96 * this.calm))
    gl.uniform1f(U.mv!, this.motion)
    gl.uniform1f(U.glint!, this.scene.glint ?? 0.6)
    gl.uniform1f(U.tilt!, this.scene.tilt ?? 0.45)
    gl.uniform2fv(U.wind!, this.scene.wind ?? [0.0025, 0])
    this.stir *= Math.exp(-dt / 3)
    this.heat *= Math.exp(-dt / 6)
    gl.uniform1f(U.stir!, this.stir)
    gl.uniform1f(U.heat!, this.heat)
    // The gust's front crosses in four and a half seconds, rising and falling as it goes.
    const gu = (t - this.gustAt) / 4.5
    const gusting = move && gu >= 0 && gu < 1
    gl.uniform2f(U.gust!, -0.4 + gu * 1.9, gusting ? Math.sin(gu * Math.PI) * this.gustK : 0)
    const sw = (t - this.sweepAt) / 4
    gl.uniform1f(U.sweep!, move && sw >= 0 && sw < 1 ? sw : -1)
    // A goal's light: up in two seconds, gone in twelve.
    const bl = t - this.bloomAt
    const bloom = bl < 0 || bl > 14 ? 0 : Math.min(1, bl / 2) * Math.exp(-Math.max(0, bl - 2) / 3.5)
    gl.uniform1f(U.bloom!, bloom)
    // The light on the paint comes from the upper left, and wanders.
    gl.uniform1f(U.la!, -2.3 + 0.5 * Math.sin(t / 53) * move)
    // The hour's light comes on slowly, however fast the words came.
    const hour = hourLight(o.day)
    if (!this.light) this.light = hour
    else
      for (const f of ['hi', 'lo'] as const)
        this.light[f] = this.light[f].map((v, c) => v + (hour[f][c]! - v) * Math.min(1, dt * 0.12))
    gl.uniform3fv(U.hi!, this.light.hi)
    gl.uniform3fv(U.lo!, this.light.lo)
    // After dark the painting is seen by moonlight, under a dark page.
    const night = o.dark ? 1 : 0
    this.night = this.night < 0 ? night : this.night + (night - this.night) * Math.min(1, dt * 1.6)
    gl.uniform1f(U.dark!, this.night)
    this.ripples = this.ripples.filter((p) => t - p[2] < 5 && t >= p[2])
    gl.uniform1f(U.nr!, this.ripples.length)
    const r = new Float32Array(24).fill(-1)
    this.ripples.forEach((p, i) => r.set(p, i * 3))
    gl.uniform3fv(U.rip!, r)
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
    if (this.overlay) {
      const x = this.overlay.getContext('2d')!
      x.clearRect(0, 0, this.W, this.H)
      // What lives over the painting comes once it is painted, and changes with the series.
      const on = Math.min(1, Math.max(0, (age - this.arrival) / 3))
      const ka = this.kindOf(a)
      const kb = this.kindOf(b)
      const step = o.still ? 0 : dt * (1 - 0.7 * this.calm)
      // What floats is nearer than the paint: it shifts further under the eye.
      x.setTransform(1, 0, 0, 1, -this.eye[0] * this.H * 0.016, -this.eye[1] * this.H * 0.01)
      if (ka === kb) this.paintParts(x, ka, on, t, step, bloom)
      else {
        this.paintParts(x, ka, on * (1 - f), t, step, bloom)
        this.paintParts(x, kb, on * f, t, step, bloom)
      }
      x.setTransform(1, 0, 0, 1, 0, 0)
    }
  }

  /** Paints fewer pixels, step by step, when frames come slower than about 20 a second. */
  private keepUp() {
    const now = performance.now()
    const gap = this.lastNow ? now - this.lastNow : 0
    this.lastNow = now
    if (gap > 1500) return // a hidden tab or a pause, not a slow machine
    this.slow = Math.max(0, this.slow + (gap > 50 ? 1 : -0.5))
    if (this.slow > 20 && this.q > 0.4) {
      this.q = Math.max(0.4, this.q * 0.75)
      this.slow = 0
      this.resize(this.scale)
    }
  }

  private paintParts(
    x: CanvasRenderingContext2D,
    kind: Particles,
    alpha: number,
    t: number,
    dt: number,
    bloom: number,
  ) {
    const parts = this.parts.get(kind)
    if (!parts || alpha <= 0.003) return
    const { W, H } = this
    const k = H / 800
    const night = this.night
    const gu = (t - this.gustAt) / 4.5
    const gust = gu >= 0 && gu < 1 ? Math.sin(gu * Math.PI) * this.gustK : 0
    const stamp = (img: HTMLCanvasElement, px: number, py: number, R: number, a: number) => {
      if (a <= 0.004) return
      x.globalAlpha = Math.min(1, a)
      x.drawImage(img, px - R, py - R, R * 2, R * 2)
    }
    parts.forEach((p, i) => {
      if (kind === 'petals') {
        // A few petals are always in the air; the rest only fly in a gust.
        const extra = i >= 12
        const show = extra ? Math.max(gust, this.stir * 0.8, bloom) : 1
        const wind = 1 + this.stir + gust * 2.5 + this.heat * 0.6
        p.x += dt * (0.02 + p.s * 0.03) * wind
        p.y += dt * (0.012 * Math.sin(t * 0.7 + p.ph) + 0.005)
        if (p.x > 1.06) {
          p.x = -0.06
          p.y = 0.66 + ((p.s * 7.3 + t * 0.013) % 1) * 0.36
        }
        if (p.y > 1.06) p.y = 0.68
        if (p.y < 0.64) p.y = 0.64 + p.s * 0.36
        // Nearer the foot of the field they are nearer the eye.
        const R = (2.2 + p.s * 3.2) * k * (0.5 + (p.y - 0.64) * 2.4)
        x.save()
        x.translate(p.x * W, p.y * H)
        x.rotate(t * (0.8 + p.s) + p.ph)
        x.scale(1, 0.35 + 0.65 * Math.abs(Math.sin(t * 1.7 + p.ph)))
        x.globalAlpha = alpha * show * (0.55 + p.s * 0.3) * (1 - night * 0.35)
        const red = 205 + ((p.ph * 9) % 40)
        x.fillStyle = `rgb(${red | 0},${(62 + p.s * 46) | 0},${(44 + ((p.ph * 5) % 30)) | 0})`
        x.beginPath()
        x.ellipse(0, 0, R * 1.4, R, 0, 0, 6.283)
        x.fill()
        x.restore()
      } else if (kind === 'snow') {
        // Three depths of flakes: the near ones larger, quicker and fewer.
        const near = p.s * p.s
        p.y += dt * (0.018 + near * 0.05)
        p.x += dt * (0.008 * Math.sin(t * 0.6 + p.ph) + 0.004 + gust * 0.03)
        if (p.y > 1.03) p.y = -0.03
        const R = (1.6 + near * 5) * k
        stamp(
          this.sprites.flake!,
          (((p.x % 1) + 1) % 1) * W,
          p.y * H,
          R,
          alpha * (0.75 - near * 0.4),
        )
      } else if (night > 0.5 && i % 2 === 0) {
        // After dark the motes are fireflies: they wander, and each blinks in its own time.
        p.x += dt * 0.006 * Math.sin(t * 0.23 + p.ph * 2)
        p.y += dt * 0.004 * Math.cos(t * 0.31 + p.ph)
        p.x = ((p.x % 1) + 1) % 1
        p.y = ((p.y % 1) + 1) % 1
        const blink = Math.max(0, Math.sin(t * (0.5 + p.s * 0.5) + p.ph * 3)) ** 5
        const px = p.x * W
        const py = (0.3 + p.y * 0.65) * H
        stamp(this.sprites.fly!, px, py, (7 + p.s * 6) * k, alpha * blink * 0.55 * (night * 2 - 1))
        stamp(this.sprites.fly!, px, py, 2 * k, alpha * blink * (night * 2 - 1))
      } else if (night <= 0.5) {
        // Motes of light, rising: a few large and faint, out of focus, most of them small.
        p.x += dt * 0.004 * Math.sin(t * 0.3 + p.ph)
        p.y -= dt * (0.003 + p.s * 0.003) * (1 + bloom * 2)
        if (p.y < -0.03) p.y = 1.03
        const big = p.s > 0.86
        const R = (big ? 9 + p.s * 9 : 1.6 + p.s * 3) * k
        const tw = 0.5 + 0.5 * Math.sin(t * (0.7 + p.s) + p.ph)
        const a = (big ? 0.1 : 0.14 + 0.36 * tw) * (1 + bloom) * (1 - night * 2)
        stamp(this.sprites.mote!, (((p.x % 1) + 1) % 1) * W, p.y * H, R, alpha * a)
      }
    })
    x.globalAlpha = 1
  }

  /** The writer is here: a painting that had settled wakes, with a breath of wind through it. */
  private stirred(t: number) {
    if (this.calm > 0.5 && t - this.gustAt > 4.5) {
      this.gustAt = t
      this.gustK = 0.6
    }
    this.keyAt = t
  }

  /** A sentence's end: a band of warm light crosses the canvas and catches the paint. */
  ripple(t: number) {
    this.stirred(t)
    this.sweepAt = t
  }

  /** A key: a ring on the water where there is water, a stir of the leaves where there is not. */
  typed(t: number, _key = '') {
    this.stirred(t)
    this.heat = Math.min(1, this.heat + 0.07)
    const d = this.scene.drops
    if (d) {
      this.ripples.push([
        d[0] + Math.random() * (d[2] - d[0]),
        d[1] + Math.random() * (d[3] - d[1]),
        t,
      ])
      if (this.ripples.length > 8) this.ripples.shift()
    } else this.stir = Math.min(1.2, this.stir + 0.12)
  }

  /** A new paragraph: a gust crosses the painting, through the leaves, the water and the air. */
  paragraph(t: number) {
    this.keyAt = t
    if (t - this.gustAt > 4.5 || this.gustK < 1) {
      this.gustAt = t
      this.gustK = 1
    }
  }

  /** The pointer, from -1 to 1 across the screen and down it: the eye moves with it a little. */
  pointer(x: number, y: number) {
    this.ptr = [Math.max(-1, Math.min(1, x)), Math.max(-1, Math.min(1, y))]
  }

  /** A goal or a sprint's end: light fills the painting, and the next of the series comes through. */
  celebrate(t: number) {
    this.keyAt = t
    if (this.scene.works.length > 1 && this.turnAt < 0) this.turnAt = t
    this.bloomAt = t
    this.sweepAt = t
  }

  /** The scene is going: stop drawing on what it leaves behind, and give the graphics card back. */
  dispose() {
    this.gone = true
    this.onWork = null
    this.overlay?.remove()
    // Once the scene has faded out: a browser only keeps so many of these alive at once.
    const gl = this.gl
    setTimeout(() => gl?.getExtension('WEBGL_lose_context')?.loseContext(), 4000)
  }
}
