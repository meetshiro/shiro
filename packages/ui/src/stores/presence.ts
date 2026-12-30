import { defineStore } from 'pinia'
import { computed, ref, shallowRef, watch } from 'vue'
import { useBackend } from '../backend/types'
import {
  peerColour,
  peerKey,
  type Cursor,
  type DeviceKind,
  type Spot,
  type SprintShare,
} from '../cloud/presence'
import { useBlocksStore } from './blocks'
import { useWorkspaceStore } from './workspace'

/** Another writer in the open cloud project, with their name and colour from the members list. */
export interface PeerView {
  /** Unique among the peers: the writer's id, with the device for the writer's own. */
  key: string
  user: string
  /** One of the writer's own other devices. */
  self: boolean
  /** What the device is, when it says. */
  device?: DeviceKind
  name: string
  initials: string
  /** `var(--peer-n)`: the same on every device. */
  colour: string
  scene: string | null
  block: number | null
  typing: boolean
  /** Their caret and selection in the scene's shared text; null from an older build. */
  cursor: Cursor | null
  /** Their sprint, while one runs. */
  sprint?: SprintShare
  /** Away since then (ms since 1970). */
  away?: number
  /** The comment whose thread they are typing a reply in. */
  replying?: string
  /** Their picture, as a `blob:` URL. */
  photo?: string
  /** Their role in the book. */
  role?: string
  /** The World or Research page they have open, outside Write (`Peer.world`). */
  world?: string
  /** They follow this writer: their caret and paragraph are not shown here. */
  followsMe?: true
}

interface Person {
  name: string
  initials: string
  colour: string
  /** Their picture, as a `blob:` URL once its bytes are here. */
  photo?: string
  /** Their role in the book. */
  role?: string
}

/** The members list is read again for someone new at most this often. */
const REFRESH_MS = 30000

type T = (key: string, named?: Record<string, unknown>) => string
/**
 * A peer's name as the writer reads it: a co-author's name, or "Your iPad" for one of the writer's
 * own other devices ("Your Mac, on the web" when it is the browser).
 */
export function peerName(p: Pick<PeerView, 'name' | 'self' | 'device'>, t: T) {
  if (!p.self) return p.name
  if (!p.device) return t('presence.device.other')
  const device = t(`presence.device.${p.device.on}`)
  return p.device.app === 'web' ? t('presence.device.web', { device }) : device
}

export function initialsOf(name: string) {
  const words = name.split(/[\s._-]+/).filter(Boolean)
  const two = words.length > 1 ? words[0]![0]! + words[1]![0]! : (words[0] ?? '?').slice(0, 2)
  return two.toUpperCase()
}

/**
 * Presence (spec section 12): who else is in the open cloud project and where, for the stack in
 * the header, the outline and the bars beside the text; and this device's own place, which Write
 * reports. Only members of the project are shown, under the name the project knows them by.
 */
/** What `following` starts with when it holds an outside agent's name, not a person's key. */
export const AGENT_KEY = 'agent:'

export const usePresenceStore = defineStore('presence', () => {
  const cloud = useBackend().cloud ?? null
  const workspace = useWorkspaceStore()
  const blocks = useBlocksStore()

  /** The open project, when it is a cloud project whose sync is open on this device. */
  const project = computed(() => {
    const id = workspace.currentId
    return id && cloud?.state.sync?.id === id ? id : null
  })

  const people = shallowRef(new Map<string, Person>())
  /** Members' pictures by hash, as `blob:` URLs, kept for the session (a few kilobytes each). */
  const photos = new Map<string, string>()
  const asking = new Set<string>()
  async function readPhoto(id: string, member: string, hash: string) {
    if (!cloud || asking.has(hash)) return
    asking.add(hash)
    try {
      const data = await cloud.api.memberPhoto(id, member, hash)
      if (!(data instanceof Uint8Array)) return
      const url = URL.createObjectURL(new Blob([data as Uint8Array<ArrayBuffer>]))
      photos.set(hash, url)
      const who = people.value.get(member)
      if (who && project.value === id) {
        const next = new Map(people.value)
        next.set(member, { ...who, photo: url })
        people.value = next
      }
    } catch {
      // An older server, or the picture went: the initials stay.
    } finally {
      asking.delete(hash)
    }
  }
  let readFor: string | null = null
  let readAt = -Infinity
  let reading = false
  async function readPeople(id: string) {
    if (!cloud || reading) return
    if (readFor === id && Date.now() - readAt < REFRESH_MS) return
    reading = true
    try {
      const { members } = await cloud.api.members(id)
      const out = new Map<string, Person>()
      members.forEach((m, i) => {
        const name = m.name || m.email.split('@')[0] || m.email
        const photo = m.photo ? photos.get(m.photo.hash) : undefined
        out.set(m.id, {
          name,
          initials: initialsOf(name),
          colour: peerColour(i),
          photo,
          role: m.role,
        })
      })
      if (project.value === id) people.value = out
      // Pictures not here yet: fetched once each, then the faces show them.
      for (const m of members)
        if (m.photo && !photos.has(m.photo.hash)) void readPhoto(id, m.id, m.photo.hash)
    } catch {
      // Offline or the server is away: nobody new is shown until the next try.
    } finally {
      readFor = id
      readAt = Date.now()
      reading = false
    }
  }

  const raw = computed(() => (project.value && cloud ? cloud.state.peers : []))
  watch(
    [raw, project],
    ([list, id], [, before]) => {
      if (id !== before) people.value = new Map()
      if (id && list.some((p) => !people.value.has(p.user))) void readPeople(id)
    },
    { immediate: true },
  )

  const peers = computed<PeerView[]>(() =>
    raw.value.flatMap((p) => {
      const who = people.value.get(p.user)
      // Someone the writer blocked is not shown: not their face, their caret nor their typing.
      if (!who || blocks.isMember(p.user)) return []
      const { self, ...rest } = p
      return [{ ...rest, ...who, key: peerKey(p), self: !!self }]
    }),
  )

  /** The writers in a scene. */
  const inScene = (id: string | null | undefined) =>
    id ? peers.value.filter((p) => p.scene === id) : []

  /**
   * Following someone (one of the peers, by key): this device's Write goes where they go and keeps
   * their caret on screen, until the writer types, scrolls, clicks in the text or presses Esc.
   */
  const following = ref<string | null>(null)
  const followed = computed(() =>
    following.value ? (peers.value.find((p) => p.key === following.value) ?? null) : null,
  )
  /**
   * The outside agent followed, by its name (`agent:<name>` in `following`): the presence stack
   * takes this device where the agent works, through its quiet stretches, and lets go after a
   * long silence.
   */
  const followsAgent = computed(() =>
    following.value?.startsWith(AGENT_KEY) ? following.value.slice(AGENT_KEY.length) : null,
  )
  let stopOn: (() => void) | null = null
  function follow(key: string) {
    unfollow()
    following.value = key
    // Listened for from the next turn, so the click that started it does not end it.
    const timer = setTimeout(() => {
      const stop = (e: Event) => {
        if (e instanceof KeyboardEvent && ['Shift', 'Meta', 'Control', 'Alt'].includes(e.key))
          return
        if ((e.target as Element | null)?.closest?.('[data-follow-keep]')) return
        unfollow()
      }
      const events = ['keydown', 'wheel', 'pointerdown', 'touchmove'] as const
      for (const e of events) window.addEventListener(e, stop, { capture: true, passive: true })
      stopOn = () => {
        for (const e of events) window.removeEventListener(e, stop, { capture: true })
      }
    })
    stopOn = () => clearTimeout(timer)
  }
  function unfollow() {
    stopOn?.()
    stopOn = null
    following.value = null
  }
  // They left the book, or the writer left the project: nobody to follow. An agent is let go by
  // the presence stack, which knows how long it has been quiet.
  watch([followed, project], ([p, id]) => {
    if (following.value && (!id || (!p && !followsAgent.value))) unfollow()
  })
  // Another book open: an agent followed was working in the other one.
  watch(
    () => workspace.currentId,
    () => {
      if (followsAgent.value) unfollow()
    },
  )
  // Shared, so the one followed does not have this device's caret moving in their text.
  watch(
    [following, project],
    ([key, id], [, before]) => {
      // Only a person followed is shared: an agent has no device to tell.
      const person = key && !key.startsWith(AGENT_KEY) ? key : null
      if (before && before !== id) cloud?.following(before, null)
      if (id) cloud?.following(id, person)
    },
    { immediate: true },
  )

  /**
   * The page this writer has open in World or Research (`Peer.world`), so whoever follows them
   * goes there too; null when they leave it.
   */
  function inWorld(place: string | null) {
    if (project.value) cloud?.inWorld(project.value, place)
  }

  /**
   * The lens the open project is on screen in (null once it is not), so Shiro Cloud can tell the
   * writer's outside agents which book they have open, and where.
   */
  function inLens(lens: string | null) {
    if (project.value) cloud?.inLens(project.value, lens)
  }

  /**
   * A scene to show in Write, asked from the faces (Go there, Follow): Write, when open, shows it
   * as its outline does, scrolling to it in the whole book, where the address alone may not change.
   */
  const goAsk = ref<{ scene: string; n: number } | null>(null)
  function goTo(scene: string) {
    goAsk.value = { scene, n: (goAsk.value?.n ?? 0) + 1 }
  }

  /** Where this writer is in the open project: a scene and a paragraph, or neither. */
  function here(spot: Spot | null) {
    if (project.value) cloud?.here(project.value, spot)
  }
  function typed() {
    if (project.value) cloud?.typed(project.value)
  }
  /** The writer is typing a reply in a comment's thread; null when they send or leave it. */
  function replying(comment: string | null) {
    if (project.value) cloud?.replying(project.value, comment)
  }
  /** The others typing a reply in a comment's thread now. */
  const replyingIn = (comment: string) =>
    peers.value.filter((p) => p.replying === comment && !p.away)
  /** This writer's sprint, shared with the others in the book; null once it ends. */
  function sprinting(s: SprintShare | null) {
    if (project.value) cloud?.sprinting(project.value, s)
  }
  /** The others in a sprint right now: a sprint that has ended stays shared until it is cleared. */
  const sprinters = (now: number) =>
    peers.value.filter((p) => !p.self && p.sprint && p.sprint.endsAt > now)

  // Leaving a project for Home or another one: no longer in any of its scenes.
  watch(
    () => workspace.currentId,
    (_now, before) => {
      if (before) {
        cloud?.here(before, null)
        cloud?.inWorld(before, null)
        cloud?.inLens(before, null)
      }
    },
  )

  /** The colour of whoever wrote with a Yjs client (a device) in the open project, if known. */
  function colourOfClient(client: number): string | null {
    const id = project.value
    const user = id && cloud ? cloud.clientUser(id, client) : null
    return user ? (people.value.get(user)?.colour ?? null) : null
  }

  /** Who wrote with a Yjs client in the open project: a co-author's id, never the writer's own. */
  function coauthorOfClient(client: number): string | null {
    const id = project.value
    const user = id && cloud ? cloud.clientUser(id, client) : null
    return user && user !== cloud?.state.account?.id ? user : null
  }

  /** A member of the open project, by id: their name and colour, or null for anyone else. */
  const person = (id: string) => people.value.get(id) ?? null
  /** Reads the members list, for who wrote what when nobody else is in the book. */
  function loadPeople() {
    if (project.value) void readPeople(project.value)
  }

  return {
    project,
    peers,
    inScene,
    here,
    inWorld,
    inLens,
    typed,
    replying,
    replyingIn,
    sprinting,
    sprinters,
    people,
    person,
    colourOfClient,
    coauthorOfClient,
    following,
    followed,
    followsAgent,
    follow,
    unfollow,
    goAsk,
    goTo,
    loadPeople,
  }
})
