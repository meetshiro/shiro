import { sketchWaters, softwareRenderer, watersWorldAt, type WatersWorldId } from './farWaters'
import type { WatersScene } from './farWatersScene'
import { watersThumb } from './farWatersThumbs'
import type { PaintOptions } from './pond'

// The Far waters nook's painter (docs/focus/README.md). The scene is 3D, drawn with three.js, so
// this file only holds the door: it fetches the scene's code when the nook opens (nobody who
// never opens it downloads it), passes the writing on, and, on a machine without WebGL, shows the
// place as a still picture instead: its thumbnail, over a flat sketch in its own colours.

/** Whether this machine draws WebGL with its graphics card, asked on a canvas of its own. */
function hasGpu(): boolean {
  try {
    const gl = document
      .createElement('canvas')
      .getContext('webgl2', { failIfMajorPerformanceCaveat: true })
    if (!gl) return false
    const info = gl.getExtension('WEBGL_debug_renderer_info')
    const name = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : ''
    gl.getExtension('WEBGL_lose_context')?.loseContext()
    return !softwareRenderer(name)
  } catch {
    return false
  }
}

/** Two frames on, so what the page just changed is on screen (or a moment, in a hidden window). */
function painted(): Promise<void> {
  return new Promise((done) => {
    const timer = setTimeout(done, 400)
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        clearTimeout(timer)
        done()
      }),
    )
  })
}

export class FarWatersPainter {
  private scene: WatersScene | null = null
  private flat = false
  private gone = false
  private scale = 1
  private started = -1
  private drawn = ''
  /** Says when the place changes, so the page's text can turn light or dark with it. */
  onWorld: ((id: WatersWorldId) => void) | null = null
  /** Says when the first frame is on the canvas: until then the nook shows the boat is coming. */
  onShown: (() => void) | null = null
  private shown = false
  private warm: 'cold' | 'warming' | 'ready' = 'cold'
  /** Resolves once the scene (or its sketch) can be drawn. */
  ready: Promise<void>

  constructor(
    private el: HTMLCanvasElement,
    private id: string,
  ) {
    if (!hasGpu()) {
      this.flat = true
      this.ready = Promise.resolve()
      return
    }
    this.ready = import('./farWatersScene').then(
      async ({ WatersScene }) => {
        // Building the scene holds the page for a moment: let it first paint that the boat is
        // on its way.
        await painted()
        if (this.gone) return
        try {
          const scene = new WatersScene(el, id)
          scene.onWorld = (w) => this.onWorld?.(w)
          scene.resize(this.scale)
          this.scene = scene
        } catch {
          this.flat = true
        }
      },
      () => {
        this.flat = true
      },
    )
  }

  resize(scale: number) {
    this.scale = scale
    if (this.scene) return this.scene.resize(scale)
    this.drawn = ''
  }

  private say() {
    if (this.shown) return
    this.shown = true
    this.onShown?.()
  }

  frame(now: number, opts: PaintOptions) {
    const scene = this.scene
    if (scene) {
      // Its shaders are built before its first frame, so that frame comes at once.
      if (this.warm === 'cold') {
        this.warm = 'warming'
        void scene
          .prepare(now, opts)
          .catch(() => {})
          .then(() => (this.warm = 'ready'))
      }
      if (this.warm !== 'ready') return
      scene.frame(now, opts)
      return this.say()
    }
    if (!this.flat) return
    this.say()
    if (this.started < 0) this.started = now
    const world = watersWorldAt(this.id, opts.day ?? 0, now - this.started)
    const r = this.el.getBoundingClientRect()
    const w = Math.max(2, Math.round(r.width * this.scale))
    const h = Math.max(2, Math.round(r.height * this.scale))
    const key = `${world}:${opts.dark}:${w}x${h}`
    if (key === this.drawn) return
    if (this.drawn.split(':')[0] !== world) this.onWorld?.(world)
    this.drawn = key
    this.el.width = w
    this.el.height = h
    const c = this.el.getContext('2d')
    if (!c) return
    sketchWaters(c, w, h, world, opts.dark)
    // Then the place's own picture over the sketch, soft at this size, as a painting seen close.
    const url = watersThumb(world, opts.dark)
    if (!url) return
    const img = new Image()
    img.src = url
    void img.decode().then(
      () => {
        if (this.gone || this.drawn !== key) return
        const k = Math.max(w / img.naturalWidth, h / img.naturalHeight)
        const iw = img.naturalWidth * k
        const ih = img.naturalHeight * k
        c.imageSmoothingQuality = 'high'
        c.drawImage(img, (w - iw) / 2, (h - ih) / 2, iw, ih)
      },
      () => {},
    )
  }

  typed(now: number, key = '') {
    this.scene?.typed(now, key)
  }
  ripple(now: number) {
    this.scene?.ripple(now)
  }
  paragraph(now: number) {
    this.scene?.paragraph(now)
  }
  celebrate(now: number) {
    this.scene?.celebrate(now)
  }
  dispose() {
    this.gone = true
    this.scene?.dispose()
    this.scene = null
  }
}
