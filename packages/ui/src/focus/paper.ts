import type { PaintOptions } from './pond'

// My space's own ground when the writer has brought nothing: a sheet of washi in soft light. The
// paper's tone turns slowly, and a wide band of window light crosses it over many minutes.

type Rgb = [number, number, number]
const mix = (a: Rgb, b: Rgb, t: number): Rgb =>
  [0, 1, 2].map((i) => a[i]! + (b[i]! - a[i]!) * t) as Rgb
const rgb = (c: Rgb, a = 1) => `rgba(${c.map(Math.round).join(',')},${a})`

const DAY: Rgb[][] = [
  [
    [246, 244, 239],
    [236, 233, 226],
  ],
  [
    [243, 244, 245],
    [230, 233, 236],
  ],
  [
    [246, 241, 238],
    [235, 228, 225],
  ],
]
const NIGHT: Rgb[][] = [
  [
    [30, 30, 33],
    [20, 20, 23],
  ],
  [
    [27, 30, 35],
    [17, 19, 24],
  ],
  [
    [33, 29, 30],
    [22, 19, 21],
  ],
]

export class PaperPainter {
  private ctx: CanvasRenderingContext2D
  private W = 0
  private H = 0
  private grain: CanvasPattern | null = null

  constructor(private el: HTMLCanvasElement) {
    this.ctx = el.getContext('2d')!
  }

  resize(scale: number) {
    const r = this.el.getBoundingClientRect()
    this.el.width = this.W = Math.max(2, Math.round(r.width * scale))
    this.el.height = this.H = Math.max(2, Math.round(r.height * scale))
    const s = 200
    const tile = document.createElement('canvas')
    tile.width = tile.height = s
    const x = tile.getContext('2d')!
    const img = x.createImageData(s, s)
    for (let i = 0; i < img.data.length; i += 4) {
      const v = Math.random() * 255
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v
      img.data[i + 3] = 10 + Math.random() * 16
    }
    x.putImageData(img, 0, 0)
    this.grain = this.ctx.createPattern(tile, 'repeat')
  }

  frame(t: number, o: PaintOptions) {
    const { W, H, ctx } = this
    if (!W) return
    const set = o.dark ? NIGHT : DAY
    const p = (((o.drift % 1) + 1) % 1) * set.length
    const i = Math.floor(p)
    const f = p - i
    const a = set[i % set.length]!
    const b = set[(i + 1) % set.length]!
    const top = mix(a[0]!, b[0]!, f)
    const low = mix(a[1]!, b[1]!, f)
    const g = ctx.createLinearGradient(0, 0, W * 0.4, H)
    g.addColorStop(0, rgb(top))
    g.addColorStop(1, rgb(low))
    ctx.fillStyle = g
    ctx.fillRect(0, 0, W, H)
    // Window light: a wide soft band, slowly crossing.
    const u = o.still ? 0.4 : (t / 600) % 1
    const x = -W * 0.4 + u * W * 1.8
    const band = ctx.createLinearGradient(x - W * 0.3, 0, x + W * 0.3, H * 0.3)
    const light: Rgb = o.dark ? [70, 66, 60] : [255, 252, 244]
    band.addColorStop(0, rgb(light, 0))
    band.addColorStop(0.5, rgb(light, o.dark ? 0.06 : 0.35))
    band.addColorStop(1, rgb(light, 0))
    ctx.fillStyle = band
    ctx.fillRect(0, 0, W, H)
    if (this.grain) {
      ctx.globalCompositeOperation = o.dark ? 'screen' : 'multiply'
      ctx.globalAlpha = o.dark ? 0.4 : 0.7
      ctx.fillStyle = this.grain
      ctx.fillRect(0, 0, W, H)
      ctx.globalAlpha = 1
      ctx.globalCompositeOperation = 'source-over'
    }
  }

  ripple() {}
  typed(_t?: number, _key?: string) {}
  celebrate() {}
}
