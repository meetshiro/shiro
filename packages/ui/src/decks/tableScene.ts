import {
  ACESFilmicToneMapping,
  Color,
  DirectionalLight,
  Fog,
  Group,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PCFSoftShadowMap,
  PerspectiveCamera,
  Plane,
  PlaneGeometry,
  Quaternion,
  Raycaster,
  Scene,
  SRGBColorSpace,
  Vector2,
  Vector3,
  WebGLRenderer,
  type Material,
} from 'three'
import { gapAt, lineX, type LooseCard, type TableCard } from '@shiro/core'
import {
  CARD_H,
  CARD_T,
  CARD_W,
  EDGE,
  FACE,
  clamp,
  loadFace,
  lying,
  mix,
  paint,
  round,
  UP,
  Z,
} from './cardKit'

export { CARD_H, CARD_W }

// The deck's table (docs/decks.md, "The table"): a night pond in the deck's own colours, the line
// of the spine across it, loose cards around it and the hand fanned along the bottom. The scene
// only draws: every move a writer makes comes back as a TableMove, the deck's store keeps the
// layout, and the new layout comes back through setState. Loaded on its own, only when a table
// opens.

const STEP = CARD_W + 0.22
const LINE_Z = -0.5
/** How near the line a dropped card is pulled into it. */
const PULL = 1.25

export interface TableColours {
  ink: string
  night: string
  glow: string
  deep: string
}
export interface TableFace {
  id: string
  front: string | null
  back: string | null
  /** Spine anchors stay in their line: they turn and open, they don't move. */
  anchor: boolean
}
export interface TableState {
  line: TableCard[]
  loose: LooseCard[]
  /** The hand, in order. */
  hand: string[]
  /** What the fan shows of it (search, category). */
  fan: string[]
}
export type TableMove =
  | { kind: 'line'; id: string; at: number }
  | { kind: 'loose'; id: string; x: number; z: number; yaw: number }
  | { kind: 'hand'; id: string }
  | { kind: 'turn'; id: string }
  | { kind: 'open'; id: string }
export interface TableEvents {
  move(m: TableMove): void
  /** The card under the pointer, or null. */
  hover(id: string | null): void
  /** After each drawn frame: the page moves what it lays over the cards. */
  frame(): void
}

// ------------------------------------------------------------------------------ feel

// Springs, hand-tuned: the card lifts, leans into the motion and settles with a small bounce.
// Reduced motion gets short eases and nothing else.
interface Feel {
  k: number
  z: number
  ease: number
  rot: number
  tilt: number
  lift: number
  flipLift: number
  fk: number
  fz: number
}
const SPRING: Feel = {
  k: 230,
  z: 0.6,
  ease: 0,
  rot: 14,
  tilt: 0.05,
  lift: 0.7,
  flipLift: 0.55,
  fk: 150,
  fz: 0.75,
}
const QUIET: Feel = {
  k: 0,
  z: 0,
  ease: 20,
  rot: 20,
  tilt: 0,
  lift: 0.12,
  flipLift: 0,
  fk: 0,
  fz: 0,
}

// ------------------------------------------------------------------------------ geometry

const _v = new Vector3()
const _v2 = new Vector3()
const _q = new Quaternion()
const _tilt = new Quaternion()
const _axis = new Vector3()

type Place = 'line' | 'loose' | 'hand' | 'held' | 'read'

class Card {
  root = new Group()
  flipper = new Group()
  front: MeshStandardMaterial
  back: MeshStandardMaterial
  meshes: Mesh[]
  pos = new Vector3()
  vel = new Vector3()
  goal = new Vector3()
  q = new Quaternion()
  goalQ = new Quaternion()
  yaw = 0
  layer = 0
  f = 0
  fv = 0
  goalF = 0
  place: Place = 'hand'
  /** Where it was before it was lifted to be read. */
  before: Place = 'hand'
  shownInFan = false
  hiddenSince = 0
  urls = { front: '', back: '' }
  loading = { front: false, back: false }

  constructor(
    readonly t: TableScene,
    public face: TableFace,
    edge: Material[],
    blank: string,
  ) {
    // A little of each face glows on its own, so the art reads the same in the shade.
    this.front = new MeshStandardMaterial({ color: blank, roughness: 0.55, emissive: '#3a3a3a' })
    this.back = new MeshStandardMaterial({ color: blank, roughness: 0.55, emissive: '#3a3a3a' })
    const f = new Mesh(FACE, this.front)
    f.position.z = CARD_T / 2 + 0.0004
    const b = new Mesh(FACE, this.back)
    b.rotation.y = Math.PI
    b.position.z = -CARD_T / 2 - 0.0004
    const e = new Mesh(EDGE, edge)
    this.meshes = [f, b, e]
    for (const m of this.meshes) {
      m.userData.card = this
      m.castShadow = m.receiveShadow = true
      this.flipper.add(m)
    }
    this.root.add(this.flipper)
    this.root.visible = false
    t.scene.add(this.root)
  }

  get id() {
    return this.face.id
  }

  /** Loads a face once it is needed: on screen, or about to turn. */
  need(side: 'front' | 'back') {
    const url = this.face[side]
    if (!url || this.urls[side] === url || this.loading[side]) return
    this.loading[side] = true
    loadFace(url)
      .then((tex) => {
        if (this.t.gone) return tex.dispose()
        const m = this[side]
        m.map?.dispose()
        m.map = tex
        m.emissiveMap = tex
        m.color.set('#ffffff')
        m.needsUpdate = true
        this.urls[side] = url
        this.t.wake()
      })
      .catch(() => undefined)
      .finally(() => (this.loading[side] = false))
  }

  snap() {
    this.pos.copy(this.goal)
    this.q.copy(this.goalQ)
    this.f = this.goalF
    this.vel.set(0, 0, 0)
    this.fv = 0
  }

  step(dt: number, F: Feel): number {
    if (F.ease) {
      const a = 1 - Math.exp(-dt * F.ease)
      _v.copy(this.pos)
      this.pos.lerp(this.goal, a)
      this.vel
        .copy(this.pos)
        .sub(_v)
        .divideScalar(dt || 1)
      this.f += (this.goalF - this.f) * a
    } else {
      const c = 2 * Math.sqrt(F.k) * F.z
      const fc = 2 * Math.sqrt(F.fk) * F.fz
      for (let s = 0; s < 2; s++) {
        const h = dt / 2
        this.vel.x += (F.k * (this.goal.x - this.pos.x) - c * this.vel.x) * h
        this.vel.y += (F.k * (this.goal.y - this.pos.y) - c * this.vel.y) * h
        this.vel.z += (F.k * (this.goal.z - this.pos.z) - c * this.vel.z) * h
        this.pos.addScaledVector(this.vel, h)
        this.fv += (F.fk * (this.goalF - this.f) - fc * this.fv) * h
        this.f += this.fv * h
      }
    }
    this.q.slerp(this.goalQ, 1 - Math.exp(-dt * F.rot))
    // Lean into the motion, while on the table or held.
    const onTable = this.place === 'line' || this.place === 'loose' || this.place === 'held'
    const speed = Math.hypot(this.vel.x, this.vel.z)
    const lean = onTable ? Math.min(speed * F.tilt, 0.4) : 0
    _tilt.identity()
    if (lean > 0.002)
      _tilt.setFromAxisAngle(_axis.set(this.vel.z, 0, -this.vel.x).normalize(), lean)
    this.root.quaternion.copy(_tilt).multiply(this.q)
    const turning = Math.sin(Math.max(0, Math.min(Math.PI, Math.abs(this.f)))) * F.flipLift
    this.root.position.set(this.pos.x, this.pos.y + (onTable ? turning : 0), this.pos.z)
    this.flipper.rotation.y = this.f
    // Cards in the hand or held up to read cast no shadow on the table far below.
    if (this.meshes[0]!.castShadow !== onTable) for (const m of this.meshes) m.castShadow = onTable
    if (this.root.visible) {
      this.need('front')
      if (onTable || Math.abs(this.f) > 0.01) this.need('back')
    }
    return (
      this.pos.distanceToSquared(this.goal) +
      Math.abs(this.goalF - this.f) +
      this.vel.lengthSq() +
      (1 - Math.abs(this.q.dot(this.goalQ)))
    )
  }

  dispose() {
    this.front.map?.dispose()
    this.back.map?.dispose()
    this.front.dispose()
    this.back.dispose()
    this.t.scene.remove(this.root)
  }
}

// ------------------------------------------------------------------------------ the scene

export class TableScene {
  readonly scene = new Scene()
  private renderer: WebGLRenderer
  private camera = new PerspectiveCamera(36, 1, 0.1, 120)
  private cards = new Map<string, Card>()
  private state: TableState = { line: [], loose: [], hand: [], fan: [] }
  private feel: Feel
  private edge: Material[]
  private blank: string
  private guide: Mesh<PlaneGeometry, MeshBasicMaterial>
  private dimmer: Mesh<PlaneGeometry, MeshBasicMaterial>
  private ray = new Raycaster()
  private ndc = new Vector2()
  // Seen almost from above, so every card on the line reads flat; a slight lean keeps the depth.
  private cam = { target: new Vector3(0, 0, 0.6), r: 11, phi: 0.12 }
  private camGoal = { target: new Vector3(0, 0, 0.6), r: 11 }
  private fanAt = 0
  private fanMore = false
  private hovered: Card | null = null
  private held: Card | null = null
  private heldFrom: Place = 'hand'
  private press: { c: Card; x: number; y: number } | null = null
  private pan: { x: number; y: number; target: Vector3 } | null = null
  private pinch: { d: number; r: number } | null = null
  private pointers = new Map<number, { x: number; y: number }>()
  private pending: { c: Card; t: number; timer: number } | null = null
  private preview: number | null = null
  private overHand = false
  private heldVel = new Vector3()
  private lastHeld: { p: Vector3; t: number } | null = null
  private reading: Card | null = null
  private guideGoal = 0.1
  private raf = 0
  private last = 0
  private calm = 0
  private visible = true
  private px = 0
  private py = 0
  private pw = 1
  private ph = 1
  gone = false
  private ro: ResizeObserver
  private io: IntersectionObserver

  constructor(
    private host: HTMLElement,
    colours: TableColours,
    private events: TableEvents,
    opts: { quiet: boolean },
  ) {
    this.feel = opts.quiet ? QUIET : SPRING
    const r = (this.renderer = new WebGLRenderer({ antialias: true }))
    r.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    r.shadowMap.enabled = true
    r.shadowMap.type = PCFSoftShadowMap
    r.outputColorSpace = SRGBColorSpace
    r.toneMapping = ACESFilmicToneMapping
    r.toneMappingExposure = 1.05
    r.domElement.className = 'table-canvas'
    r.domElement.tabIndex = 0
    host.prepend(r.domElement)
    this.scene.add(this.camera)
    this.blank = mix(colours.glow, colours.night, 0.5)
    this.edge = [
      new MeshBasicMaterial({ visible: false }),
      new MeshStandardMaterial({ color: '#e9e7f2', roughness: 0.8 }),
    ]
    this.pond(colours)
    this.guide = this.makeGuide()
    this.dimmer = new Mesh(
      new PlaneGeometry(40, 40),
      new MeshBasicMaterial({
        color: colours.deep,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      }),
    )
    this.dimmer.position.z = -4.4
    this.camera.add(this.dimmer)
    this.listen()
    this.ro = new ResizeObserver(() => this.resize())
    this.ro.observe(host)
    this.io = new IntersectionObserver(([e]) => {
      this.visible = !!e?.isIntersecting
      this.wake()
    })
    this.io.observe(host)
    this.resize()
  }

  // ---------------------------------------------------------------- the pond
  private pond(c: TableColours) {
    const deep = new Color(c.deep)
    this.scene.background = deep
    this.scene.fog = new Fog(deep, 16, 42)
    const tex = paint(1024, 1024, (g, w, h) => {
      const r = g.createRadialGradient(w / 2, h * 0.46, 30, w / 2, h / 2, w * 0.62)
      r.addColorStop(0, mix(c.glow, c.night, 0.32))
      r.addColorStop(0.55, c.night)
      r.addColorStop(1, c.deep)
      g.fillStyle = r
      g.fillRect(0, 0, w, h)
      // Rings on still water, and a little grain so the dark never bands.
      g.strokeStyle = 'rgba(200,210,255,.035)'
      g.lineWidth = 2
      for (let k = 1; k < 26; k++) {
        g.beginPath()
        g.arc(w / 2, h * 0.46, k * 22, 0, Math.PI * 2)
        g.stroke()
      }
      for (let i = 0; i < 5000; i++) {
        g.fillStyle = `rgba(255,255,255,${Math.random() * 0.04})`
        g.fillRect(Math.random() * w, Math.random() * h, 1.5, 1.5)
      }
    })
    const table = new Mesh(
      new PlaneGeometry(44, 44),
      new MeshStandardMaterial({ map: tex, roughness: 0.62, metalness: 0 }),
    )
    table.rotation.x = -Math.PI / 2
    table.receiveShadow = true
    this.scene.add(table)
    this.scene.add(new HemisphereLight(mix('#ffffff', c.glow, 0.45), c.deep, 0.9))
    const moon = new DirectionalLight('#e4e7ff', 2.4)
    moon.position.set(-5, 13, -6)
    moon.castShadow = true
    moon.shadow.mapSize.set(2048, 2048)
    Object.assign(moon.shadow.camera, {
      left: -13,
      right: 13,
      top: 13,
      bottom: -13,
      near: 1,
      far: 40,
    })
    moon.shadow.bias = -0.0004
    moon.shadow.radius = 4
    this.scene.add(moon)
    const fill = new DirectionalLight(c.glow, 0.35)
    fill.position.set(4, 9, -2)
    this.scene.add(fill)
  }

  private makeGuide() {
    const tex = paint(512, 64, (g, w, h) => {
      const gr = g.createLinearGradient(0, 0, w, 0)
      gr.addColorStop(0, 'rgba(255,255,255,0)')
      gr.addColorStop(0.08, '#fff')
      gr.addColorStop(0.92, '#fff')
      gr.addColorStop(1, 'rgba(255,255,255,0)')
      g.fillStyle = gr
      g.fillRect(0, h / 2 - 1, w, 2)
      for (let x = 20; x < w - 20; x += 14) g.fillRect(x, h / 2 + 8, 6, 1)
    })
    const m = new Mesh(
      new PlaneGeometry(1, 2.7),
      new MeshBasicMaterial({
        map: tex,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        color: '#c2c9ff',
      }),
    )
    m.rotation.x = -Math.PI / 2
    m.position.set(0, 0.002, LINE_Z)
    this.scene.add(m)
    return m
  }

  // ---------------------------------------------------------------- what to draw
  setFaces(faces: TableFace[]) {
    for (const f of faces) {
      const c = this.cards.get(f.id)
      if (c) c.face = f
      else this.cards.set(f.id, new Card(this, f, this.edge, this.blank))
    }
    this.wake()
  }

  setState(s: TableState) {
    const first = !this.state.line.length && !this.state.hand.length
    const grew = s.line.length > this.state.line.length
    this.state = s
    this.layout()
    // A longer line pulls the camera back, never in: a zoom the writer chose stays.
    if (grew && !first) {
      const r = this.camGoal.r
      this.fit()
      this.camGoal.r = Math.max(r, this.camGoal.r)
    }
    if (first) {
      this.fit(true)
      this.updateGoals()
      this.cards.forEach((c) => c.snap())
    }
    this.wake()
  }

  /** The card opened over the table: it rises to the eye until the card view closes. */
  setReading(id: string | null) {
    const c = id ? (this.cards.get(id) ?? null) : null
    if (c === this.reading) return
    if (this.reading) {
      this.reading.place = this.reading.before
      this.layout()
    }
    this.reading = c
    if (c && c.place !== 'held') {
      c.before = c.place
      c.place = 'read'
    }
    this.wake()
  }

  private layout() {
    const s = this.state
    const gap = this.preview
    const n = s.line.length + (gap !== null ? 1 : 0)
    s.line.forEach((l, i) => {
      const c = this.cards.get(l.id)
      if (!c || c === this.held) return
      const slot = gap !== null && i >= gap ? i + 1 : i
      if (c.place !== 'read') c.place = 'line'
      c.yaw = 0
      c.layer = 0
      c.goal.set(lineX(slot, n, STEP), CARD_T / 2 + 0.001, LINE_Z)
      lying(0, c.goalQ)
      c.goalF = l.down ? Math.PI : 0
      c.root.visible = true
    })
    for (const l of s.loose) {
      const c = this.cards.get(l.id)
      if (!c || c === this.held) continue
      if (c.place !== 'read') c.place = 'loose'
      c.yaw = l.yaw
      c.layer = l.layer
      c.goal.set(l.x, CARD_T / 2 + 0.002 + l.layer * (CARD_T + 0.002), l.z)
      lying(l.yaw, c.goalQ)
      c.goalF = l.down ? Math.PI : 0
      c.root.visible = true
    }
    for (const id of s.hand) {
      const c = this.cards.get(id)
      if (!c || c === this.held) continue
      if (c.place !== 'read' || c.before !== 'hand') c.place = 'hand'
      c.goalF = 0
    }
    this.guide.scale.x = Math.max(n, 1) * STEP + 2.4
  }

  // ---------------------------------------------------------------- camera
  private fit(snap = false) {
    const span = Math.max(this.state.line.length * STEP, 7)
    const fovh = 2 * Math.atan(Math.tan((18 * Math.PI) / 180) * this.camera.aspect)
    const r = Math.max(8, Math.min(22, ((span * 0.56) / Math.tan(fovh / 2)) * 1.08))
    this.camGoal.r = r
    // The line sits a little above the middle, clear of the hand.
    if (snap) this.camGoal.target.set(0, 0, LINE_Z + 1.1)
    if (snap) {
      this.cam.r = r
      this.cam.target.copy(this.camGoal.target)
    }
  }

  private placeCamera(dt: number): number {
    const a = 1 - Math.exp(-dt * 7)
    const c = this.cam
    const g = this.camGoal
    c.r += (g.r - c.r) * a
    c.target.lerp(g.target, a)
    this.camera.position.set(0, Math.cos(c.phi), Math.sin(c.phi)).multiplyScalar(c.r).add(c.target)
    this.camera.lookAt(c.target)
    this.camera.updateMatrixWorld()
    return Math.abs(g.r - c.r) + c.target.distanceTo(g.target)
  }

  // ---------------------------------------------------------------- the hand and reading
  private fanGoals() {
    const cam = this.camera
    const d = 7.6
    const h = 2 * d * Math.tan((cam.fov / 2) * (Math.PI / 180))
    const w = h * cam.aspect
    const list = this.state.fan
    const max = Math.max(5, Math.min(17, Math.floor(w / 0.36)))
    this.fanAt = Math.max(0, Math.min(this.fanAt, Math.max(0, list.length - max)))
    const vis = list.slice(this.fanAt, this.fanAt + max)
    this.fanMore = list.length > max
    const R = 7
    const step = Math.min(0.19, (w * 0.62) / R / Math.max(1, vis.length - 1))
    const pivotY = -h / 2 + CARD_H * 0.08 - R + (this.held && this.overHand ? 0.3 : 0)
    const shown = new Set(vis)
    const now = performance.now()
    vis.forEach((id, i) => {
      const c = this.cards.get(id)
      if (!c || c.place !== 'hand') return
      const a = (i - (vis.length - 1) / 2) * step
      const lift = this.hovered === c ? 0.55 : 0
      _v.set(Math.sin(a) * (R + lift), pivotY + Math.cos(a) * (R + lift), -d + i * 0.012)
      c.goal.copy(_v).applyMatrix4(cam.matrixWorld)
      c.goalQ.copy(cam.quaternion).multiply(_q.setFromAxisAngle(Z, -a))
      if (!c.shownInFan) {
        // Comes up from below the edge, not from wherever it was last.
        c.shownInFan = true
        c.root.visible = true
        if (c.hiddenSince) {
          c.q.copy(c.goalQ)
          c.pos.copy(c.goal).addScaledVector(_v2.set(0, -1, 0).applyQuaternion(cam.quaternion), 1.8)
        }
      }
      c.hiddenSince = 0
    })
    for (const id of this.state.hand) {
      const c = this.cards.get(id)
      if (!c || c.place !== 'hand' || shown.has(id)) continue
      c.shownInFan = false
      _v.set(0, -h / 2 - CARD_H, -d).applyMatrix4(cam.matrixWorld)
      c.goal.copy(_v)
      c.goalQ.copy(cam.quaternion)
      if (!c.hiddenSince) c.hiddenSince = now
      if (now - c.hiddenSince > 450) c.root.visible = false
    }
  }

  private updateGoals() {
    this.fanGoals()
    const c = this.reading
    if (c && c.place === 'read') {
      _v.set(0, 0.05, -4).applyMatrix4(this.camera.matrixWorld)
      c.goal.copy(_v)
      c.goalQ.copy(this.camera.quaternion)
      c.root.visible = true
    }
  }

  /** Scrolls the fan by whole cards. */
  scrollFan(by: number) {
    this.fanAt += by
    this.wake()
  }

  // ---------------------------------------------------------------- input
  private aim(e: { clientX: number; clientY: number }) {
    const r = this.renderer.domElement.getBoundingClientRect()
    this.px = e.clientX - r.left
    this.py = e.clientY - r.top
    this.pw = r.width || 1
    this.ph = r.height || 1
    this.ndc.set((this.px / this.pw) * 2 - 1, -(this.py / this.ph) * 2 + 1)
    this.ray.setFromCamera(this.ndc, this.camera)
  }

  private hit(): Card | null {
    const meshes: Mesh[] = []
    this.cards.forEach((c) => {
      if (c.root.visible && c !== this.held) meshes.push(...c.meshes)
    })
    const h = this.ray.intersectObjects(meshes, false)[0]
    return (h?.object.userData.card as Card | undefined) ?? null
  }

  private onTableAt(y: number): Vector3 | null {
    const p = new Vector3()
    return this.ray.ray.intersectPlane(new Plane(UP, -y), p) ? p : null
  }

  private listen() {
    const el = this.renderer.domElement
    el.addEventListener('pointerdown', this.down)
    el.addEventListener('pointermove', this.hoverMove)
    el.addEventListener('pointerleave', this.leave)
    el.addEventListener('wheel', this.wheel, { passive: false })
    el.addEventListener('keydown', this.key)
    el.addEventListener('contextmenu', (e) => e.preventDefault())
  }

  private hoverMove = (e: PointerEvent) => {
    if (this.press || this.pan || this.held) return
    this.aim(e)
    const c = this.hit()
    this.setHover(c)
    this.renderer.domElement.style.cursor = c
      ? c.face.anchor && c.place === 'line'
        ? 'pointer'
        : 'grab'
      : 'move'
  }

  private leave = () => {
    if (!this.press && !this.held) this.setHover(null)
  }

  private setHover(c: Card | null) {
    if (this.hovered === c) return
    this.hovered = c
    this.events.hover(c?.id ?? null)
    this.wake()
  }

  private down = (e: PointerEvent) => {
    if (e.button === 2) return
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (this.pointers.size === 2) {
      // Two fingers: pinch to zoom, never a drag.
      const [a, b] = [...this.pointers.values()]
      this.press = null
      this.pan = null
      this.pinch = { d: Math.hypot(a!.x - b!.x, a!.y - b!.y), r: this.camGoal.r }
      return
    }
    this.renderer.domElement.focus({ preventScroll: true })
    this.aim(e)
    window.addEventListener('pointermove', this.move)
    window.addEventListener('pointerup', this.up)
    window.addEventListener('pointercancel', this.up)
    const c = this.hit()
    if (c && c.place !== 'read') {
      this.press = { c, x: e.clientX, y: e.clientY }
      return
    }
    this.pan = { x: e.clientX, y: e.clientY, target: this.camGoal.target.clone() }
  }

  private move = (e: PointerEvent) => {
    if (this.pointers.has(e.pointerId))
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (this.pinch && this.pointers.size === 2) {
      const [a, b] = [...this.pointers.values()]
      const d = Math.hypot(a!.x - b!.x, a!.y - b!.y)
      this.camGoal.r = clamp((this.pinch.r * this.pinch.d) / Math.max(1, d), 6, 24)
      return this.wake()
    }
    this.aim(e)
    if (this.pan) {
      const dx = e.clientX - this.pan.x
      const dy = e.clientY - this.pan.y
      const wpp = (2 * this.cam.r * Math.tan((18 * Math.PI) / 180)) / this.ph
      const t = this.pan.target.clone()
      t.x = clamp(t.x - dx * wpp, -10, 10)
      t.z = clamp(t.z - (dy * wpp) / Math.cos(this.cam.phi), -7, 8)
      this.camGoal.target.copy(t)
      return this.wake()
    }
    if (!this.press) return
    const c = this.press.c
    if (!this.held && Math.hypot(e.clientX - this.press.x, e.clientY - this.press.y) > 6) {
      if (c.face.anchor && c.place === 'line') return
      this.hold(c)
    }
    if (this.held) this.drag()
  }

  private hold(c: Card) {
    this.held = c
    this.heldFrom = c.place
    c.place = 'held'
    c.root.visible = true
    this.setHover(null)
    this.heldVel.set(0, 0, 0)
    this.lastHeld = null
    this.renderer.domElement.style.cursor = 'grabbing'
    // The line closes behind a card taken from it.
    if (this.heldFrom === 'line') {
      this.state = { ...this.state, line: this.state.line.filter((l) => l.id !== c.id) }
      this.layout()
    }
    this.drag()
  }

  private drag() {
    const c = this.held!
    // Held over the spot under the pointer, where it lands and its shadow falls.
    const p = this.onTableAt(0)
    if (!p) return
    p.x = clamp(p.x, -11, 11)
    p.z = clamp(p.z, -7, 9)
    p.y = this.feel.lift
    const now = performance.now()
    if (this.lastHeld) {
      const dt = Math.max(1, now - this.lastHeld.t) / 1000
      this.heldVel.lerp(_v.copy(p).sub(this.lastHeld.p).divideScalar(dt), 0.5)
    }
    this.lastHeld = { p: p.clone(), t: now }
    c.goal.copy(p)
    lying(c.yaw, c.goalQ)
    this.overHand = this.py > this.ph * 0.8
    const before = this.preview
    if (!this.overHand && Math.abs(p.z - LINE_Z) < PULL) {
      const n = this.state.line.length
      this.preview = gapAt(
        this.state.line.map((_, i) => lineX(i, n, STEP)),
        p.x,
      )
    } else this.preview = null
    if (before !== this.preview) this.layout()
    this.guideGoal = this.preview !== null ? 0.55 : 0.22
    this.wake()
  }

  private up = (e: PointerEvent) => {
    this.pointers.delete(e.pointerId)
    if (this.pinch) {
      if (this.pointers.size < 2) this.pinch = null
      if (this.pointers.size) return
    }
    window.removeEventListener('pointermove', this.move)
    window.removeEventListener('pointerup', this.up)
    window.removeEventListener('pointercancel', this.up)
    if (this.pan) {
      this.pan = null
      return
    }
    const p = this.press
    this.press = null
    if (!p) return
    if (this.held) return this.drop()
    this.click(p.c)
  }

  private drop() {
    const c = this.held!
    this.held = null
    this.guideGoal = 0.1
    const at = this.preview
    this.preview = null
    if (this.overHand) {
      this.overHand = false
      c.place = 'hand'
      this.events.move({ kind: 'hand', id: c.id })
    } else if (at !== null) {
      c.place = 'line'
      this.events.move({ kind: 'line', id: c.id, at })
    } else {
      c.place = 'loose'
      const yaw = c.yaw * 0.5 + (Math.random() - 0.5) * 0.08
      this.events.move({
        kind: 'loose',
        id: c.id,
        x: round(c.goal.x),
        z: round(c.goal.z),
        yaw: round(yaw),
      })
    }
    this.layout()
    this.wake()
  }

  private click(c: Card) {
    if (c.place === 'hand') return this.open(c)
    // One click turns the card; a second one soon after opens it instead.
    if (this.pending && this.pending.c === c && performance.now() - this.pending.t < 300) {
      window.clearTimeout(this.pending.timer)
      this.pending = null
      return this.open(c)
    }
    const timer = window.setTimeout(() => {
      this.pending = null
      this.events.move({ kind: 'turn', id: c.id })
    }, 240)
    this.pending = { c, t: performance.now(), timer }
  }

  private open(c: Card) {
    this.setReading(c.id)
    this.events.move({ kind: 'open', id: c.id })
  }

  private wheel = (e: WheelEvent) => {
    e.preventDefault()
    this.aim(e)
    if (!e.ctrlKey && this.fanMore && this.py > this.ph * 0.72) {
      this.fanAt += Math.sign(e.deltaY + e.deltaX)
      return this.wake()
    }
    this.camGoal.r = clamp(this.camGoal.r * Math.exp(e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)), 6, 24)
    this.wake()
  }

  private key = (e: KeyboardEvent) => {
    if (e.key === ' ' && this.hovered && this.hovered.place !== 'hand') {
      e.preventDefault()
      this.events.move({ kind: 'turn', id: this.hovered.id })
    }
  }

  // ---------------------------------------------------------------- what the page lays over
  /** Where a card's foot is on screen, for the line written under it; null off the table. */
  foot(id: string): { x: number; y: number; w: number } | null {
    const c = this.cards.get(id)
    if (!c || !c.root.visible || (c.place !== 'line' && c.place !== 'loose')) return null
    _v.set(0, -CARD_H / 2, 0)
      .applyQuaternion(c.root.quaternion)
      .add(c.root.position)
      .project(this.camera)
    _v2
      .set(CARD_W, 0, 0)
      .applyQuaternion(c.root.quaternion)
      .add(c.root.position)
      .project(this.camera)
    const a = c.root.position.clone().project(this.camera)
    return {
      x: ((_v.x + 1) / 2) * this.pw,
      y: ((1 - _v.y) / 2) * this.ph,
      w: Math.abs(_v2.x - a.x) * this.pw,
    }
  }

  /** Where a card's head is on screen, for its name. */
  head(id: string): { x: number; y: number } | null {
    const c = this.cards.get(id)
    if (!c || !c.root.visible) return null
    _v.set(0, CARD_H * 0.42, 0)
      .applyQuaternion(c.root.quaternion)
      .add(c.root.position)
      .project(this.camera)
    return { x: ((_v.x + 1) / 2) * this.pw, y: ((1 - _v.y) / 2) * this.ph }
  }

  get fanScrolls() {
    return this.fanMore
  }

  // ---------------------------------------------------------------- frames
  private resize() {
    const w = this.host.clientWidth
    const h = this.host.clientHeight
    if (!w || !h) return
    this.pw = w
    this.ph = h
    this.renderer.setSize(w, h, false)
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
    this.fit()
    this.wake()
  }

  wake() {
    this.calm = 0
    if (!this.raf && this.visible && !this.gone) {
      this.last = performance.now()
      this.raf = requestAnimationFrame(this.loop)
    }
  }

  private loop = (now: number) => {
    this.raf = 0
    if (this.gone || !this.visible) return
    const dt = Math.min(1 / 20, (now - this.last) / 1000)
    this.last = now
    let motion = this.placeCamera(dt)
    this.updateGoals()
    this.cards.forEach((c) => {
      if (c.root.visible || c.place === 'hand') motion += c.step(dt, this.feel)
    })
    const gm = this.guide.material
    const gg = this.held ? this.guideGoal : 0.1
    gm.opacity += (gg - gm.opacity) * Math.min(1, dt * 10)
    const dm = this.dimmer.material
    const dg = this.reading ? 0.6 : 0
    dm.opacity += (dg - dm.opacity) * Math.min(1, dt * 9)
    motion += Math.abs(gg - gm.opacity) + Math.abs(dg - dm.opacity)
    this.renderer.render(this.scene, this.camera)
    this.events.frame()
    this.calm = motion < 0.00002 ? this.calm + 1 : 0
    if (this.calm < 20) this.raf = requestAnimationFrame(this.loop)
  }

  dispose() {
    this.gone = true
    cancelAnimationFrame(this.raf)
    if (this.pending) window.clearTimeout(this.pending.timer)
    window.removeEventListener('pointermove', this.move)
    window.removeEventListener('pointerup', this.up)
    window.removeEventListener('pointercancel', this.up)
    this.ro.disconnect()
    this.io.disconnect()
    this.cards.forEach((c) => c.dispose())
    this.renderer.dispose()
    this.renderer.forceContextLoss()
    this.renderer.domElement.remove()
  }
}
