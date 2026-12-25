import { agentDoing, agentPlace, type AgentDoing, type AgentPlace } from '@shiro/ai'
import { fieldsOf, parseFile, undoHistory, type HistoryEntry } from '@shiro/core'
import { defineStore } from 'pinia'
import { computed, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  agentNews,
  agentOf,
  changesOf,
  oldValueLine,
  type ChangeRow,
  type FieldNews,
  type SceneNews,
} from '../composables/agentNews'
import { saveEverything } from '../composables/saving'
import { useBackend } from '../backend/types'
import { useAlternativesStore } from './alternatives'
import { useShiroStore } from './shiro'
import { useWorkspaceStore } from './workspace'

/**
 * An agent stays in the header this long after its last call or change: long enough for it to
 * write a whole scene between two calls (as Shiro Cloud keeps it, server AGENT_STAYS_MS).
 */
export const WORKING_MS = 3 * 60_000
/** The list under a collaborator's face holds what they changed in this long. */
export const CHANGES_FOR_MS = 12 * 3600_000
const KEY = 'shiro.agentNews.'

interface Kept {
  /** When this device started keeping track for the project: older agent work is not news. */
  base: string
  /** Scene id to when the writer last looked at what agents did there. */
  scenes: Record<string, string>
  /** Scene id, then detail (front matter key), to when the writer last saw it in the drawer. */
  fields?: Record<string, Record<string, string>>
  /** Notebook page (World, Research) id to when the writer last looked at what agents did there. */
  entries?: Record<string, string>
  /** Page id, then field (front matter key, or `ENTRY_NOTES`), to when the writer saw it there. */
  entryFields?: Record<string, Record<string, string>>
}

/** A page's notes (its body), as one of its fields in the news of a Notebook page. */
export const ENTRY_NOTES = '#notes'
/** Front matter of a Notebook page the writer never sees as a field. */
const ENTRY_BOOKKEEPING = new Set([
  'id',
  'type',
  'prompts',
  'slot',
  'check',
  'tracker',
  'template',
  'ai_filled',
  'include',
])

/**
 * What outside agents changed in a Notebook page (World, Research) that the writer has not looked
 * at yet: who, when, and each field it changed with what it held before the first unseen change.
 */
export interface EntryNews {
  entry: string
  /** The page's name as the change saw it. */
  title: string
  /** The agent behind the newest change. */
  by: string
  at: string
  /** The agent made the page, or sent it to the trash. */
  page?: 'added' | 'trashed'
  /** The fields it changed, read from the page before and now: empty until read, or none. */
  fields: Record<string, FieldNews>
}

/** An agent at work in the open book, for the header's presence stack. */
export interface AgentAtWork {
  key: string
  name: string
  /** What it is doing: making a take, changing the book, exporting it, or only reading it. */
  doing: AgentDoing
  /**
   * The scene it is in: the one its last call names, else the one it last changed in the last
   * minute.
   */
  scene: string | null
  /** The Notebook page (World, Research) its last call names. */
  entry: string | null
  /** Where its last call works, found in the open book; null when it names nowhere known. */
  place: PlaceHere | null
  at: number
}

/** A place in the open book an agent works in, found from what its call named. */
export interface PlaceHere {
  kind: 'scene' | 'chapter' | 'entry'
  /** The scene's, chapter's or entry's id. */
  id: string
  part?: 'text' | 'details'
  /**
   * A chapter read a page at a time: the scene its page starts at, where Go and Follow open the
   * chapter instead of at its first scene.
   */
  scene?: string
}

/** One step of an agent's way through the book, for the trail on its card. */
export interface TrailStep {
  place: PlaceHere
  doing: AgentAtWork['doing']
  at: number
}

/** The steps an agent's trail keeps. */
const TRAIL = 6

/** What a notice or the strip under a scene title asked Write to do once the scene is open. */
export interface AgentNewsAsk {
  kind: 'compare' | 'beside'
  scene: string
  alternative: string
  n: number
}

/**
 * Agents calling the app's own MCP server now, by client id: written by the agents store as each
 * request comes (before any component made this store), read for the presence stack.
 */
interface AgentCall {
  name: string
  doing: AgentAtWork['doing']
  at: number
  /** The scene Shiro Cloud says it is in (an id). */
  scene?: string | null
  /** Where the call works, as it names it. */
  place?: AgentPlace | null
  /** The project open when it called, on this device: a place names nothing in another book. */
  project?: string | null
}
const agentCalls = ref<Record<string, AgentCall>>({})

/**
 * An agent called the app's MCP server: `body` is the JSON-RPC request, `project` the book open
 * then.
 */
export function noteAgentCall(
  client: { id: string; name: string },
  body: string,
  project: string | null = null,
) {
  let doing: AgentAtWork['doing'] | null = null
  let place: AgentPlace | null = null
  try {
    const message = JSON.parse(body) as unknown
    doing = agentDoing(message)
    place = agentPlace(message)
  } catch {
    /* not JSON: not a tool call */
  }
  if (!doing) return
  agentCalls.value = {
    ...agentCalls.value,
    [client.id]: { name: client.name, doing, at: Date.now(), place, project },
  }
}

/** The scenes under a chapter or part, in the book's order. */
function docsIn(n: { kind: string; id: string; children: unknown[] }): string[] {
  if (n.kind !== 'folder') return [n.id]
  return (n.children as (typeof n)[]).flatMap(docsIn)
}

/**
 * What outside agents made or changed in the open book that the writer has not looked at yet
 * (composables/agentNews.ts): the outline dots those scenes, Write says it under the title, and a
 * card under the agent's face in the header says when it makes a take. Also which agents are at work right now,
 * for the presence stack. What the writer has seen is kept per device and project.
 */
export const useAgentNewsStore = defineStore('agentNews', () => {
  const workspace = useWorkspaceStore()
  const alts = useAlternativesStore()
  const { t, te, tm } = useI18n()

  // ---------------------------------------------------------------- what was seen, kept

  const kept = ref<Kept | null>(null)
  function readKept(id: string | null): Kept | null {
    if (!id) return null
    try {
      const raw = localStorage.getItem(KEY + id)
      const k = raw ? (JSON.parse(raw) as Kept) : null
      if (k && typeof k.base === 'string' && k.scenes && typeof k.scenes === 'object') return k
    } catch {
      /* private window or bad data: start again */
    }
    const fresh = { base: new Date().toISOString(), scenes: {} }
    writeKept(id, fresh)
    return fresh
  }
  function writeKept(id: string, k: Kept) {
    try {
      localStorage.setItem(KEY + id, JSON.stringify(k))
    } catch {
      /* not kept across launches then */
    }
  }

  // ---------------------------------------------------------------- the history it reads

  /** Takes made since the book opened in this window, and the ones already said. */
  let startedAt = new Date().toISOString()
  const madeNoticed = new Set<string>()
  /**
   * Takes agents made since the book opened, not yet looked at: the card under the agent's face in
   * the header (never in the chat, which is the writer's and Shiro's). Newest last.
   */
  const made = ref<{ scene: string; id: string; name: string; by: string }[]>([])
  /** Ticks to recount who is at work. */
  const tick = ref(Date.now())

  const entries = shallowRef<HistoryEntry[]>([])
  /** Agents' and co-authors' entries of the last hours (`changesOf`). */
  const others = shallowRef<HistoryEntry[]>([])
  /** `entry:scene` of agent changes the writer watched land in the scene open before them. */
  const watched = ref(new Set<string>())
  /** The scene open in Write, whose changes the writer sees as they land. */
  const watching = ref<string | null>(null)
  /** Agent entries already read, with when each last grew: new ones are what just landed. */
  let known: Map<string, string> | null = null

  let timer: ReturnType<typeof setTimeout> | null = null
  let fresh = false
  function reload(again = false) {
    fresh ||= again
    if (timer) return
    timer = setTimeout(() => {
      timer = null
      const f = fresh
      fresh = false
      void read(f)
    }, 250)
  }
  async function read(again: boolean) {
    const v = workspace.vault
    if (!v) {
      entries.value = []
      return
    }
    const list = await v.history.list(again ? { fresh: true } : {}).catch(() => [])
    if (workspace.vault !== v) return
    const agents = list.filter((e) => e.source === 'agent')
    const seeing = watching.value && document.visibilityState === 'visible' ? watching.value : null
    if (known && seeing) {
      const next = new Set(watched.value)
      for (const e of agents)
        if (known.get(e.id) !== e.end && e.ops.some((o) => o.node === seeing))
          next.add(`${e.id}:${seeing}`)
      if (next.size !== watched.value.size) watched.value = next
    }
    known = new Map(agents.map((e) => [e.id, e.end]))
    entries.value = agents
    // Every collaborator's changes of the last hours, agents and co-authors alike, for the list
    // under each face in the header.
    const since = new Date(Date.now() - CHANGES_FOR_MS).toISOString()
    const me = v.history.by
    others.value = list.filter(
      (e) => e.end >= since && (e.source === 'agent' || (!!e.by && e.by !== me)),
    )
    tick.value = Date.now()
  }

  let off: (() => void) | null = null
  watch(
    () => workspace.vault,
    (v) => {
      off?.()
      off = v ? v.history.onChange(() => reload()) : null
      kept.value = readKept(workspace.currentId)
      known = null
      watched.value = new Set()
      madeNoticed.clear()
      made.value = []
      startedAt = new Date().toISOString()
      reload(true)
    },
    { immediate: true },
  )
  watch(
    () => workspace.externalChange,
    () => reload(true),
  )
  watch(
    () => workspace.version,
    () => reload(),
  )

  // ---------------------------------------------------------------- the news

  /** Details named by other keys than `scene.<key>` in the app's words. */
  const FIELD_WORDS: Record<string, string> = {
    synopsis: 'scene.synopsis',
    beats: 'beatsCard.title',
    tips: 'scenePlan.tips',
    story_time: 'scene.storyTime',
  }
  /**
   * A scene detail's name as the writer knows it (Description, Beats, POV, one of the book's own
   * properties), or null for bookkeeping the writer never sees (ai_filled…).
   */
  function fieldName(key: string): string | null {
    const words = FIELD_WORDS[key] ?? `scene.${key}`
    if (te(words) && typeof tm(words) === 'string') return t(words)
    void workspace.version
    const v = workspace.vault
    return (v && fieldsOf(v).find((f) => f.key === key)?.name) || null
  }
  const isField = (key: string) => fieldName(key) !== null
  /** The plan's details, said by name alone: their value is long, and shown where they are. */
  const PLAN = new Set(['beats', 'synopsis', 'tips'])
  /**
   * A detail an agent changed, as news says it: its name, with what it holds now when that is
   * short ("Status (First draft)"), so a status an agent set is read without opening the drawer.
   */
  function detailWords(scene: string, key: string): string {
    const name = fieldName(key) ?? key
    if (PLAN.has(key)) return name
    void workspace.version
    const now = workspace.vault?.node(scene)?.meta[key]
    const line = typeof now === 'string' || typeof now === 'number' ? oldValueLine(now, 32) : null
    return line ? t('agentNews.detailValue', { name, value: line }) : name
  }
  const news = computed<Record<string, SceneNews>>(() => {
    void workspace.version
    const v = workspace.vault
    const k = kept.value
    if (!v || !k) return {}
    return agentNews({
      entries: entries.value,
      alternatives: alts.lists,
      seen: k.scenes,
      seenFields: k.fields,
      base: k.base,
      watched: watched.value,
      isScene: (id) => {
        const n = v.node(id)
        return !!n && n.kind !== 'folder'
      },
      isField,
    })
  })
  const of = (scene: string | null | undefined): SceneNews | null =>
    (scene && news.value[scene]) || null

  /**
   * Now, or the time of the newest change seen when that is later: a change made on Shiro Cloud
   * carries the server's clock, and one stamped a little ahead of this device's would stay news
   * for ever if "seen" were this device's time alone.
   */
  const seenAt = (newest: string) => {
    const now = new Date().toISOString()
    return newest > now ? newest : now
  }

  /** The writer looked at what agents did in a scene: it is no longer news. */
  function markSeen(scene: string) {
    if (made.value.some((m) => m.scene === scene))
      made.value = made.value.filter((m) => m.scene !== scene)
    const id = workspace.currentId
    const k = kept.value
    const had = news.value[scene]
    if (!id || !k || !had) return
    const next = { ...k, scenes: { ...k.scenes, [scene]: seenAt(had.at) } }
    // The scene's own time now covers each of its details.
    if (next.fields?.[scene]) {
      next.fields = { ...next.fields }
      delete next.fields[scene]
    }
    kept.value = next
    writeKept(id, next)
  }

  /**
   * The writer saw these details of a scene where they are shown (the drawer): they are no longer
   * news. What else an agent did there (its words, a take, other details) stays news.
   */
  function markFieldsSeen(scene: string, keys: string[]) {
    const id = workspace.currentId
    const k = kept.value
    const had = news.value[scene]
    const mine = had ? keys.filter((key) => had.fields[key]) : []
    if (!id || !k || !mine.length) return
    const of = { ...k.fields?.[scene] }
    for (const key of mine) of[key] = seenAt(had!.fields[key]!.at)
    const next = { ...k, fields: { ...k.fields, [scene]: of } }
    kept.value = next
    writeKept(id, next)
  }

  /** The writer has seen all of it, in every scene: after an agent changed many at once. */
  function markAllSeen() {
    const scenes = Object.keys(news.value)
    if (made.value.some((m) => scenes.includes(m.scene)))
      made.value = made.value.filter((m) => !scenes.includes(m.scene))
    const id = workspace.currentId
    const k = kept.value
    if (!id || !k || !scenes.length) return
    const next = { ...k, scenes: { ...k.scenes }, fields: { ...k.fields } }
    for (const s of scenes) {
      next.scenes[s] = seenAt(news.value[s]!.at)
      delete next.fields[s]
    }
    kept.value = next
    writeKept(id, next)
  }

  // ---------------------------------------------------------------- Notebook pages

  /**
   * Agents' changes to Notebook pages since the writer last looked at each, from the history:
   * who and when, the page before the first of them (a file the history keeps).
   */
  const entryChanges = computed(() => {
    const k = kept.value
    const out: Record<
      string,
      {
        title: string
        by: string
        at: string
        first: string
        before: string | null
        page?: EntryNews['page']
      }
    > = {}
    if (!k) return out
    for (const e of entries.value) {
      if (e.undoneBy || e.undoes) continue
      for (const op of e.ops) {
        if (op.kind !== 'entry') continue
        const seen = k.entries?.[op.node]
        const since = seen && seen > k.base ? seen : k.base
        if (e.end <= since) continue
        const page = op.after === null ? 'trashed' : op.before === null ? 'added' : undefined
        const had = out[op.node]
        if (!had) {
          out[op.node] = {
            title: op.title,
            by: agentOf(e),
            at: e.end,
            first: e.end,
            before: op.before,
            ...(page ? { page } : {}),
          }
          continue
        }
        if (e.end > had.at) {
          had.at = e.end
          had.by = agentOf(e) || had.by
          had.title = op.title
          if (page === 'trashed') had.page = 'trashed'
          else if (had.page === 'trashed') delete had.page
        }
        if (e.end < had.first) {
          had.first = e.end
          had.before = op.before
          if (page === 'added') had.page = 'added'
        }
      }
    }
    return out
  })
  /** Each changed page's text before its first unseen change, by the history's file name. */
  const beforeTexts = shallowRef<Record<string, ReturnType<typeof parseFile>>>({})
  watch([entryChanges, () => workspace.worldVersion], async ([list]) => {
    const v = workspace.vault
    if (!v) return
    const want = Object.values(list)
      .map((c) => c.before)
      .filter((b): b is string => !!b && !(b in beforeTexts.value))
    if (!want.length) return
    const read = await Promise.all(
      want.map(async (b) => {
        const text = await v.history.entryText(b).catch(() => null)
        return [b, text === null ? null : parseFile(text.replace(/\r\n?/g, '\n'))] as const
      }),
    )
    if (workspace.vault !== v) return
    // A file not there yet (it syncs after the entry) is read again at the next change.
    const got = read.filter(
      (r): r is readonly [string, ReturnType<typeof parseFile>] => r[1] !== null,
    )
    if (got.length) beforeTexts.value = { ...beforeTexts.value, ...Object.fromEntries(got) }
  })
  watch(
    () => workspace.vault,
    () => (beforeTexts.value = {}),
  )
  const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)
  /** Notebook page id to what agents changed there that the writer has not looked at yet. */
  const entryNews = computed<Record<string, EntryNews>>(() => {
    void workspace.worldVersion
    const w = workspace.world
    const k = kept.value
    const out: Record<string, EntryNews> = {}
    for (const [id, c] of Object.entries(entryChanges.value)) {
      const now = w?.get(id)
      if (!now && c.page !== 'trashed') continue
      const fields: Record<string, FieldNews> = {}
      const was = c.before ? beforeTexts.value[c.before] : null
      if (now && was && c.page !== 'added') {
        const shown = k?.entryFields?.[id]
        const field = (key: string, from: unknown) => {
          if (shown?.[key] && c.at <= shown[key]) return
          fields[key] = {
            by: c.by,
            at: c.at,
            first: c.first,
            ...(from === undefined ? {} : { from }),
          }
        }
        const keys = new Set([...Object.keys(was.data), ...Object.keys(now.data)])
        for (const key of keys)
          if (!ENTRY_BOOKKEEPING.has(key) && !same(was.data[key], now.data[key]))
            field(key, was.data[key])
        if (was.body.trim() !== now.body.trim()) field(ENTRY_NOTES, was.body.trim() || undefined)
        // Every change seen where it shows: nothing is news there any more.
        if (!Object.keys(fields).length) continue
      }
      out[id] = {
        entry: id,
        title: now?.name ?? c.title,
        by: c.by,
        at: c.at,
        ...(c.page ? { page: c.page } : {}),
        fields,
      }
    }
    return out
  })
  const entryOf = (id: string | null | undefined): EntryNews | null =>
    (id && entryNews.value[id]) || null
  /** A field of a Notebook page an agent changed that the writer has not looked at yet. */
  const entryFieldNews = (id: string | null | undefined, key: string): FieldNews | null =>
    entryOf(id)?.fields[key] ?? null

  /** The writer looked at what agents did in a Notebook page: it is no longer news. */
  function markEntrySeen(id: string) {
    const project = workspace.currentId
    const k = kept.value
    const had = entryNews.value[id]
    if (!project || !k || !had) return
    const next = { ...k, entries: { ...k.entries, [id]: seenAt(had.at) } }
    if (next.entryFields?.[id]) {
      next.entryFields = { ...next.entryFields }
      delete next.entryFields[id]
    }
    kept.value = next
    writeKept(project, next)
  }
  /** The writer saw these fields of a Notebook page where they show: they are no longer news. */
  function markEntryFieldsSeen(id: string, keys: string[]) {
    const project = workspace.currentId
    const k = kept.value
    const had = entryNews.value[id]
    const mine = had ? keys.filter((key) => had.fields[key]) : []
    if (!project || !k || !mine.length) return
    const of = { ...k.entryFields?.[id] }
    for (const key of mine) of[key] = seenAt(had!.fields[key]!.at)
    const next = { ...k, entryFields: { ...k.entryFields, [id]: of } }
    kept.value = next
    writeKept(project, next)
  }
  /** A Notebook page's field as the writer knows it: its row's name, or "Notes" for the body. */
  function entryFieldName(key: string): string {
    if (key === ENTRY_NOTES) return t('world.notes')
    if (key === 'aliases') return t('world.aliases')
    if (te(`world.fields.${key}`)) return t(`world.fields.${key}`)
    return fieldName(key) ?? key.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase())
  }

  // ---------------------------------------------------------------- the notice

  const ask = ref<AgentNewsAsk | null>(null)
  function request(kind: AgentNewsAsk['kind'], scene: string, alternative: string) {
    ask.value = { kind, scene, alternative, n: (ask.value?.n ?? 0) + 1 }
  }
  watch(
    () => alts.lists,
    (lists) => {
      const fresh: { scene: string; id: string; name: string; by: string }[] = []
      for (const [scene, list] of Object.entries(lists))
        for (const a of list)
          if (a.origin === 'agent' && a.at > startedAt && !madeNoticed.has(a.id)) {
            madeNoticed.add(a.id)
            fresh.push({ scene, id: a.id, name: a.name, by: a.by ?? '' })
          }
      if (fresh.length) say(fresh)
    },
    { deep: true },
  )
  function say(fresh: typeof made.value) {
    // A take of the scene open in Write is said by the strip under its title: no card over the
    // header (and over the pane beside, where it is read) to say it twice.
    const elsewhere = fresh.filter((m) => m.scene !== watching.value)
    if (elsewhere.length) made.value = [...made.value, ...elsewhere]
  }
  // The scene opens: its strip says the rest, so the card lets its takes go.
  watch(watching, (id) => {
    if (id && made.value.some((m) => m.scene === id))
      made.value = made.value.filter((m) => m.scene !== id)
  })
  /** The card is closed, or one of its takes was opened: all of them, or one scene's. */
  function dismissMade(scene?: string) {
    made.value = scene ? made.value.filter((m) => m.scene !== scene) : []
  }

  // ---------------------------------------------------------------- at work now

  // Agents at work in a cloud book, as Shiro Cloud says (cloud/presence.ts): their faces join the
  // stack, and each edit plays in the open editor under their name before it lands.
  const cloud = useBackend().cloud ?? null
  /** When each cloud agent last called, by the server's clock: a new time is a new call. */
  const cloudAt = new Map<string, number>()
  if (cloud)
    watch(
      () => cloud.state.agents,
      (inBook) => {
        if (!inBook || cloud.state.sync?.id !== workspace.currentId) return
        const now = Date.now()
        const next = { ...agentCalls.value }
        // The awareness lists every agent in the book each time one of them calls: only the one
        // whose own call is new is at work now. The others keep their time, counted back from the
        // newest by the server's own clock, so an agent that paused rests and leaves on its own.
        const newest = Math.max(...inBook.agents.map((a) => a.at))
        for (const a of inBook.agents) {
          const key = `cloud:${a.key}`
          const had = next[key]
          const same = had && cloudAt.get(key) === a.at
          cloudAt.set(key, a.at)
          next[key] = {
            name: a.name,
            doing: a.doing ?? 'change',
            at: same ? had.at : now - Math.max(0, newest - a.at),
            scene: a.scene,
            place: a.place,
            project: workspace.currentId,
          }
        }
        agentCalls.value = next
        if (inBook.play) void useShiroStore().playFrom(inBook.play)
      },
    )

  watch(agentCalls, () => {
    tick.value = Date.now()
    arm()
  })
  let ticking: ReturnType<typeof setTimeout> | null = null
  function arm() {
    if (ticking) clearTimeout(ticking)
    ticking = setTimeout(() => {
      ticking = null
      tick.value = Date.now()
      if (working.value.length) arm()
    }, 5000)
  }
  /**
   * Finds what an agent's call names in the open book: a scene or note by id or title, a chapter
   * or part, or a Notebook page by id, name or alias. Null for anything else, and for a call made
   * while another book was open.
   */
  function placeIn(c: AgentCall): PlaceHere | null {
    const p = c.place
    if (!p || (c.project && c.project !== workspace.currentId)) return null
    if (p.kind === 'entry') {
      void workspace.worldVersion
      const w = workspace.world
      const e = w ? (w.get(p.ref) ?? w.find(p.ref.replace(/^\[\[|\]\]$/g, ''))) : undefined
      return e ? { kind: 'entry', id: e.id, ...(p.part ? { part: p.part } : {}) } : null
    }
    void workspace.version
    const v = workspace.vault
    if (!v) return null
    const part = p.part ? { part: p.part } : {}
    // A page of a chapter: the scene it starts at, counted as `read` counts a chapter's scenes.
    const chapter = (id: string): PlaceHere => {
      const node = p.from ? v.node(id) : null
      const scene = node ? docsIn(node)[p.from! - 1] : undefined
      return { kind: 'chapter', id, ...part, ...(scene ? { scene } : {}) }
    }
    const byId = v.node(p.ref)
    if (byId)
      return byId.kind === 'folder'
        ? byId.path.startsWith(`${v.manuscript.path}/`)
          ? chapter(byId.id)
          : null
        : { kind: 'scene', id: byId.id, ...part }
    const want = p.ref.toLowerCase()
    const doc = v.documents().find((n) => n.title.toLowerCase() === want)
    if (doc && p.kind === 'scene') return { kind: 'scene', id: doc.id, ...part }
    const folder = v
      .bookFolders()
      .find((f) =>
        [f.title, f.node.title].some(
          (x) => x.toLowerCase() === want || x.toLowerCase() === `chapter ${want}`,
        ),
      )
    if (folder) return chapter(folder.node.id)
    return doc ? { kind: 'scene', id: doc.id, ...part } : null
  }

  // Each agent's way through the book, newest last: where its calls went, as they came. Kept in
  // this window only, and forgotten with the book.
  const trails = shallowRef<Record<string, TrailStep[]>>({})
  watch(
    agentCalls,
    (calls) => {
      let next: Record<string, TrailStep[]> | null = null
      for (const c of Object.values(calls)) {
        const place = placeIn(c)
        if (!place) continue
        const list = (next ?? trails.value)[c.name] ?? []
        const last = list[list.length - 1]
        if (last && last.at >= c.at) continue
        const same =
          last &&
          last.place.kind === place.kind &&
          last.place.id === place.id &&
          last.doing === c.doing &&
          last.place.part === place.part
        const step = { place, doing: c.doing, at: c.at }
        next ??= { ...trails.value }
        next[c.name] = same ? [...list.slice(0, -1), step] : [...list, step].slice(-TRAIL)
      }
      if (next) trails.value = next
    },
    { deep: true },
  )
  watch(
    () => workspace.currentId,
    () => (trails.value = {}),
  )
  /** Where an agent has been lately, newest first, without where it is now. */
  function trailOf(name: string): TrailStep[] {
    const list = trails.value[name] ?? []
    return list.slice(0, -1).reverse()
  }

  /** Agents at work: calling now, or with a change in the history in the last minute. */
  const working = computed<AgentAtWork[]>(() => {
    const now = tick.value
    const out = new Map<string, AgentAtWork>()
    for (const e of entries.value) {
      const at = Date.parse(e.end)
      if (!(now - at < WORKING_MS)) continue
      const name = agentOf(e)
      if (!name) continue
      const w = out.get(name)
      if (w && w.at >= at) continue
      const alt = e.ops.find((o) => o.kind === 'alternative')
      const op = alt ?? e.ops[e.ops.length - 1]
      const scene = op && workspace.vault?.node(op.node)?.kind !== 'folder' ? op.node : null
      // Only its details (a synopsis, beats, a status): said so, not as writing in the scene.
      const details = !alt && !!scene && e.ops.every((o) => o.node !== scene || o.kind === 'meta')
      out.set(name, {
        key: name,
        name,
        doing: alt ? 'alternative' : 'change',
        scene,
        entry: null,
        place: scene ? { kind: 'scene', id: scene, ...(details ? { part: 'details' } : {}) } : null,
        at,
      })
    }
    for (const c of Object.values(agentCalls.value)) {
      if (!(now - c.at < WORKING_MS)) continue
      const w = out.get(c.name)
      if (w && w.at > c.at) continue
      const named = placeIn(c)
      // Shiro Cloud's scene is one the agent changed: an id, still in the book.
      const cloudScene =
        c.scene && workspace.vault?.node(c.scene)?.kind !== 'folder' ? c.scene : null
      const place: PlaceHere | null =
        named ?? (cloudScene ? { kind: 'scene', id: cloudScene } : (w?.place ?? null))
      out.set(c.name, {
        key: c.name,
        name: c.name,
        doing: c.doing,
        scene: place?.kind === 'scene' ? place.id : null,
        entry: place?.kind === 'entry' ? place.id : null,
        place,
        at: c.at,
      })
    }
    if (out.size) arm()
    return [...out.values()].sort((a, b) => b.at - a.at)
  })
  /** Outside agents at work on a Notebook page right now: their faces on its row. */
  const inEntry = (id: string) => working.value.filter((a) => a.entry === id)

  /** A detail of a scene an agent changed that the writer has not looked at yet. */
  const fieldNews = (scene: string | null | undefined, key: string): FieldNews | null =>
    of(scene)?.fields[key] ?? null

  /** What an agent (by name) or a co-author (by their name in the history) changed lately. */
  function changesBy(who: { agent: string } | { person: string }): ChangeRow[] {
    void tick.value
    return changesOf(
      others.value,
      who,
      new Date(Date.now() - CHANGES_FOR_MS).toISOString(),
      isField,
    ).slice(0, 12)
  }
  /** Takes back one collaborator's change, as History's Undo does. False when nothing came back. */
  async function undoChange(entry: string): Promise<boolean> {
    const v = workspace.vault
    if (!v) return false
    await saveEverything()
    const r = await undoHistory(v, entry, { world: workspace.world }).catch(() => null)
    workspace.touch()
    workspace.textChange++
    reload(true)
    return !!r?.entry
  }

  return {
    changesBy,
    undoChange,
    fieldName,
    detailWords,
    fieldNews,
    trailOf,
    inEntry,
    entryNews,
    entryOf,
    entryFieldNews,
    entryFieldName,
    markEntrySeen,
    markEntryFieldsSeen,
    news,
    of,
    markSeen,
    markFieldsSeen,
    markAllSeen,
    watching,
    ask,
    request,
    working,
    made,
    dismissMade,
  }
})
