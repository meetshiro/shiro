import { drawBird, type DrawOptions, type Poly, type Pose } from './heronRig'

// The heron, painted: the rig's shapes (heronRig.ts) in the tones of a grey heron, worked out from a
// scene's own ink, air and light so the bird belongs to whatever pond it stands in. Its back takes
// the light and its belly the shade; the neck pales toward a pale face; the folded wing carries its
// dark flight feathers, a lit leading edge and the pale plumes draped from the shoulder; the bill is
// dark above and warm below; the eye is an iris with a pupil.

type Rgb = [number, number, number]
type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D

const mixc = (a: Rgb, b: Rgb, t: number): Rgb => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
]
const css = (c: Rgb, a = 1) =>
  `rgba(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])},${a})`

export interface HeronTones {
  farWing: string
  farFlight: string
  farLeg: string
  /** The body: the lit back, then the shaded belly. */
  back: string
  belly: string
  /** The neck at the breast (the body's tone), halfway up, and the head. */
  neck: [string, string, string]
  throat: string
  beard: string
  wing: string
  sheen: string
  flight: string
  barbs: string
  scapulars: string
  accents: string
  bill: string
  nearLeg: string
  fish: string
  snow: string
  iris: string
  pupil: string
}

const OCHRE: Rgb = [214, 162, 70]

/**
 * The heron's tones in a scene's colours. `ink` is the darkest thing in the scene, `air` the pale
 * it stands against, `glow` its light. At night the bird keeps close to its ink, a shape more than
 * a drawing.
 */
export function heronTones(ink: Rgb, air: Rgb, glow: Rgb, night: boolean): HeronTones {
  const k = night ? 0.5 : 1
  const t = (v: number) => mixc(ink, air, v * k)
  const body = t(0.33)
  return {
    farWing: css(t(0.44)),
    farFlight: css(t(0.3)),
    farLeg: css(t(0.4)),
    back: css(t(0.4)),
    belly: css(t(0.25)),
    neck: [css(body), css(t(0.43)), css(t(0.52))],
    throat: css(mixc(t(0.74), glow, 0.25 * k)),
    beard: css(t(0.58)),
    wing: css(t(0.22)),
    sheen: css(t(0.36)),
    flight: css(t(0.07)),
    barbs: css(t(0.24)),
    scapulars: css(t(0.47)),
    accents: css(ink),
    bill: css(mixc(mixc(OCHRE, glow, 0.2), ink, night ? 0.6 : 0.34)),
    nearLeg: css(t(0.06)),
    fish: css(mixc(glow, air, 0.4)),
    snow: css(mixc(glow, [255, 255, 255], 0.7)),
    iris: css(mixc(mixc(OCHRE, glow, 0.55), ink, night ? 0.25 : 0.04)),
    pupil: css(ink),
  }
}

/** Fills shapes as one path, so where they overlap they stay one tone. */
function fill(c: Ctx, polys: Poly[]) {
  c.beginPath()
  for (const poly of polys) {
    poly.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)))
    c.closePath()
  }
  c.fill()
}

export type Bird = ReturnType<typeof drawBird>

/** The bird in `pose`, ready to paint (and to paint again as its reflection). */
export function heronIn(pose: Pose, opts: DrawOptions = {}): Bird {
  return drawBird(pose, opts)
}

/** Light caught along the bird's edge on the side the sun or the moon is: its colour, and which
 * way the light lies from the bird, in the bird's units (x already turned with its facing). */
export interface Rim {
  tone: string
  dx: number
  dy: number
}

/**
 * Paints `bird` in `tones`, back to front. The context is already in the bird's units: its feet at
 * the origin, y down.
 */
export function paintHeron(c: Ctx, bird: Bird, tones: HeronTones, rim?: Rim) {
  const { shape: s, plumage: p } = bird
  const flat = (tone: string, polys: Poly[]) => {
    c.fillStyle = tone
    fill(c, polys)
  }
  if (rim) {
    // The same bird a hair toward the light, under the bird itself: only its lit edge shows.
    c.save()
    c.translate(rim.dx, rim.dy)
    flat(rim.tone, [...s.farWing, ...s.base, ...s.wing])
    c.restore()
  }
  flat(tones.farWing, s.farWing)
  flat(tones.farFlight, p.farFlight)
  flat(tones.farLeg, s.farLeg)
  // The body: light on the back, shade under the belly.
  const body = c.createLinearGradient(0, p.back[0], 0, p.back[1])
  body.addColorStop(0, tones.back)
  body.addColorStop(0.45, tones.neck[0])
  body.addColorStop(1, tones.belly)
  flat(tones.neck[0], s.base)
  c.fillStyle = body
  fill(c, s.base)
  // The neck pales from the breast to the head.
  const neck = c.createLinearGradient(p.from[0], p.from[1], p.to[0], p.to[1])
  neck.addColorStop(0, tones.neck[0].replace(/,1\)$/, ',0)'))
  neck.addColorStop(0.3, tones.neck[1])
  neck.addColorStop(1, tones.neck[2])
  c.fillStyle = neck
  fill(c, p.neck)
  flat(tones.throat, p.throat)
  flat(tones.beard, p.beard)
  flat(tones.wing, s.wing)
  flat(tones.sheen, p.sheen)
  flat(tones.flight, p.flight)
  flat(tones.barbs, p.barbs)
  flat(tones.scapulars, p.scapulars)
  flat(tones.accents, s.accents)
  flat(tones.bill, p.bill)
  flat(tones.nearLeg, s.nearLeg)
  c.fillStyle = body
  fill(c, p.thigh)
  flat(tones.fish, s.fish)
  flat(tones.snow, s.snow)
  flat(tones.iris, p.iris)
  flat(tones.pupil, p.pupil)
}
