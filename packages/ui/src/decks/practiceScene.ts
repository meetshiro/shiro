import {
  ACESFilmicToneMapping,
  AdditiveBlending,
  CircleGeometry,
  Color,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  Fog,
  Group,
  HemisphereLight,
  LatheGeometry,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PCFSoftShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  Quaternion,
  Raycaster,
  Scene,
  SphereGeometry,
  SpotLight,
  SRGBColorSpace,
  Vector2,
  Vector3,
  WebGLRenderer,
  type Material,
  type Texture,
} from 'three'
import { CARD_H, CARD_T, EDGE, FACE, clamp, loadFace, lying, mix, paint } from './cardKit'

// The Practice Deck's table (docs/decks.md, "The Practice Deck"): the writer's small round table
// at the end of the night, its lamp lit, and the deck's five piles laid on it face down, one for
// each feeling, each in its own light of one dawn. The pile that fits the writer's moment comes
// forward into the lamplight; a click on a pile draws its top card, which rises, turns over and
// comes up to the eye. The scene only draws: what is drawn comes back through `events`, the page
// keeps it, and says what is out through setState. Loaded on its own, only when the deck opens.

export interface PracticeColours {
  ink: string
  night: string
  glow: string
  deep: string
}
export interface PracticeFace {
  id: string
  front: string | null
  back: string | null
}
export interface PracticePile {
  id: string
  name: string
  hint: string
  cards: PracticeFace[]
}
export interface PracticeState {
  /** The pile that fits the writer's moment: forward, in the lamplight. */
  chosen: string
  /** The card out of its pile: up to the eye while it is read, else lying face up before her. */
  out: { id: string; pile: string; reading: boolean } | null
}
export interface PracticeEvents {
  /** A pile was clicked: draw from it. */
  draw(pile: string): void
  /** The card out was clicked while lying on the table: read it again. */
  read(id: string): void
  /** A click away from the card being read: lay it down on the table. */
  lay(): void
  /** The pile under the pointer, or null. */
  hover(pile: string | null): void
  /** The card being read was turned over by a click: true when its reverse is up. */
  turned(down: boolean): void
  frame(): void
}

// ------------------------------------------------------------------------------ feel

interface Feel {
  k: number
  z: number
  ease: number
  rot: number
  flipLift: number
  fk: number
  fz: number
}
const SPRING: Feel = { k: 120, z: 0.72, ease: 0, rot: 7, flipLift: 0.5, fk: 80, fz: 0.8 }
const QUIET: Feel = { k: 0, z: 0, ease: 18, rot: 18, flipLift: 0, fk: 0, fz: 0 }

/** The table's top, the piles on it, and where the card out lies. */
const TOP = 0.06
const RADIUS = 5.4
const LAID = new Vector3(2.75, 0, 1.35)
/** Where it lies on a narrow screen: under the two rows of piles. */
const LAID_NARROW = new Vector3(0.7, 0, 2.75)
const LAMP = new Vector3(-4.35, 0, -2.75)

const _v = new Vector3()
const _yaw = new Quaternion()

/** A small seeded random: a pile is stacked the same way every time it is drawn. */
const jitter = (n: number) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453
  return x - Math.floor(x) - 0.5
}

type Place = 'pile' | 'read' | 'laid'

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
  /** 0: the front up (or to the eye); π: face down. */
  f = Math.PI
  fv = 0
  goalF = Math.PI
  place: Place = 'pile'
  /** While in its pile its back shows the pile's cover; out of it, its own reverse. */
  covered = true
  loaded = { front: '', back: '' }
  loading = { front: false, back: false }
  /** Its place in its pile, 0 at the bottom. */
  slot = 0
  hover = 0

  constructor(
    readonly t: PracticeScene,
    public face: PracticeFace,
    public pile: string,
    edge: Material[],
    blank: string,
  ) {
    // A little of each face glows on its own, so the art reads the same away from the lamp.
    this.front = new MeshStandardMaterial({ color: blank, roughness: 0.6, emissive: '#2e2e2e' })
    this.back = new MeshStandardMaterial({ color: blank, roughness: 0.6, emissive: '#2e2e2e' })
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
    t.scene.add(this.root)
  }

  get id() {
    return this.face.id
  }

  private setMap(m: MeshStandardMaterial, tex: Texture | null) {
    if (m.map && m.map !== this.t.coverOf(this.pile)) m.map.dispose()
    m.map = tex
    m.emissiveMap = tex
    m.color.set(tex ? '#ffffff' : this.t.blank)
    m.needsUpdate = true
  }

  /** The pile's cover on its back while it is in the pile. */
  cover() {
    this.covered = true
    this.loaded.back = ''
    this.setMap(this.back, this.t.coverOf(this.pile))
  }

  /** Loads a face once it is needed: the front when it turns up, its own reverse once out. */
  need(side: 'front' | 'back') {
    const url = this.face[side]
    if (!url || this.loaded[side] === url || this.loading[side]) return
    this.loading[side] = true
    loadFace(url)
      .then((tex) => {
        if (this.t.gone || (side === 'back' && this.covered)) return tex.dispose()
        this.setMap(this[side], tex)
        this.loaded[side] = url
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
      this.pos.lerp(this.goal, a)
      this.f += (this.goalF - this.f) * a
      this.vel.set(0, 0, 0)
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
    this.root.quaternion.copy(this.q)
    const turning = Math.sin(clamp(Math.abs(this.f), 0, Math.PI)) * F.flipLift
    this.root.position.set(
      this.pos.x,
      this.pos.y + (this.place === 'read' ? 0 : turning),
      this.pos.z,
    )
    this.flipper.rotation.y = this.f
    const shadows = this.place !== 'read'
    if (this.meshes[0]!.castShadow !== shadows) for (const m of this.meshes) m.castShadow = shadows
    // Out of its pile, its own reverse takes the cover's place once the front is up, so the
    // swap is never seen.
    if (this.covered && this.place !== 'pile' && Math.abs(this.f) < Math.PI / 2) {
      this.covered = false
      this.need('back')
    }
    this.need('front')
    return (
      this.pos.distanceToSquared(this.goal) +
      Math.abs(this.goalF - this.f) +
      this.vel.lengthSq() +
      (1 - Math.abs(this.q.dot(this.goalQ)))
    )
  }

  dispose() {
    if (this.front.map) this.front.map.dispose()
    if (this.back.map && this.back.map !== this.t.coverOf(this.pile)) this.back.map.dispose()
    this.front.dispose()
    this.back.dispose()
    this.t.scene.remove(this.root)
  }
}

// ------------------------------------------------------------------------------ the scene

export class PracticeScene {
  readonly scene = new Scene()
  readonly blank: string
  private renderer: WebGLRenderer
  private camera = new PerspectiveCamera(34, 1, 0.1, 80)
  private cards = new Map<string, Card>()
  private piles: PracticePile[] = []
  private covers = new Map<string, Texture>()
  /** The piles whose light has been read from their first card. */
  private lit = new Set<string>()
  private placed = false
  private spots = new Map<string, Vector3>()
  private state: PracticeState = { chosen: '', out: null }
  private feel: Feel
  private edge: Material[]
  private pool: Mesh<PlaneGeometry, MeshBasicMaterial>
  private dimmer: Mesh<PlaneGeometry, MeshBasicMaterial>
  private ray = new Raycaster()
  private ndc = new Vector2()
  private cam = { r: 10, phi: 0.62, target: new Vector3(0, 0, 0.5) }
  private camGoal = { r: 10, target: new Vector3(0, 0, 0.5) }
  private hovered: string | null = null
  private press: { x: number; y: number } | null = null
  private poolAt = new Vector3()
  private raf = 0
  private last = 0
  private calm = 0
  private visible = true
  private pw = 1
  private ph = 1
  private colours: PracticeColours
  gone = false
  private ro: ResizeObserver
  private io: IntersectionObserver

  constructor(
    private host: HTMLElement,
    colours: PracticeColours,
    private events: PracticeEvents,
    opts: { quiet: boolean },
  ) {
    this.colours = colours
    this.feel = opts.quiet ? QUIET : SPRING
    const r = (this.renderer = new WebGLRenderer({ antialias: true }))
    r.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    r.shadowMap.enabled = true
    r.shadowMap.type = PCFSoftShadowMap
    r.outputColorSpace = SRGBColorSpace
    r.toneMapping = ACESFilmicToneMapping
    r.toneMappingExposure = 1.0
    r.domElement.className = 'practice-canvas'
    r.domElement.tabIndex = -1
    host.prepend(r.domElement)
    this.scene.add(this.camera)
    this.blank = mix(colours.glow, colours.night, 0.45)
    this.edge = [
      new MeshBasicMaterial({ visible: false }),
      new MeshStandardMaterial({ color: '#efece2', roughness: 0.8 }),
    ]
    this.room(colours)
    this.pool = this.makePool()
    this.dimmer = new Mesh(
      new PlaneGeometry(40, 40),
      new MeshBasicMaterial({
        color: colours.deep,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      }),
    )
    this.dimmer.position.z = -2.6
    this.camera.add(this.dimmer)
    const el = r.domElement
    el.addEventListener('pointerdown', this.down)
    el.addEventListener('pointermove', this.moveOver)
    el.addEventListener('pointerleave', () => this.setHover(null))
    el.addEventListener('pointerup', this.up)
    this.ro = new ResizeObserver(() => this.resize())
    this.ro.observe(host)
    this.io = new IntersectionObserver(([e]) => {
      this.visible = !!e?.isIntersecting
      this.wake()
    })
    this.io.observe(host)
    this.resize()
  }

  // ---------------------------------------------------------------- the room and the table
  private room(c: PracticeColours) {
    const deep = new Color(c.deep)
    this.scene.background = deep
    this.scene.fog = new Fog(deep, 14, 30)
    // The floor, far below in the dark, so the table's edge has somewhere to fall off to.
    const floor = new Mesh(
      new PlaneGeometry(60, 60),
      new MeshStandardMaterial({ color: mix(c.deep, c.night, 0.5), roughness: 1 }),
    )
    floor.rotation.x = -Math.PI / 2
    floor.position.y = -3.2
    floor.receiveShadow = true
    this.scene.add(floor)

    // Her table: small and round, plain wood, worn paler where the pages lie.
    const wood = paint(1024, 1024, (g, w, h) => {
      g.fillStyle = '#6e4b32'
      g.fillRect(0, 0, w, h)
      for (let i = 0; i < 260; i++) {
        const y = Math.random() * h
        g.strokeStyle = `rgba(${Math.random() < 0.5 ? '40,24,14' : '150,110,78'},${0.05 + Math.random() * 0.1})`
        g.lineWidth = 1 + Math.random() * 3
        g.beginPath()
        g.moveTo(0, y)
        for (let x = 0; x <= w; x += 64)
          g.lineTo(x, y + Math.sin(x / 140 + i) * 6 + Math.sin(x / 37 + i * 3) * 1.5)
        g.stroke()
      }
      const worn = g.createRadialGradient(w / 2, h * 0.56, 40, w / 2, h / 2, w * 0.5)
      worn.addColorStop(0, 'rgba(240,215,170,.16)')
      worn.addColorStop(1, 'rgba(0,0,0,.22)')
      g.fillStyle = worn
      g.fillRect(0, 0, w, h)
      for (let i = 0; i < 4000; i++) {
        g.fillStyle = `rgba(255,240,220,${Math.random() * 0.03})`
        g.fillRect(Math.random() * w, Math.random() * h, 1.5, 1.5)
      }
    })
    const top = new Mesh(
      new CylinderGeometry(RADIUS, RADIUS, TOP * 2, 96, 1),
      new MeshStandardMaterial({ map: wood, roughness: 0.68, metalness: 0 }),
    )
    top.position.y = -TOP
    top.receiveShadow = true
    top.castShadow = true
    this.scene.add(top)
    // Its rim, a shade darker, and the one turned leg going down into the dark.
    const rim = new Mesh(
      new CylinderGeometry(RADIUS - 0.02, RADIUS - 0.3, 0.22, 96, 1, true),
      new MeshStandardMaterial({ color: '#3e2818', roughness: 0.75 }),
    )
    rim.position.y = -TOP * 2 - 0.11
    this.scene.add(rim)
    const leg = new Mesh(
      new LatheGeometry(
        [
          [0.5, 0],
          [0.32, -0.25],
          [0.26, -0.9],
          [0.4, -1.2],
          [0.22, -1.6],
          [0.24, -2.6],
          [0.7, -3.2],
        ].map(([x, y]) => new Vector2(x!, y!)),
        32,
      ),
      new MeshStandardMaterial({ color: '#4a3020', roughness: 0.7 }),
    )
    leg.position.y = -TOP * 2
    this.scene.add(leg)

    this.lamp()

    // The dark before dawn at the window: cool, from the right, low.
    this.scene.add(new HemisphereLight(mix('#ffffff', c.glow, 0.55), c.deep, 0.75))
    const dawn = new DirectionalLight(mix(c.glow, '#ffffff', 0.35), 1.1)
    dawn.position.set(9, 7, -4)
    this.scene.add(dawn)
  }

  /** Her lamp, left lit: the one warm thing, and the light the piles are read by. */
  private lamp() {
    const g = new Group()
    g.position.copy(LAMP)
    g.scale.setScalar(0.72)
    const brass = new MeshStandardMaterial({ color: '#a8854a', roughness: 0.35, metalness: 0.7 })
    const base = new Mesh(new CylinderGeometry(0.42, 0.5, 0.1, 40), brass)
    base.position.y = 0.05
    const stem = new Mesh(new CylinderGeometry(0.045, 0.045, 1.7, 16), brass)
    stem.position.y = 0.95
    const shade = new Mesh(
      new CylinderGeometry(0.42, 0.78, 0.7, 48, 1, true),
      new MeshStandardMaterial({
        color: '#f3ddb0',
        emissive: '#f0b060',
        emissiveIntensity: 0.3,
        roughness: 0.9,
        side: DoubleSide,
      }),
    )
    shade.position.y = 1.95
    const bulb = new Mesh(
      new SphereGeometry(0.16, 20, 12),
      new MeshBasicMaterial({ color: '#fff1d0' }),
    )
    bulb.position.y = 1.72
    for (const m of [base, stem, shade]) m.castShadow = true
    g.add(base, stem, shade, bulb)
    this.scene.add(g)
    // A wide cone down from the bulb, not a point light: one shadow map instead of six, so the
    // table stays light on a small graphics card.
    const light = new SpotLight('#ffc98a', 40, 22, 1.25, 0.85, 1.4)
    light.position.set(LAMP.x, 1.22, LAMP.z)
    light.target.position.set(LAMP.x + 3.6, 0, LAMP.z + 3.4)
    light.castShadow = true
    light.shadow.mapSize.set(1024, 1024)
    light.shadow.bias = -0.0015
    light.shadow.radius = 4
    this.scene.add(light, light.target)
    // The lamp's pool on the wood.
    const pool = new Mesh(
      new CircleGeometry(4.2, 48),
      new MeshBasicMaterial({
        map: glowTexture('255,200,140'),
        transparent: true,
        opacity: 0.22,
        depthWrite: false,
        blending: AdditiveBlending,
      }),
    )
    pool.rotation.x = -Math.PI / 2
    pool.position.set(LAMP.x + 0.7, 0.003, LAMP.z + 0.7)
    this.scene.add(pool)
  }

  /** The soft light under the pile that fits: it follows the pile as it comes forward. */
  private makePool() {
    const m = new Mesh(
      new PlaneGeometry(2.6, 3.4),
      new MeshBasicMaterial({
        map: glowTexture('255,228,180'),
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: AdditiveBlending,
      }),
    )
    m.rotation.x = -Math.PI / 2
    m.position.y = 0.004
    this.scene.add(m)
    return m
  }

  // ---------------------------------------------------------------- what to draw
  coverOf(pile: string): Texture | null {
    return this.covers.get(pile) ?? null
  }

  /** The piles and their cards. Each pile's cover takes the light of its first card. */
  setPiles(piles: PracticePile[]) {
    this.piles = piles
    const keep = new Set(piles.flatMap((p) => p.cards.map((c) => c.id)))
    for (const [id, c] of this.cards)
      if (!keep.has(id)) {
        c.dispose()
        this.cards.delete(id)
      }
    piles.forEach((p, i) => {
      if (!this.covers.has(p.id)) this.covers.set(p.id, coverTexture(p, i, this.colours, null))
      const first = p.cards[0]?.front
      if (first && !this.lit.has(p.id)) {
        this.lit.add(p.id)
        void lightOf(first).then((light) => {
          if (this.gone || !light) return
          const old = this.covers.get(p.id)
          const tex = coverTexture(p, i, this.colours, light)
          this.covers.set(p.id, tex)
          for (const c of this.cards.values()) if (c.pile === p.id && c.covered) c.cover()
          old?.dispose()
          this.wake()
        })
      }
      p.cards.forEach((f, k) => {
        const c = this.cards.get(f.id)
        if (c) c.face = f
        else {
          const made = new Card(this, f, p.id, this.edge, this.blank)
          made.cover()
          // Stacked in printed order, the first card on top.
          made.slot = p.cards.length - 1 - k
          this.cards.set(f.id, made)
        }
      })
    })
    // Faces arrive one by one and come back through here: only the first time are the cards set
    // down where they belong without moving there.
    const first = !this.placed
    this.placed = true
    this.fit()
    this.arrange()
    this.layout(first)
    this.wake()
  }

  setState(s: PracticeState) {
    const was = this.state.out
    this.state = s
    // The card that was out goes back under its pile when another comes out, or none is.
    if (was && was.id !== s.out?.id) {
      const c = this.cards.get(was.id)
      if (c) {
        c.place = 'pile'
        c.cover()
        // Under the others: it was read, the rest have not been.
        const others = [...this.cards.values()].filter((x) => x.pile === c.pile && x !== c)
        for (const o of others) o.slot++
        c.slot = 0
      }
    }
    if (s.out) {
      const c = this.cards.get(s.out.id)
      if (c) {
        // The drawn card is the pile's top one: its cover looks like every other in the pile.
        if (c.place === 'pile') {
          const inPile = [...this.cards.values()].filter(
            (x) => x.pile === c.pile && x.place === 'pile',
          )
          const top = inPile.reduce((a, b) => (b.slot > a.slot ? b : a), c)
          if (top !== c) {
            const slot = top.slot
            top.slot = c.slot
            c.slot = slot
            top.goal.copy(c.goal)
            top.pos.copy(c.pos)
            top.goalQ.copy(c.goalQ)
            top.q.copy(c.q)
            this.placeInPile(c)
            c.snap()
          }
        }
        // Out of the pile, its picture comes up first; a turn shows its reverse.
        if (c.place === 'pile') c.goalF = 0
        c.place = s.out.reading ? 'read' : 'laid'
      }
    }
    this.layout(false)
    this.wake()
  }

  /** Turns the card being read over. */
  turn() {
    const out = this.state.out
    const c = out?.reading ? this.cards.get(out.id) : null
    if (!c) return
    c.goalF = c.goalF === 0 ? Math.PI : 0
    this.events.turned(c.goalF !== 0)
    this.wake()
  }

  /** Where each pile sits: an arc across the back of the table, two rows on a narrow screen. */
  private arrange() {
    const n = this.piles.length
    const narrow = this.camera.aspect < 0.9
    this.spots.clear()
    this.piles.forEach((p, i) => {
      if (narrow && n > 3) {
        const back = Math.ceil(n / 2)
        const row = i < back ? 0 : 1
        const k = row ? i - back : i
        const m = row ? n - back : back
        const x = (k - (m - 1) / 2) * 1.5
        this.spots.set(p.id, new Vector3(x, 0, row ? 1.2 : -1.2))
      } else {
        const x = (i - (n - 1) / 2) * 1.62
        this.spots.set(p.id, new Vector3(x, 0, -1.25 + Math.abs(x) * 0.16))
      }
    })
  }

  private placeInPile(c: Card) {
    const spot = this.spots.get(c.pile)
    if (!spot) return
    const chosen = c.pile === this.state.chosen
    const k = c.slot
    // By its place, not by the card: two cards that swap places in a pile look the same.
    const seed = k * 7 + this.piles.findIndex((p) => p.id === c.pile) * 31
    const hover = this.hovered === c.pile && this.isTop(c) ? 0.12 : 0
    c.goal.set(
      spot.x + jitter(seed) * 0.05,
      CARD_T / 2 + 0.001 + k * (CARD_T + 0.003) + hover + (chosen ? 0.02 : 0),
      spot.z + jitter(seed + 1) * 0.05 + (chosen ? this.forward() : 0),
    )
    lying(jitter(seed + 2) * 0.09, c.goalQ)
    c.goalF = Math.PI
  }

  /** How far the pile that fits comes forward: less where the piles stand in two rows. */
  private forward() {
    return this.camera.aspect < 0.9 ? 0.45 : 0.95
  }

  private isTop(c: Card) {
    let top = -1
    for (const x of this.cards.values())
      if (x.pile === c.pile && x.place === 'pile') top = Math.max(top, x.slot)
    return c.slot === top
  }

  private layout(first: boolean) {
    for (const c of this.cards.values()) {
      if (c.place === 'pile') this.placeInPile(c)
      else if (c.place === 'laid') {
        // Set down beside the piles, face up, a little turned toward her.
        c.goal.copy(this.camera.aspect < 0.9 ? LAID_NARROW : LAID).setY(CARD_T / 2 + 0.002)
        lying(-0.16, c.goalQ)
        c.goalF = 0
      }
    }
    const spot = this.spots.get(this.state.chosen)
    if (spot) this.poolAt.set(spot.x, 0.004, spot.z + this.forward())
    if (first) {
      this.updateGoals()
      for (const c of this.cards.values()) c.snap()
      this.pool.position.copy(this.poolAt)
    }
  }

  private updateGoals() {
    const out = this.state.out
    const c = out?.reading ? this.cards.get(out.id) : null
    if (!c) return
    const d = this.readingDistance()
    // A little above the middle, clear of the words and buttons under it.
    const lift = 2 * d * Math.tan((this.camera.fov / 2) * (Math.PI / 180))
    _v.set(0, lift * (this.camera.aspect < 0.9 ? 0.1 : 0.07), -d).applyMatrix4(
      this.camera.matrixWorld,
    )
    c.goal.copy(_v)
    // Up to the eye, a touch askew, as a card held in the hand is.
    c.goalQ.copy(this.camera.quaternion).multiply(_yaw.setFromAxisAngle(_v.set(0, 0, 1), -0.025))
  }

  /** Close enough to read, far enough that the whole card shows, on any screen. */
  private readingDistance() {
    const tan = Math.tan((this.camera.fov / 2) * (Math.PI / 180))
    const byHeight = (CARD_H * 1.55) / (2 * tan)
    const byWidth = 1.6 / (2 * tan * this.camera.aspect)
    return Math.max(byHeight, byWidth, 2.2)
  }

  // ---------------------------------------------------------------- camera
  private fit() {
    const narrow = this.camera.aspect < 0.9
    const span = narrow ? 5.2 : Math.max(this.piles.length, 3) * 1.62 + 1.2
    const fovh = 2 * Math.atan(Math.tan((17 * Math.PI) / 180) * this.camera.aspect)
    this.camGoal.r = clamp(((span * 0.56) / Math.tan(fovh / 2)) * 1.02, 8.2, 19)
    this.camGoal.target.set(0, 0, narrow ? 0.2 : 0.2)
  }

  private placeCamera(dt: number): number {
    const a = 1 - Math.exp(-dt * 6)
    const c = this.cam
    c.r += (this.camGoal.r - c.r) * a
    c.target.lerp(this.camGoal.target, a)
    this.camera.position.set(0, Math.cos(c.phi), Math.sin(c.phi)).multiplyScalar(c.r).add(c.target)
    this.camera.lookAt(c.target)
    this.camera.updateMatrixWorld()
    return Math.abs(this.camGoal.r - c.r) + c.target.distanceTo(this.camGoal.target)
  }

  // ---------------------------------------------------------------- input
  private aim(e: { clientX: number; clientY: number }) {
    const r = this.renderer.domElement.getBoundingClientRect()
    this.pw = r.width || 1
    this.ph = r.height || 1
    this.ndc.set(((e.clientX - r.left) / this.pw) * 2 - 1, -((e.clientY - r.top) / this.ph) * 2 + 1)
    this.ray.setFromCamera(this.ndc, this.camera)
  }

  private hit(): Card | null {
    const meshes: Mesh[] = []
    for (const c of this.cards.values()) meshes.push(...c.meshes)
    const h = this.ray.intersectObjects(meshes, false)[0]
    return (h?.object.userData.card as Card | undefined) ?? null
  }

  private moveOver = (e: PointerEvent) => {
    this.aim(e)
    const c = this.hit()
    const reading = !!this.state.out?.reading
    this.setHover(c && c.place === 'pile' && !reading ? c.pile : null)
    this.renderer.domElement.style.cursor = c && (c.place !== 'pile' || !reading) ? 'pointer' : ''
  }

  private setHover(pile: string | null) {
    if (this.hovered === pile) return
    this.hovered = pile
    this.events.hover(pile)
    this.layout(false)
    this.wake()
  }

  private down = (e: PointerEvent) => {
    if (e.button !== 0) return
    this.press = { x: e.clientX, y: e.clientY }
  }

  private up = (e: PointerEvent) => {
    const p = this.press
    this.press = null
    if (!p || Math.hypot(e.clientX - p.x, e.clientY - p.y) > 8) return
    this.aim(e)
    const c = this.hit()
    const out = this.state.out
    if (out?.reading) {
      // While a card is read, a click on it turns it; anywhere else lays it down.
      if (c && c.id === out.id) this.turn()
      else this.events.lay()
      return
    }
    if (!c) return
    if (c.place === 'laid') return this.events.read(c.id)
    if (c.place === 'pile') this.events.draw(c.pile)
  }

  // ---------------------------------------------------------------- what the page lays over
  /** Where a pile's foot is on screen, for its name under it; null before the first frame. */
  pileFoot(id: string): { x: number; y: number } | null {
    const spot = this.spots.get(id)
    if (!spot) return null
    const chosen = id === this.state.chosen
    _v.set(spot.x, 0, spot.z + CARD_H / 2 + 0.12 + (chosen ? this.forward() : 0)).project(
      this.camera,
    )
    return { x: ((_v.x + 1) / 2) * this.pw, y: ((1 - _v.y) / 2) * this.ph }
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
    this.arrange()
    this.layout(false)
    if (!this.last) {
      this.cam.r = this.camGoal.r
      this.cam.target.copy(this.camGoal.target)
    }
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
    for (const c of this.cards.values()) motion += c.step(dt, this.feel)
    // The pool of light follows the pile that fits; the room dims while a card is read.
    this.pool.position.lerp(this.poolAt, 1 - Math.exp(-dt * 8))
    const pm = this.pool.material
    const pg = this.state.chosen && !this.state.out?.reading ? 0.55 : 0.18
    pm.opacity += (pg - pm.opacity) * Math.min(1, dt * 6)
    const dm = this.dimmer.material
    const dg = this.state.out?.reading ? 0.62 : 0
    dm.opacity += (dg - dm.opacity) * Math.min(1, dt * 8)
    motion += Math.abs(pg - pm.opacity) + Math.abs(dg - dm.opacity)
    motion += this.pool.position.distanceToSquared(this.poolAt)
    this.renderer.render(this.scene, this.camera)
    this.events.frame()
    this.calm = motion < 0.00002 ? this.calm + 1 : 0
    if (this.calm < 20) this.raf = requestAnimationFrame(this.loop)
  }

  dispose() {
    this.gone = true
    cancelAnimationFrame(this.raf)
    this.ro.disconnect()
    this.io.disconnect()
    for (const c of this.cards.values()) c.dispose()
    for (const t of this.covers.values()) t.dispose()
    this.renderer.dispose()
    this.renderer.forceContextLoss()
    this.renderer.domElement.remove()
  }
}

// ------------------------------------------------------------------------------ helpers

/** The app's serif, as its tokens set it: the words on a cover are set in it too. */
function serif(): string {
  try {
    const v = getComputedStyle(document.documentElement).getPropertyValue('--font-serif').trim()
    return v || 'serif'
  } catch {
    return 'serif'
  }
}

/** A soft round glow, white at the middle, for pools of light. */
function glowTexture(rgb: string): Texture {
  return paint(256, 256, (g, w, h) => {
    const r = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2)
    r.addColorStop(0, `rgba(${rgb},1)`)
    r.addColorStop(0.45, `rgba(${rgb},.45)`)
    r.addColorStop(1, `rgba(${rgb},0)`)
    g.fillStyle = r
    g.fillRect(0, 0, w, h)
  })
}

/** The light of a pile: the sky of its first card's picture, where each pile's dawn shows. */
async function lightOf(url: string): Promise<string | null> {
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    const c = document.createElement('canvas')
    c.width = 6
    c.height = 10
    const g = c.getContext('2d', { willReadFrequently: true })
    if (!g) return null
    // The sky only: the upper part of the front, above the painting's ground.
    g.drawImage(img, 0, 0, img.naturalWidth, img.naturalHeight * 0.42, 0, 0, 6, 10)
    const d = g.getImageData(0, 0, 6, 10).data
    let r = 0
    let gr = 0
    let b = 0
    for (let i = 0; i < d.length; i += 4) {
      r += d[i]!
      gr += d[i + 1]!
      b += d[i + 2]!
    }
    const n = d.length / 4
    return '#' + new Color(r / n / 255, gr / n / 255, b / n / 255).getHexString()
  } catch {
    return null
  }
}

/**
 * The back of a card while it lies in its pile: the pile's light as a sky going down to a
 * horizon, the sun at its place in the dawn (one pile each, below the horizon for the first),
 * and the pile's name and feeling, as a pile's divider would carry them.
 */
function coverTexture(
  p: PracticePile,
  i: number,
  c: PracticeColours,
  light: string | null,
): Texture {
  const sky = light ?? mix(c.glow, c.night, 0.3)
  const dark = new Color(sky).getHSL({ h: 0, s: 0, l: 0 }).l < 0.45
  return paint(512, Math.round(512 * CARD_H), (g, w, h) => {
    const grad = g.createLinearGradient(0, 0, 0, h)
    grad.addColorStop(0, mix(sky, c.deep, dark ? 0.35 : 0.12))
    grad.addColorStop(0.62, sky)
    grad.addColorStop(1, mix(sky, '#ffffff', 0.28))
    g.fillStyle = grad
    g.fillRect(0, 0, w, h)
    // The sun's place in the one dawn the five piles make.
    const sunY = h * (0.66 - i * 0.07)
    const sun = g.createRadialGradient(w / 2, sunY, 0, w / 2, sunY, w * 0.3)
    sun.addColorStop(0, 'rgba(255,244,222,.95)')
    sun.addColorStop(0.18, 'rgba(255,236,204,.55)')
    sun.addColorStop(1, 'rgba(255,236,204,0)')
    g.fillStyle = sun
    g.fillRect(0, 0, w, h)
    // The mountain, the same on every pile.
    g.fillStyle = mix(sky, c.deep, dark ? 0.6 : 0.32)
    g.beginPath()
    g.moveTo(0, h * 0.7)
    g.lineTo(w * 0.28, h * 0.6)
    g.lineTo(w * 0.47, h * 0.49)
    g.lineTo(w * 0.58, h * 0.56)
    g.lineTo(w * 0.78, h * 0.62)
    g.lineTo(w, h * 0.66)
    g.lineTo(w, h)
    g.lineTo(0, h)
    g.fill()
    g.fillStyle = mix(sky, c.deep, dark ? 0.75 : 0.45)
    g.fillRect(0, h * 0.74, w, h)
    // The border and the words.
    g.strokeStyle = dark ? 'rgba(255,255,255,.55)' : mix(c.ink, sky, 0.25)
    g.lineWidth = 6
    g.strokeRect(26, 26, w - 52, h - 52)
    g.fillStyle = dark ? '#fbf7ee' : c.ink
    g.textAlign = 'center'
    g.font = `500 ${Math.round(w * 0.17)}px ${serif()}`
    g.fillText(p.name, w / 2, h * 0.24, w - 90)
    g.font = `italic ${Math.round(w * 0.092)}px ${serif()}`
    g.globalAlpha = 0.9
    g.fillText(p.hint, w / 2, h * 0.24 + w * 0.15, w - 90)
    g.globalAlpha = 1
  })
}
