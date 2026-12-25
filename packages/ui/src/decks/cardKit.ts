import {
  CanvasTexture,
  Color,
  ExtrudeGeometry,
  Quaternion,
  RepeatWrapping,
  Shape,
  ShapeGeometry,
  SRGBColorSpace,
  Vector3,
  type Texture,
} from 'three'

// What every 3D deck scene shares (docs/decks.md): a card's shape and thickness, its faces
// loaded at the size a table needs, and small painting helpers. The spine's table
// (tableScene.ts) and the Practice Deck's piles (practiceScene.ts) both draw with these.

/** A card is one unit wide; the pack's faces are 70 by 120. */
export const CARD_W = 1
export const CARD_H = 120 / 70
export const CARD_T = 0.012

function rounded(w: number, h: number, r: number): Shape {
  const s = new Shape()
  const x = -w / 2
  const y = -h / 2
  s.moveTo(x + r, y)
  s.lineTo(x + w - r, y)
  s.quadraticCurveTo(x + w, y, x + w, y + r)
  s.lineTo(x + w, y + h - r)
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h)
  s.lineTo(x + r, y + h)
  s.quadraticCurveTo(x, y + h, x, y + h - r)
  s.lineTo(x, y + r)
  s.quadraticCurveTo(x, y, x + r, y)
  return s
}
export const SHAPE = rounded(CARD_W, CARD_H, 0.06)
export const FACE = new ShapeGeometry(SHAPE, 6)
{
  const p = FACE.attributes.position!
  const uv = FACE.attributes.uv!
  for (let i = 0; i < p.count; i++)
    uv.setXY(i, (p.getX(i) + CARD_W / 2) / CARD_W, (p.getY(i) + CARD_H / 2) / CARD_H)
}
export const EDGE = new ExtrudeGeometry(SHAPE, {
  depth: CARD_T,
  bevelEnabled: false,
  curveSegments: 6,
})
EDGE.translate(0, 0, -CARD_T / 2)

export const UP = new Vector3(0, 1, 0)
export const Z = new Vector3(0, 0, 1)
export const FLAT = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -Math.PI / 2)
export const lying = (yaw: number, out = new Quaternion()) =>
  out.setFromAxisAngle(UP, yaw).multiply(FLAT)
// Faces come from the device as full-size pictures; each is drawn once at a size a table needs,
// so a whole deck on the table stays light on the graphics card.
const FACE_PX = 512
export function loadFace(url: string): Promise<Texture> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => {
      const c = document.createElement('canvas')
      c.width = FACE_PX
      c.height = Math.round((FACE_PX * CARD_H) / CARD_W)
      const g = c.getContext('2d')
      if (!g) return reject(new Error('no 2d'))
      g.drawImage(img, 0, 0, c.width, c.height)
      const t = new CanvasTexture(c)
      t.colorSpace = SRGBColorSpace
      t.anisotropy = 8
      resolve(t)
    }
    img.onerror = reject
    img.src = url
  })
}

export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))
export const round = (v: number) => Math.round(v * 1000) / 1000

export function paint(
  w: number,
  h: number,
  draw: (g: CanvasRenderingContext2D, w: number, h: number) => void,
  repeat = 1,
): CanvasTexture {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const g = c.getContext('2d')
  if (g) draw(g, w, h)
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  if (repeat !== 1) {
    t.wrapS = t.wrapT = RepeatWrapping
    t.repeat.set(repeat, repeat)
  }
  return t
}

/** Two colours mixed, `t` of the way from a to b. */
export function mix(a: string, b: string, t: number): string {
  return '#' + new Color(a).lerp(new Color(b), t).getHexString()
}
