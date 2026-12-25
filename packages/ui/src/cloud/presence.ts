import { AGENT_DOINGS, type AgentDoing, type AgentPlace } from '@shiro/ai'

/**
 * Presence in a cloud project (spec section 12): who else has it open, which scene they are in
 * and which paragraph, and whether they are typing. It rides on the Yjs awareness of the
 * project's existing sync connection, so it costs no connection of its own, and the server
 * neither stores nor checks it. Each device shares only its writer's id and place; names and
 * colours come from the project's members list, so a device cannot appear under someone else's
 * name, and an id that is not a member is not shown.
 */

/** What Shiro needs from a Yjs awareness (y-protocols); the sync provider's in the app. */
export interface AwarenessLike {
  clientID: number
  getStates(): Map<number, Record<string, unknown>>
  getLocalState(): Record<string, unknown> | null
  setLocalState(state: Record<string, unknown> | null): void
  on(event: 'change', cb: () => void): void
  off(event: 'change', cb: () => void): void
}

/**
 * A caret and selection in a scene's shared text (docs/coediting/README.md): Yjs relative
 * positions, base64, so they hold through other writers' edits. `h` is absent for a caret alone.
 */
export interface Cursor {
  a: string
  h?: string
}

/** Where this device's writer is: a scene (or note), a paragraph in it, and their cursor. */
export interface Spot {
  scene: string | null
  block: number | null
  /** Only in a scene bound for live editing. */
  cursor?: Cursor | null
}

/**
 * A writing sprint under way on a device, shared so the others in the book can see it and join:
 * when it ends (ms since 1970), how long it is, and the writer's own words in it so far.
 */
export interface SprintShare {
  endsAt: number
  minutes: number
  words: number
}

/** Another writer in the project, as their device shares it. */
export interface Peer {
  user: string
  scene: string | null
  block: number | null
  typing: boolean
  /** Null from a device on an older build, which shares only the paragraph. */
  cursor: Cursor | null
  /** Their sprint, while one runs; absent otherwise and from older builds. */
  sprint?: SprintShare
  /** What the device is, when it says (`DeviceKind`); absent from older builds. */
  device?: DeviceKind
  /** Away since then (ms since 1970): idle for a while, or the window hidden. */
  away?: number
  /**
   * The page they have open in World or Research, outside Write: `entry:<id>`, `board:<id>`,
   * `folder:<key>`, `view:<name>` or `home`. Absent while they write, and from older builds.
   */
  world?: string
  /** This device's writer is the one they follow: their caret is not shown here. */
  followsMe?: true
  /**
   * The writer's own other device: set only by `peersFrom`, with that device's awareness client,
   * so each of the writer's devices is listed on its own.
   */
  self?: { client: number }
}

/** What a device is, so the writer can tell their own devices apart: the app or the web, and on what. */
export interface DeviceKind {
  app: 'desktop' | 'web'
  on: 'mac' | 'windows' | 'linux' | 'iphone' | 'ipad' | 'android' | 'tablet' | 'other'
}
const ONS: DeviceKind['on'][] = [
  'mac',
  'windows',
  'linux',
  'iphone',
  'ipad',
  'android',
  'tablet',
  'other',
]

/** This device, from its user agent: an iPad that says it is a Mac is told apart by its touch screen. */
export function detectDevice(): DeviceKind {
  const g = globalThis as { __TAURI_INTERNALS__?: unknown; navigator?: Navigator }
  const ua = g.navigator?.userAgent ?? ''
  const touch = (g.navigator?.maxTouchPoints ?? 0) > 1
  const app: DeviceKind['app'] = g.__TAURI_INTERNALS__ ? 'desktop' : 'web'
  const on: DeviceKind['on'] = /iPhone/.test(ua)
    ? 'iphone'
    : /iPad/.test(ua) || (/Macintosh/.test(ua) && touch)
      ? 'ipad'
      : /Android/.test(ua)
        ? /Mobile/.test(ua)
          ? 'android'
          : 'tablet'
        : /Mac/.test(ua)
          ? 'mac'
          : /Windows/.test(ua)
            ? 'windows'
            : /Linux|CrOS/.test(ua)
              ? 'linux'
              : 'other'
  return { app, on }
}

/**
 * The awareness state, kept small: about a hundred bytes per update, forty more with a cursor.
 * `block` stays beside the cursor, so a device on an older build still shows the paragraph.
 */
interface Shared {
  v: 1
  u: string
  scene?: string
  block?: number
  typing?: true
  c?: Cursor
  /** A sprint under way: ends at (ms), minutes, words. */
  sp?: { e: number; m: number; w: number }
  /** This device holds or claims the analysis lease: the claim's counter (docs/analysis 10.5). */
  an?: number
  /** What the device is: `w` for the web, `a` for the app, then where it runs ("a:mac"). */
  d?: string
  /** Away since then (ms since 1970). */
  aw?: number
  /** The comment whose thread they are typing a reply in. */
  cr?: string
  /** The World or Research page open, outside Write (`Peer.world`). */
  wp?: string
  /** Whom this device follows: a peer key, the writer's id or `id#client` for their own device. */
  fo?: string
  /**
   * The lens this device shows the book in (`board`, `write`, `world`…): only for the book on its
   * screen, so Shiro Cloud tells an outside agent which book the writer has open, and where.
   */
  l?: string
}

/** User and scene ids: scenes are named by their file's path until they get an id of their own. */
const isId = (x: unknown): x is string =>
  typeof x === 'string' &&
  x.length > 0 &&
  x.length <= 512 &&
  [...x].every((c) => c.charCodeAt(0) >= 0x20)
const MAX_BLOCK = 100000
/** A relative position, base64: a few dozen characters at most. */
const isPos = (x: unknown): x is string =>
  typeof x === 'string' && x.length > 0 && x.length <= 200 && /^[A-Za-z0-9+/]+=*$/.test(x)
function parseCursor(x: unknown): Cursor | null {
  if (!x || typeof x !== 'object') return null
  const c = x as { a?: unknown; h?: unknown }
  if (!isPos(c.a)) return null
  return isPos(c.h) ? { a: c.a, h: c.h } : { a: c.a }
}

/** A lens's name in an address: `board`, `write`, `world`, `research`, `publish`. */
export const isLens = (x: unknown): x is string => typeof x === 'string' && /^[a-z]{1,24}$/.test(x)

/** A World page: `entry:<id>`, `board:<id>`, `folder:<key>`, `view:<name>` or `home`. */
const WORLD_PLACE = /^(home|(entry|board|folder|view):.+)$/
export const isWorldPlace = (x: unknown): x is string =>
  isId(x) && x.length <= 600 && WORLD_PLACE.test(x)

function parseSprint(x: unknown): SprintShare | null {
  if (!x || typeof x !== 'object') return null
  const s = x as { e?: unknown; m?: unknown; w?: unknown }
  const int = (v: unknown, max: number) =>
    Number.isInteger(v) && (v as number) >= 0 && (v as number) <= max
  if (!int(s.e, 8.64e15) || !int(s.m, 600) || (s.m as number) < 1 || !int(s.w, 1_000_000))
    return null
  return { endsAt: s.e as number, minutes: s.m as number, words: s.w as number }
}

// ---------------------------------------------------------------- outside agents

/**
 * Outside agents (MCP) at work in the book, as Shiro Cloud shares them in the awareness under
 * this user: never a member's id, never shown
 * as a writer.
 */
export const AGENTS_USER = 'shiro:agents'

/** An agent at work in the book: its key (the agent's client), name and the scene it is in. */
export interface AgentHere {
  key: string
  name: string
  scene: string | null
  /**
   * What it is doing: reading the book, exporting it, changing it or making a take. Null from a server that
   * does not say, taken as a change.
   */
  doing: AgentDoing | null
  /** When it last did something (ms since 1970, the server's clock). */
  at: number
  /**
   * Where its last call works, as the call named it (a scene, chapter or Notebook page, by id or
   * title): the device finds it in its book. Null from a server that does not say.
   */
  place: AgentPlace | null
}

/** An edit an agent is about to land, for the devices to play under its name first. */
export interface AgentPlay {
  /** Unique per edit. */
  id: string
  key: string
  name: string
  /** How long it plays (ms). */
  ms: number
  scene: string
  kind: 'replace' | 'insert'
  old?: string
  anchor?: string
  position?: 'before' | 'after'
  full?: boolean
  text: string
  /** A take of the scene being made, by its name: not in the book (`LiveEdit.take`). */
  take?: string
}

export interface AgentsInBook {
  /** The awareness client the server's changes come from. */
  client: number
  agents: AgentHere[]
  play: AgentPlay | null
}

const str = (x: unknown, max: number): x is string => typeof x === 'string' && x.length <= max

/** An agent's place as the server shares it (`w`), or null for anything else. */
function placeFrom(w: unknown): AgentPlace | null {
  if (!w || typeof w !== 'object') return null
  const { k, r, p, f } = w as { k?: unknown; r?: unknown; p?: unknown; f?: unknown }
  if (k !== 'scene' && k !== 'chapter' && k !== 'entry') return null
  if (!str(r, 200) || !r.trim()) return null
  // The scene a page of a chapter starts at, by its number in the chapter.
  const from = typeof f === 'number' && Number.isInteger(f) && f > 1 && f <= 10_000 ? f : null
  return {
    kind: k,
    ref: r.trim(),
    ...(p === 'text' || p === 'details' ? { part: p } : {}),
    ...(from ? { from } : {}),
  }
}

/** The agents Shiro Cloud says are at work, or null when it says none. */
export function agentsFrom(states: Map<number, unknown>): AgentsInBook | null {
  for (const [client, state] of states) {
    const s = state as { v?: unknown; u?: unknown; ag?: unknown; pl?: unknown } | null
    if (!s || s.v !== 1 || s.u !== AGENTS_USER || !Array.isArray(s.ag)) continue
    const agents: AgentHere[] = []
    for (const a of s.ag.slice(0, 8) as {
      k?: unknown
      n?: unknown
      s?: unknown
      d?: unknown
      at?: unknown
      w?: { k?: unknown; r?: unknown; p?: unknown } | null
    }[]) {
      if (!a || !isId(a.k) || !str(a.n, 80) || !a.n.trim()) continue
      agents.push({
        key: a.k,
        name: a.n.trim(),
        scene: isId(a.s) ? a.s : null,
        doing: AGENT_DOINGS.includes(a.d as AgentDoing) ? (a.d as AgentDoing) : null,
        at: typeof a.at === 'number' && Number.isFinite(a.at) ? a.at : 0,
        place: placeFrom(a.w),
      })
    }
    const pl = s.pl as {
      i?: unknown
      k?: unknown
      ms?: unknown
      e?: Record<string, unknown>
    } | null
    const e = pl?.e
    const who = pl && agents.find((a) => a.key === pl.k)
    const play: AgentPlay | null =
      who &&
      isId(pl.i) &&
      typeof pl.ms === 'number' &&
      pl.ms > 0 &&
      pl.ms <= 30_000 &&
      e &&
      isId(e.scene) &&
      (e.kind === 'replace' || e.kind === 'insert' || (e.kind === 'take' && str(e.take, 80))) &&
      str(e.text, 200_000)
        ? {
            id: pl.i,
            key: who.key,
            name: who.name,
            ms: pl.ms,
            scene: e.scene,
            // A take comes as a kind of its own, which a device before takes played does not
            // play into the scene's text.
            kind: e.kind === 'take' ? 'insert' : e.kind,
            text: e.text,
            ...(e.kind === 'take' && str(e.take, 80) ? { take: e.take, full: true } : {}),
            ...(str(e.old, 200_000) ? { old: e.old } : {}),
            ...(str(e.anchor, 4000) ? { anchor: e.anchor } : {}),
            ...(e.position === 'before' || e.position === 'after' ? { position: e.position } : {}),
            ...(e.full === true ? { full: true } : {}),
          }
        : null
    if (agents.length) return { client, agents, play }
  }
  return null
}

/** One device's shared state, or null for anything Shiro did not send. */
export function parseShared(x: unknown): Peer | null {
  if (!x || typeof x !== 'object') return null
  const s = x as Partial<Record<keyof Shared, unknown>>
  if (s.v !== 1 || !isId(s.u) || s.u === AGENTS_USER) return null
  const scene = isId(s.scene) ? s.scene : null
  const block =
    scene &&
    Number.isInteger(s.block) &&
    (s.block as number) >= 0 &&
    (s.block as number) < MAX_BLOCK
      ? (s.block as number)
      : null
  const sprint = parseSprint(s.sp)
  const device = parseDevice(s.d)
  const away =
    Number.isInteger(s.aw) && (s.aw as number) > 0 && (s.aw as number) < 8.64e15
      ? (s.aw as number)
      : null
  return {
    user: s.u,
    scene,
    block,
    typing: !!scene && s.typing === true,
    cursor: scene ? parseCursor(s.c) : null,
    ...(sprint ? { sprint } : {}),
    ...(device ? { device } : {}),
    ...(away ? { away } : {}),
    ...(isId(s.cr) && s.cr.length <= 128 ? { replying: s.cr } : {}),
    ...(!scene && isWorldPlace(s.wp) ? { world: s.wp } : {}),
  }
}

/** Whom a device follows, as it shares it, if anyone. */
function followsOf(x: unknown): string | null {
  if (!x || typeof x !== 'object') return null
  const fo = (x as { fo?: unknown }).fo
  return isId(fo) && fo.length <= 600 ? fo : null
}

function parseDevice(x: unknown): DeviceKind | null {
  if (typeof x !== 'string') return null
  const [a, on] = x.split(':')
  const app = a === 'a' ? 'desktop' : a === 'w' ? 'web' : null
  return app && ONS.includes(on as DeviceKind['on']) ? { app, on: on as DeviceKind['on'] } : null
}
const deviceCode = (d: DeviceKind) => `${d.app === 'desktop' ? 'a' : 'w'}:${d.on}`

/**
 * The other writers in the project: one per person, however many devices they have open (the one
 * typing, else one in a scene). The writer's own other devices come first, each on its own and
 * marked `self`, when this device's client id is given; this device itself never. A device that
 * follows this one (by the writer's id, or by `id#client` from the writer's own other device) is
 * marked `followsMe`.
 */
export function peersFrom(
  states: Map<number, unknown>,
  me: string | null,
  myClient: number | null = null,
): Peer[] {
  const rank = (p: Peer) => (p.away ? -1 : 0) + (p.typing ? 2 : p.scene ? 1 : 0)
  const out = new Map<string, Peer>()
  const mine: Peer[] = []
  const myKey = me !== null && myClient !== null ? `${me}#${myClient}` : null
  for (const [client, state] of states) {
    const parsed = parseShared(state)
    if (!parsed) continue
    const fo = me !== null ? followsOf(state) : null
    const p: Peer =
      fo !== null && (fo === me || fo === myKey) ? { ...parsed, followsMe: true } : parsed
    if (p.user === me) {
      if (myClient !== null && client !== myClient) mine.push({ ...p, self: { client } })
      continue
    }
    const had = out.get(p.user)
    if (!had || rank(p) > rank(had)) out.set(p.user, p)
  }
  mine.sort((a, b) => a.self!.client - b.self!.client)
  return [
    ...mine,
    ...[...out.values()].sort((a, b) => (a.user < b.user ? -1 : a.user > b.user ? 1 : 0)),
  ]
}

/** A peer's key among the others: the writer's id, or theirs and the device for their own. */
export const peerKey = (p: Peer) => (p.self ? `${p.user}#${p.self.client}` : p.user)

export interface SenderOptions {
  /** At most one update this often while the caret moves or the writer types (ms). */
  every?: number
  /** Typing shows this long after the last keystroke (ms). */
  typingFor?: number
}

/**
 * This device's place, sent over awareness. Moving to another scene is sent at once; moving
 * within one, and typing, at most once a second. Nothing is sent when nothing changed.
 */
export class PresenceSender {
  private spot: Spot = { scene: null, block: null }
  private typing = false
  private sprinting: SprintShare | null = null
  private leaseN: number | null = null
  /** The window is hidden: the cursor is not shared until it shows again. */
  private hidden = false
  /** Away since then (ms), or null while the writer is here. */
  private awaySince: number | null = null
  /** The comment thread a reply is being typed in, for a few seconds after each key. */
  private replyIn: string | null = null
  /** The World or Research page open (`Peer.world`), outside Write. */
  private worldAt: string | null = null
  /** The peer this device follows, by key. */
  private follows: string | null = null
  /** The lens the book is on screen in, or null when another book (or none) is. */
  private lensIn: string | null = null
  private replyTimer: ReturnType<typeof setTimeout> | undefined
  private sent = ''
  private last = -Infinity
  private timer: ReturnType<typeof setTimeout> | undefined
  private typingTimer: ReturnType<typeof setTimeout> | undefined
  private readonly every: number
  private readonly typingFor: number

  constructor(
    private awareness: AwarenessLike,
    private user: string,
    o: SenderOptions = {},
    /** What this device is, so the writer's other devices can name it. */
    private device: DeviceKind | null = null,
  ) {
    this.every = o.every ?? 1000
    this.typingFor = o.typingFor ?? 3000
    this.flush()
  }

  /** The scene the writer is in, if any. */
  get scene() {
    return this.spot.scene
  }

  /** The writer moved: to another scene (sent now), or within one. Null when they left it. */
  move(spot: Spot) {
    const scene = isId(spot.scene) ? spot.scene : null
    const block = scene && spot.block !== null && spot.block >= 0 ? spot.block : null
    const cursor = scene ? parseCursor(spot.cursor) : null
    if (
      scene === this.spot.scene &&
      block === this.spot.block &&
      JSON.stringify(cursor) === JSON.stringify(this.spot.cursor ?? null)
    )
      return
    const other = scene !== this.spot.scene
    this.spot = { scene, block, cursor }
    if (other) {
      this.typing = false
      clearTimeout(this.typingTimer)
      this.flush()
    } else this.soon()
  }

  /** The writer typed in the scene they are in. */
  typed() {
    if (!this.spot.scene) return
    clearTimeout(this.typingTimer)
    this.typingTimer = setTimeout(() => {
      this.typing = false
      this.soon()
    }, this.typingFor)
    if (this.typing) return
    this.typing = true
    this.soon()
  }

  /** A sprint started (sent now), its words grew (at most once a second), or it ended (now). */
  sprint(s: SprintShare | null) {
    const was = this.sprinting
    this.sprinting = s
      ? { endsAt: s.endsAt, minutes: s.minutes, words: Math.max(0, s.words) }
      : null
    if (!s || !was || was.endsAt !== s.endsAt) this.flush()
    else if (was.words !== s.words) this.soon()
  }

  /** Claims or renews the analysis lease with a new counter, or gives it up (null); sent now. */
  lease(n: number | null) {
    if (n === this.leaseN) return
    this.leaseN = n
    this.flush()
  }

  /** The window was hidden (no cursor shared) or shown again. */
  hide(hidden: boolean) {
    if (hidden === this.hidden) return
    this.hidden = hidden
    this.flush()
  }

  /** The writer typed a reply in a comment's thread (sent at once), or left the box (null). */
  replying(comment: string | null) {
    clearTimeout(this.replyTimer)
    const id = comment && isId(comment) && comment.length <= 128 ? comment : null
    if (id)
      this.replyTimer = setTimeout(() => {
        this.replyIn = null
        this.soon()
      }, this.typingFor + 1000)
    if (id === this.replyIn) return
    this.replyIn = id
    this.flush()
  }

  /** The writer opened a page in World or Research (sent now), or left it (null). */
  world(place: string | null) {
    const at = isWorldPlace(place) ? place : null
    if (at === this.worldAt) return
    this.worldAt = at
    this.flush()
  }

  /** This device follows a peer, by key (sent now), or stopped (null). */
  follow(key: string | null) {
    const k = isId(key) && key.length <= 600 ? key : null
    if (k === this.follows) return
    this.follows = k
    this.flush()
  }

  /** The book is on screen in this lens (sent now), or it is no longer the book on screen (null). */
  lens(l: string | null) {
    const v = isLens(l) ? l : null
    if (v === this.lensIn) return
    this.lensIn = v
    this.flush()
  }

  /** The writer went away (idle, or the window hidden a while), or came back (null). Sent now. */
  away(since: number | null) {
    if ((since === null) === (this.awaySince === null)) return
    this.awaySince = since === null ? null : Math.round(since)
    this.flush()
  }

  destroy() {
    clearTimeout(this.timer)
    clearTimeout(this.typingTimer)
    clearTimeout(this.replyTimer)
  }

  private soon() {
    if (this.timer) return
    const wait = this.last + this.every - Date.now()
    if (wait <= 0) return this.flush()
    this.timer = setTimeout(() => this.flush(), wait)
  }

  private flush() {
    clearTimeout(this.timer)
    this.timer = undefined
    const state: Shared = { v: 1, u: this.user }
    if (this.spot.scene) {
      state.scene = this.spot.scene
      if (this.spot.block !== null) state.block = this.spot.block
      if (this.typing) state.typing = true
      if (this.spot.cursor && !this.hidden && this.awaySince === null) state.c = this.spot.cursor
    }
    if (this.awaySince !== null) state.aw = this.awaySince
    if (this.replyIn) state.cr = this.replyIn
    // A scene in Write is where they are; the World page only counts outside it.
    if (!this.spot.scene && this.worldAt) state.wp = this.worldAt
    if (this.follows) state.fo = this.follows
    if (this.lensIn) state.l = this.lensIn
    if (this.sprinting)
      state.sp = {
        e: Math.round(this.sprinting.endsAt),
        m: this.sprinting.minutes,
        w: Math.round(this.sprinting.words),
      }
    if (this.leaseN !== null) state.an = this.leaseN
    if (this.device) state.d = deviceCode(this.device)
    const key = JSON.stringify(state)
    if (key === this.sent) return
    this.sent = key
    this.last = Date.now()
    this.awareness.setLocalState(state as unknown as Record<string, unknown>)
  }
}

/** The peer colours in the design tokens (`--peer-1` to `--peer-5`). */
export const PEER_COLOURS = 5

/** A member's colour: their place in the members list, so every device shows the same one. */
export function peerColour(index: number) {
  return `var(--peer-${(Math.max(0, index) % PEER_COLOURS) + 1})`
}

/**
 * The analysis lease claims in a project's awareness, this device's own included: each device's
 * client id and its claim's counter (docs/analysis section 10.5).
 */
export function leaseClaims(
  states: Map<number, Record<string, unknown>>,
): { client: number; n: number; user: string }[] {
  const out: { client: number; n: number; user: string }[] = []
  for (const [client, raw] of states) {
    const s = raw as Partial<Shared> | null
    if (!s || s.v !== 1 || typeof s.an !== 'number' || !Number.isFinite(s.an) || !isId(s.u))
      continue
    out.push({ client, n: s.an, user: s.u })
  }
  return out
}
