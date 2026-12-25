<script setup lang="ts">
import {
  addRelation,
  changesByScene,
  familyTree,
  focusLayout,
  inverseOf,
  knowsLabel,
  layoutMap,
  linkTarget,
  lookups,
  pairKey,
  parsePosition,
  readMapState,
  relationChecks,
  relationGrid,
  relationMap,
  relationSuggestions,
  removeRelation,
  RELATION_LINES,
  saveMapState,
  scenePresence,
  sharedScenes,
  timeOf,
  type MapEdge,
  type Positions,
  type RelationLine,
  mainImage,
} from '@shiro/core'
import { useMediaQuery } from '@vueuse/core'
import { AlertTriangle, Plus, Search, SlidersHorizontal, X } from 'lucide-vue-next'
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { useMediaUrls } from '../../composables/useMediaUrl'
import { useWorld } from '../../composables/useWorld'
import { useStoryStore } from '../../stores/story'
import { useWorkspaceStore } from '../../stores/workspace'
import IconButton from '../base/IconButton.vue'
import MapFocusPanel, { type FocusRow } from './MapFocusPanel.vue'
import MapStart from './MapStart.vue'
import RelationCanvas, {
  type CanvasEdge,
  type CanvasHull,
  type CanvasNode,
  type CanvasSuggestion,
} from './RelationCanvas.vue'
import RelationForm, { type RelationDraft, type RelationSubmit } from './RelationForm.vue'
import RelationGrid from './RelationGrid.vue'
import RelationIdeas from './RelationIdeas.vue'
import StoryTimeStrip, { type TimeScene } from './StoryTimeStrip.vue'

// World, the relationship map (docs/world/relationship-map.md): Web, Focus, Family and Grid
// views of characters, groups and their relationships, always as of a scene of the book, with
// what Shiro notices from the text. Family is the tree of docs/analysis 17.3.
const { t } = useI18n()
const workspace = useWorkspaceStore()
const story = useStoryStore()
const router = useRouter()
const w = useWorld()

const W = 960
const H = 600
type View = 'web' | 'tree' | 'grid'
const view = ref<View>('web')

// ---------------------------------------------------------------- the book and story time

/** The open book as story data sees it: chapters, and each scene's fields and text. */
const book = computed(() => story.data?.books.find((b) => b.id === workspace.currentId) ?? null)
const scenes = computed(() => {
  void workspace.version
  return workspace.vault?.scenes().map((s) => ({ id: s.id, title: s.title })) ?? []
})
/** "14.2 The Storm" for a scene with chapters, else "4 The Storm". */
const sceneInfo = computed(() => {
  const chapters = book.value?.chapters ?? []
  const byScene = new Map(book.value?.scenes.map((s) => [s.id, s.chapter]) ?? [])
  const within = new Map<string, number>()
  return new Map(
    scenes.value.map((s, i) => {
      const ch = byScene.get(s.id) ?? null
      const c = ch ? chapters.findIndex((x) => x.id === ch) + 1 : 0
      const k = (within.get(ch ?? '') ?? 0) + 1
      within.set(ch ?? '', k)
      const title = s.title || t('write.untitled')
      return [
        s.id,
        {
          chapter: c || null,
          first: k === 1,
          /** Its place alone: "14.2", or "4". */
          n: c ? `${c}.${k}` : `${i + 1}`,
          label: c ? `${c}.${k} ${title}` : `${i + 1} ${title}`,
        },
      ]
    }),
  )
})
const labelOfScene = (id: string) => sceneInfo.value.get(id)?.label ?? ''

const reading = computed(() => (story.data ? lookups(story.data).order('reading') : null))
/** A position's rank in reading order; without story data, the scene's place in this book. */
function rankOf(p: string): number | null {
  const r = reading.value
  if (r) return r.rank(p)
  const i = scenes.value.findIndex((s) => s.id === p)
  return i < 0 ? (p.startsWith('book:') ? 0 : null) : i * 2 + 1
}

const follow = ref(true)
const at = ref<number | null>(null)
const atIndex = computed<number>({
  get() {
    const list = scenes.value
    const last = Math.max(0, list.length - 1)
    if (follow.value) {
      const i = list.findIndex((s) => s.id === workspace.lastScene)
      return i < 0 ? last : i
    }
    return Math.min(last, at.value ?? last)
  },
  set(v) {
    at.value = v
  },
})
watch(follow, (f) => {
  if (!f && at.value === null) at.value = atIndex.value
})
const nowScene = computed(() => scenes.value[atIndex.value]?.id ?? null)
const now = computed(() => (nowScene.value ? rankOf(nowScene.value) : null))

// ---------------------------------------------------------------- the map

const vocab = computed(() => story.relationVocab)
const map = computed(() => {
  void workspace.worldVersion
  const world = w.world.value
  if (!world) return null
  if (now.value !== null)
    return relationMap(world, { rank: rankOf, now: now.value, vocab: vocab.value })
  return relationMap(world, { vocab: vocab.value })
})
/** Every relation whatever the time: for changes, checks, and a layout that holds still. */
const always = computed(() => {
  void workspace.worldVersion
  const world = w.world.value
  return world ? relationMap(world, { vocab: vocab.value }) : null
})
const entryOf = (id: string) => w.world.value?.get(id)
const nameOf = (id: string) => entryOf(id)?.name ?? ''

/** Who is in each scene of this book: POV, cast, or named in the text. */
const presence = computed(() => {
  void workspace.worldVersion
  void workspace.textChange
  const world = w.world.value
  const d = story.data
  const resolve = (name: string) => {
    const n = linkTarget(name)
    if (!n) return null
    return (d ? lookups(d).byName(n)?.id : null) ?? world?.find(n)?.id ?? null
  }
  const list =
    book.value?.scenes.map((s) => ({ id: s.id, meta: s.meta, body: s.body })) ??
    workspace.vault?.scenes().map((n) => ({
      id: n.id,
      meta: {},
      body: workspace.vault!.bodyOf(n.id),
    })) ??
    []
  return scenePresence(list, workspace.matcher, resolve)
})
const scenesOf = (id: string) => presence.value.get(id)?.length ?? 0
const povs = computed(() => {
  const out = new Set<string>()
  const world = w.world.value
  for (const s of book.value?.scenes ?? []) {
    const n = linkTarget(s.meta.pov)
    const e = n && world?.find(n)
    if (e) out.add(e.id)
  }
  return out
})

// ---------------------------------------------------------------- filters

const hidden = ref(new Set<RelationLine>())
const hideMinor = ref(false)
const noticed = ref(true)
function toggleLine(l: RelationLine) {
  const next = new Set(hidden.value)
  if (next.has(l)) next.delete(l)
  else next.add(l)
  hidden.value = next
}
const lineCounts = computed(() => {
  const out = new Map<RelationLine, number>()
  for (const e of map.value?.edges ?? []) out.set(e.line, (out.get(e.line) ?? 0) + 1)
  return RELATION_LINES.filter((l) => out.has(l)).map((l) => ({ line: l, n: out.get(l)! }))
})
const hasMinor = computed(
  () => !!map.value?.nodes.some((n) => n.kind === 'character' && scenesOf(n.id) < 2),
)

// ---------------------------------------------------------------- focus

const trail = ref<string[]>([])
const focus = computed(() => trail.value[trail.value.length - 1] ?? null)
const depth = ref<'near' | 'far' | 'all'>('near')
function walk(id: string) {
  if (id === focus.value) return
  const i = trail.value.indexOf(id)
  trail.value = i >= 0 ? trail.value.slice(0, i + 1) : [...trail.value, id]
  view.value = 'web'
}
function leaveFocus() {
  trail.value = []
}
watch(
  () => w.world.value?.list().length,
  () => (trail.value = trail.value.filter((id) => entryOf(id))),
)

const neighbours = computed(() => {
  const f = focus.value
  const out = new Set<string>()
  if (!f) return out
  for (const e of map.value?.edges ?? []) {
    if (e.from === f) out.add(e.to)
    if (e.to === f) out.add(e.from)
  }
  return out
})
const visibleIds = computed(() => {
  const m = map.value
  if (!m) return new Set<string>()
  return new Set(
    m.nodes
      .filter(
        (n) =>
          !hideMinor.value ||
          n.kind !== 'character' ||
          scenesOf(n.id) >= 2 ||
          n.id === focus.value ||
          neighbours.value.has(n.id),
      )
      .map((n) => n.id),
  )
})
const visibleNodes = computed(
  () => map.value?.nodes.filter((n) => visibleIds.value.has(n.id)) ?? [],
)
const shownEdges = computed(() =>
  (map.value?.edges ?? []).filter(
    (e) => !hidden.value.has(e.line) && visibleIds.value.has(e.from) && visibleIds.value.has(e.to),
  ),
)
const busiest = (a: string, b: string) =>
  scenesOf(b) - scenesOf(a) || nameOf(a).localeCompare(nameOf(b))
const focusRings = computed(() => {
  const f = focus.value
  const m = map.value
  if (!f || !m || !visibleIds.value.has(f)) return null
  return focusLayout({ ...m, nodes: visibleNodes.value }, f, {
    depth: depth.value === 'near' ? 1 : depth.value === 'far' ? 2 : 'all',
    width: W,
    height: H,
    edges: shownEdges.value,
    order: busiest,
  })
})

// ---------------------------------------------------------------- positions

const saved = ref<Positions>({})
const dismissed = ref<string[]>([])
const live = ref<Positions>({})
onMounted(async () => {
  if (!w.world.value) return
  const s = await readMapState(w.world.value)
  saved.value = s.positions
  dismissed.value = s.dismissed
})
/** A group's members are drawn inside it, so the layout pulls them towards it. */
const laid = computed(() => {
  const m = always.value
  if (!m) return {}
  const pull: MapEdge[] = m.groups.flatMap((g) =>
    g.members.map((id) => ({
      from: id,
      to: g.id,
      kind: '',
      type: 'member' as const,
      line: 'groups' as const,
      mutual: false,
    })),
  )
  return layoutMap({ ...m, edges: [...m.edges, ...pull] }, saved.value, { width: W, height: H })
})
const positions = computed<Positions>(() =>
  focusRings.value ? focusRings.value.positions : { ...laid.value, ...live.value },
)
let saveTimer: ReturnType<typeof setTimeout> | undefined
function persist() {
  clearTimeout(saveTimer)
  saveTimer = setTimeout(() => {
    if (w.world.value)
      void saveMapState(w.world.value, { positions: saved.value, dismissed: dismissed.value })
  }, 400)
}
function move(id: string, p: { x: number; y: number }) {
  live.value = { ...live.value, [id]: { x: Math.round(p.x), y: Math.round(p.y) } }
}
function moved(id: string) {
  const p = live.value[id]
  if (!p) return
  saved.value = { ...saved.value, [id]: p }
  persist()
}
watch(saved, () => (live.value = {}))

// ---------------------------------------------------------------- what changes, notices, checks

const changes = computed(() => {
  const all = always.value
  if (!all) return new Map()
  return changesByScene(
    all.edges,
    scenes.value.map((s) => ({ id: s.id, rank: rankOf(s.id) })),
    rankOf,
  )
})
const here = computed(() => (nowScene.value ? changes.value.get(nowScene.value) : undefined))
const keyOf = (e: MapEdge) => `${e.from}|${e.to}|${e.kind}`
const began = computed(() => new Set((here.value?.began ?? []).map(keyOf)))

function bornOf(id: string): { scale: string; value: number } | null {
  const d = story.data
  const born = entryOf(id)?.data.born
  if (!d || typeof born !== 'string' || !born.trim()) return null
  const t0 = timeOf(d, born)
  if (t0) return { scale: `time:${t0.kind}`, value: t0.start }
  const p = parsePosition(born)
  const r = p ? reading.value?.rank(p) : null
  return r === null || r === undefined ? null : { scale: 'rank', value: r }
}
const checks = computed(() =>
  always.value ? relationChecks(always.value.edges, { born: bornOf, rank: rankOf }) : [],
)
const flagged = computed(() => new Set(checks.value.map((c) => keyOf(c.edge))))
const suggestions = computed(() => {
  const m = map.value
  if (!m || !noticed.value) return []
  return relationSuggestions({ ...m, nodes: visibleNodes.value }, presence.value, {
    dismissed: dismissed.value,
    related: always.value?.edges ?? m.edges,
  })
})
function dismiss(a: string, b: string) {
  dismissed.value = [...dismissed.value, pairKey(a, b)]
  persist()
}

// ---------------------------------------------------------------- what the canvas draws

const pictures = computed(() =>
  visibleNodes.value
    .map((n) => {
      const e = entryOf(n.id)
      return e && mainImage(e)
    })
    .filter((p): p is string => !!p),
)
const urls = useMediaUrls(() => workspace.world?.fs, pictures)
const faceOf = (id: string) => {
  const e = entryOf(id)
  const p = e && mainImage(e)
  return p ? urls.value[p] : undefined
}
const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter((p) => /^\p{L}/u.test(p))
    .slice(0, 2)
    .map((p) => p[0]!.toLocaleUpperCase())
    .join('')

const hulls = computed<CanvasHull[]>(() =>
  focus.value
    ? []
    : (map.value?.groups ?? [])
        .filter((g) => visibleIds.value.has(g.id))
        .map((g) => ({
          id: g.id,
          name: nameOf(g.id),
          members: g.members.filter((m) => visibleIds.value.has(m)),
        }))
        .filter((g) => g.members.length),
)
const inHull = computed(() => {
  const s = new Set<string>()
  for (const h of hulls.value) for (const m of h.members) s.add(pairKey(h.id, m))
  return s
})
const leaderOf = computed(() => {
  const out = new Map<string, string>()
  for (const g of map.value?.groups ?? [])
    for (const l of g.leaders) if (!out.has(l)) out.set(l, nameOf(g.id))
  return out
})

const maxScenes = computed(() => Math.max(1, ...visibleNodes.value.map((n) => scenesOf(n.id))))
const canvasNodes = computed<CanvasNode[]>(() => {
  const ring = focusRings.value
  const shown = ring ? new Set(Object.keys(ring.positions)) : null
  return visibleNodes.value
    .filter((n) => !shown || shown.has(n.id))
    .map((n) => {
      const lead = leaderOf.value.get(n.id)
      return {
        id: n.id,
        name: n.name,
        kind: n.kind,
        r:
          n.kind === 'group'
            ? 22
            : n.id === focus.value
              ? 34
              : Math.round(18 + 14 * Math.sqrt(scenesOf(n.id) / maxScenes.value)),
        initials: initials(n.name),
        face: faceOf(n.id),
        pov: povs.value.has(n.id),
        meta: lead
          ? t('world.map.leads', { group: lead })
          : povs.value.has(n.id)
            ? t('world.map.pov')
            : '',
        faded: !!ring && !!ring.rest.includes(n.id),
        centre: n.id === focus.value,
      }
    })
})

/** The label of a relation read from one side. */
function labelFrom(e: MapEdge, id: string) {
  if (e.from === id) return e.kind || t('world.map.noKind')
  if (e.back) return e.back
  if (e.mutual) return e.kind
  return inverseOf(vocab.value, e.kind) ?? `← ${e.kind}`
}
function spanOf(e: { since?: string; until?: string }) {
  const where = (p?: string) => (p ? labelOfScene(p) || (p.startsWith('book:') ? '' : p) : '')
  const f = where(e.since)
  const u = where(e.until)
  if (f && u) return t('world.map.between', { from: f, until: u })
  if (f) return t('world.map.since', { where: f })
  if (u) return t('world.map.until', { where: u })
  return ''
}
function cardOf(e: MapEdge) {
  const n = sharedScenes(presence.value, e.from, e.to).length
  const title = t('world.map.edge', { a: nameOf(e.from), kind: e.kind, b: nameOf(e.to) })
  const back = e.back
    ? t('world.map.edge', { a: nameOf(e.to), kind: e.back, b: nameOf(e.from) })
    : ''
  return {
    title,
    detail: [back, spanOf(e), t('world.map.together', { n }, n)].filter(Boolean).join(' · '),
  }
}
const canvasEdges = computed<CanvasEdge[]>(() => {
  const f = focus.value
  const ring = focusRings.value
  const onCanvas = ring ? new Set(Object.keys(ring.positions)) : visibleIds.value
  const ended = (here.value?.ended ?? []).filter(
    (e: MapEdge) => !hidden.value.has(e.line) && onCanvas.has(e.from) && onCanvas.has(e.to),
  )
  const list = [
    ...shownEdges.value
      .filter((e) => onCanvas.has(e.from) && onCanvas.has(e.to))
      .filter((e) => f || e.line !== 'groups' || !inHull.value.has(pairKey(e.from, e.to)))
      .map((e) => ({ e, ended: false })),
    ...ended.map((e: MapEdge) => ({ e, ended: true })),
  ]
  const perPair = new Map<string, number>()
  const count = new Map<string, number>()
  for (const { e } of list)
    count.set(pairKey(e.from, e.to), (count.get(pairKey(e.from, e.to)) ?? 0) + 1)
  return list.map(({ e, ended: gone }) => {
    const pk = pairKey(e.from, e.to)
    const k = perPair.get(pk) ?? 0
    perPair.set(pk, k + 1)
    const n = count.get(pk)!
    const touches = !!f && (e.from === f || e.to === f)
    const key = keyOf(e)
    return {
      key,
      from: e.from,
      to: e.to,
      line: e.line,
      label: touches ? labelFrom(e, f!) : e.back ? `${e.kind} / ${e.back}` : e.kind,
      labelled: touches,
      card: cardOf(e),
      state: gone
        ? 'ended'
        : flagged.value.has(key)
          ? 'flagged'
          : began.value.has(key)
            ? 'new'
            : f && !touches
              ? 'dim'
              : 'normal',
      bend: n > 1 ? (k - (n - 1) / 2) * 44 : 0,
    }
  })
})
const canvasSuggestions = computed<CanvasSuggestion[]>(() =>
  focus.value
    ? []
    : suggestions.value.map((s) => ({
        key: pairKey(s.a, s.b),
        a: s.a,
        b: s.b,
        label: t('world.map.suggest.label', { n: s.scenes.length }),
      })),
)
const fitKey = computed(
  () => `${view.value}|${focus.value ?? ''}|${depth.value}|${visibleNodes.value.length}`,
)

// ---------------------------------------------------------------- focus panel

const focusEntry = computed(() => (focus.value ? entryOf(focus.value) : undefined))
const focusMeta = computed(() => {
  const f = focus.value
  if (!f) return ''
  const n = scenesOf(f)
  return [povs.value.has(f) ? t('world.map.pov') : '', t('world.map.scenes', { n }, n)]
    .filter(Boolean)
    .join(' · ')
})
const focusRows = computed<FocusRow[]>(() => {
  const f = focus.value
  if (!f) return []
  return (map.value?.edges ?? [])
    .filter((e) => e.from === f || e.to === f)
    .map((e) => {
      const other = e.from === f ? e.to : e.from
      const label = labelFrom(e, f)
      return {
        key: keyOf(e),
        edge: e,
        label: label.charAt(0).toLocaleUpperCase() + label.slice(1),
        other,
        otherName: nameOf(other),
        line: e.line,
        span: spanOf(e),
        scenes: sharedScenes(presence.value, f, other).map((id) => ({
          id,
          title: labelOfScene(id),
        })),
      }
    })
    .sort((a, b) => RELATION_LINES.indexOf(a.line) - RELATION_LINES.indexOf(b.line))
})
const peopleForSentence = computed(
  () =>
    w.world.value
      ?.list()
      .filter((e) => e.kind === 'character' || e.kind === 'group')
      .map((e) => ({ id: e.id, name: e.name, aliases: e.aliases })) ?? [],
)

// ---------------------------------------------------------------- the family tree

/** Whether someone is born yet, as of story time: by story time, else by reading order. */
function bornRank(id: string): { rank: number; later: boolean } | null {
  const d = story.data
  const e = entryOf(id)
  const born = e?.data.born
  if (!d || typeof born !== 'string' || !born.trim()) return null
  const t0 = timeOf(d, born)
  if (t0) {
    const at = nowScene.value ? lookups(d).time(nowScene.value) : null
    return { rank: t0.start, later: !!at && at.kind === t0.kind && t0.start > at.start }
  }
  const p = parsePosition(born)
  const r = p && reading.value?.rank(p)
  if (r === null || r === undefined) return null
  return { rank: r, later: now.value !== null && r > now.value }
}
const folded = ref(new Set<string>())
const tree = computed(() => {
  const m = map.value
  if (!m || view.value !== 'tree') return null
  const hide = new Set(m.nodes.filter((n) => bornRank(n.id)?.later).map((n) => n.id))
  return familyTree(m, {
    hide,
    born: (id) => bornRank(id)?.rank ?? null,
    folded: folded.value,
  })
})
function toggleFold(id: string) {
  const next = new Set(folded.value)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  folded.value = next
}
const elbow = (l: { x1: number; y1: number; x2: number; y2: number }) => {
  const mid = (l.y1 + l.y2) / 2
  return `M ${l.x1} ${l.y1 + 22} V ${mid} H ${l.x2} V ${l.y2 - 22}`
}
const treePerson = (id: string) => tree.value?.people.find((p) => p.id === id)

// ---------------------------------------------------------------- the grid

const gridPeople = computed(() =>
  [...visibleNodes.value]
    .sort((a, b) => busiest(a.id, b.id))
    .map((n) => ({
      id: n.id,
      name: n.name,
      short: n.name.split(/\s+/)[0] ?? n.name,
      scenes: scenesOf(n.id),
    })),
)
const grid = computed(() =>
  relationGrid(
    shownEdges.value,
    gridPeople.value.map((p) => p.id),
    (kind) => inverseOf(vocab.value, kind),
  ),
)

// ---------------------------------------------------------------- adding and removing

const formOpen = ref(false)
const draft = ref<RelationDraft>({ from: '', to: '', kind: '' })
/** Where a new person dropped on empty canvas goes. */
let dropAt: { x: number; y: number } | null = null
function startAdd(d: Partial<RelationDraft> = {}) {
  draft.value = { from: d.from ?? focus.value ?? '', to: d.to ?? '', kind: d.kind ?? '', ...d }
  formOpen.value = true
}
function relate(from: string, to: string | null, p: { x: number; y: number }) {
  dropAt = to ? null : p
  startAdd(to ? { from, to } : { from, to: '', newName: '' })
}
const people = computed(() =>
  (map.value?.nodes ?? []).map((n) => ({
    id: n.id,
    name: n.name,
    entry: entryOf(n.id),
    face: faceOf(n.id),
  })),
)
async function write(a: RelationSubmit) {
  const world = w.world.value
  if (!world) return
  const from = world.get(a.from)
  if (!from) return
  let to = a.to ? world.get(a.to) : undefined
  if (!to && a.newName) {
    to = await world.create('character', a.newName)
    if (dropAt) {
      saved.value = {
        ...saved.value,
        [to.id]: { x: Math.round(dropAt.x), y: Math.round(dropAt.y) },
      }
      persist()
    }
  }
  dropAt = null
  if (!to || to.id === from.id) return
  if (a.newLabel)
    await story.saveLabel({
      label: a.kind,
      type: a.type,
      ...(a.inverse ? { inverse: a.inverse } : {}),
    })
  const scene = nowScene.value ?? undefined
  await addRelation(
    world,
    from,
    to,
    a.kind,
    a.fromNow ? scene : undefined,
    a.untilNow ? scene : undefined,
  )
  workspace.touchWorld()
}
async function quick(d: RelationDraft) {
  if (d.to && knowsLabel(vocab.value, d.kind))
    return write({
      ...d,
      type: 'other',
      inverse: '',
      newLabel: false,
      fromNow: false,
      untilNow: false,
    })
  startAdd(d)
}
async function remove(e: MapEdge) {
  const world = w.world.value
  if (!world) return
  for (const [a, b] of e.mutual
    ? [
        [e.from, e.to],
        [e.to, e.from],
      ]
    : [[e.from, e.to]]) {
    const from = world.get(a!)
    const to = world.get(b!)
    if (from && to) await removeRelation(world, from, to, e.kind)
  }
  workspace.touchWorld()
}

function openScene(id: string) {
  void router.push({
    name: 'lens',
    params: { projectId: workspace.currentId, lens: 'write' },
    query: { scene: id },
  })
}

// ---------------------------------------------------------------- toolbar

const find = ref('')
function onFind() {
  const q = find.value.trim().toLowerCase()
  if (!q) return
  const hit = visibleNodes.value.find((n) => n.name.toLowerCase() === q)
  if (hit) {
    walk(hit.id)
    find.value = ''
  }
}
// On a phone (picked 2026-12-01): the title goes up into the top bar, and the map's controls fold
// into one row (views, Find, Options, Add) so the map has the screen.
const phone = useMediaQuery('(max-width: 699px)')
const touch = useMediaQuery('(pointer: coarse)')
const findOpen = ref(false)
const optionsOpen = ref(false)
const findInput = ref<HTMLInputElement | null>(null)
function toggleFind() {
  findOpen.value = !findOpen.value
  if (findOpen.value) requestAnimationFrame(() => findInput.value?.focus())
}
/** Options that hide part of the map, so the Options button can say some are on. */
const narrowed = computed(() => hidden.value.size > 0 || hideMinor.value)
const summary = computed(() => {
  const nodes = view.value === 'web' && focusRings.value ? canvasNodes.value : visibleNodes.value
  const c = nodes.filter((n) => n.kind === 'character').length
  const g = nodes.filter((n) => n.kind === 'group').length
  const r = view.value === 'web' && focus.value ? focusRows.value.length : shownEdges.value.length
  return [
    t('world.map.people', { n: c }, c),
    g ? t('world.map.groups', { n: g }, g) : '',
    t('world.map.relationships', { n: r }, r),
    // Only the scene's place: its title is in the story strip, and beside a number it can read as
    // one more number ("as of 434 61").
    nowScene.value
      ? t('world.map.asOfScene', { n: sceneInfo.value.get(nowScene.value)?.n ?? '' })
      : '',
  ]
    .filter(Boolean)
    .join(' · ')
})
const timeScenes = computed<TimeScene[]>(() =>
  scenes.value.map((s) => {
    const info = sceneInfo.value.get(s.id)
    return {
      id: s.id,
      label: info?.label ?? s.title,
      chapter: info?.chapter ?? null,
      firstOfChapter: !!info?.first && info.chapter !== null,
      dot: changes.value.has(s.id),
    }
  }),
)
const chapterCount = computed(() => book.value?.chapters.length ?? 0)
const ready = computed(() => (map.value?.nodes.length ?? 0) >= 2)
const side = computed(
  () =>
    view.value === 'web' &&
    (!!focusEntry.value ||
      !!here.value?.began.length ||
      !!here.value?.ended.length ||
      (noticed.value && (suggestions.value.length > 0 || checks.value.length > 0))),
)
function onRootKey(e: KeyboardEvent) {
  if (e.key === 'Escape' && focus.value && !formOpen.value) leaveFocus()
}
</script>

<template>
  <section v-if="map" class="map" :aria-label="t('world.map.title')" @keydown="onRootKey">
    <header class="head">
      <div>
        <nav v-if="focus" class="trail" :aria-label="t('world.map.focus.trail')">
          <button type="button" class="crumb" @click="leaveFocus">
            {{ t('world.map.focus.whole') }}
          </button>
          <template v-for="(id, i) in trail" :key="id">
            <span aria-hidden="true">›</span>
            <button
              v-if="i < trail.length - 1"
              type="button"
              class="crumb"
              @click="trail = trail.slice(0, i + 1)"
            >
              {{ nameOf(id) }}
            </button>
            <span v-else class="here" aria-current="location">{{ nameOf(id) }}</span>
          </template>
          <span v-if="!touch" class="esc">{{ t('world.map.focus.esc') }}</span>
        </nav>
        <h1 :class="{ sr: phone }">{{ t('world.map.title') }}</h1>
        <Teleport v-if="phone" defer to="#phone-lead">
          <span class="bar-title" aria-hidden="true">{{ t('world.map.title') }}</span>
        </Teleport>
        <p class="summary">{{ ready ? summary : t('world.map.start.notYet') }}</p>
      </div>
      <div v-if="ready && !phone" class="head-tools">
        <label class="find">
          <span class="sr">{{ t('world.map.find') }}</span>
          <input
            v-model="find"
            class="shiro-input"
            type="search"
            list="world-map-names"
            :placeholder="t('world.map.find')"
            @change="onFind"
            @keydown.enter.prevent="onFind"
          />
          <datalist id="world-map-names">
            <option v-for="n in visibleNodes" :key="n.id" :value="n.name" />
          </datalist>
        </label>
        <RelationIdeas />
        <button type="button" class="shiro-button primary" @click="startAdd()">
          {{ t('world.map.add') }}
        </button>
      </div>
    </header>
    <!-- A phone's one row: the views, then Find, Options and Add as icons. -->
    <div v-if="ready && phone" class="phone-bar" data-testid="map-phone-bar">
      <div class="shiro-segmented" role="radiogroup" :aria-label="t('world.map.view')">
        <button
          v-for="v in ['web', 'tree', 'grid'] as const"
          :key="v"
          type="button"
          role="radio"
          :aria-checked="view === v"
          :class="{ on: view === v }"
          :data-testid="`map-layout-${v}`"
          @click="view = v"
        >
          {{ t(`world.map.views.${v}`) }}
        </button>
      </div>
      <span class="grow" />
      <IconButton
        :label="t('world.map.find')"
        :pressed="findOpen"
        :size="40"
        data-testid="map-find-toggle"
        @click="toggleFind"
      >
        <Search :size="18" :stroke-width="1.8" aria-hidden="true" />
      </IconButton>
      <IconButton
        :label="t('world.map.options')"
        :pressed="optionsOpen"
        :size="40"
        class="opts"
        :class="{ dot: narrowed }"
        data-testid="map-options"
        @click="optionsOpen = !optionsOpen"
      >
        <SlidersHorizontal :size="18" :stroke-width="1.8" aria-hidden="true" />
      </IconButton>
      <button
        type="button"
        class="add-round"
        :aria-label="t('world.map.add')"
        data-testid="map-add"
        @click="startAdd()"
      >
        <Plus :size="20" :stroke-width="2" aria-hidden="true" />
      </button>
    </div>
    <label v-if="ready && phone && findOpen" class="find phone-find">
      <span class="sr">{{ t('world.map.find') }}</span>
      <input
        ref="findInput"
        v-model="find"
        class="shiro-input"
        type="search"
        list="world-map-names"
        enterkeyhint="search"
        :placeholder="t('world.map.find')"
        @change="onFind"
        @keydown.enter.prevent="onFind"
        @keydown.escape="findOpen = false"
      />
      <datalist id="world-map-names">
        <option v-for="n in visibleNodes" :key="n.id" :value="n.name" />
      </datalist>
    </label>
    <div id="relation-ideas" class="relation-ideas" />

    <MapStart v-if="!ready" />
    <template v-else>
      <div v-show="!phone || optionsOpen" class="tools" :class="{ sheet: phone }">
        <div
          v-if="!phone"
          class="shiro-segmented"
          role="radiogroup"
          :aria-label="t('world.map.view')"
        >
          <button
            v-for="v in ['web', 'tree', 'grid'] as const"
            :key="v"
            type="button"
            role="radio"
            :aria-checked="view === v"
            :class="{ on: view === v }"
            :data-testid="`map-layout-${v}`"
            @click="view = v"
          >
            {{ t(`world.map.views.${v}`) }}
          </button>
        </div>
        <div
          v-if="view !== 'tree'"
          class="chips"
          role="group"
          :aria-label="t('world.map.linesLabel')"
        >
          <button
            v-for="c in lineCounts"
            :key="c.line"
            type="button"
            class="chip"
            :class="[`l-${c.line}`, { off: hidden.has(c.line) }]"
            :aria-pressed="!hidden.has(c.line)"
            :data-testid="`line-${c.line}`"
            @click="toggleLine(c.line)"
          >
            <svg width="20" height="6" aria-hidden="true">
              <line x1="1" y1="3" x2="19" y2="3" />
            </svg>
            {{ t(`world.map.lines.${c.line}`) }}
            <span class="n">{{ c.n }}</span>
          </button>
          <button
            v-if="hasMinor"
            type="button"
            class="chip"
            :aria-pressed="hideMinor"
            :class="{ on: hideMinor }"
            @click="hideMinor = !hideMinor"
          >
            {{ t('world.map.minor') }}
          </button>
        </div>
        <label v-if="view === 'web' && !focus" class="noticed">
          <input v-model="noticed" type="checkbox" class="switch" role="switch" />
          {{ t('world.map.noticed') }}
        </label>
        <div
          v-if="view === 'web' && focus"
          class="shiro-segmented"
          role="radiogroup"
          :aria-label="t('world.map.focus.show')"
        >
          <button
            v-for="d in ['near', 'far', 'all'] as const"
            :key="d"
            type="button"
            role="radio"
            :aria-checked="depth === d"
            :class="{ on: depth === d }"
            @click="depth = d"
          >
            {{ t(`world.map.focus.depth.${d}`) }}
          </button>
        </div>
        <RelationIdeas v-if="phone" />
      </div>

      <div v-if="view === 'web'" class="stage" :class="{ 'with-side': side }">
        <RelationCanvas
          :nodes="canvasNodes"
          :edges="canvasEdges"
          :hulls="hulls"
          :suggestions="canvasSuggestions"
          :positions="positions"
          :editable="!focus"
          :fit-key="fitKey"
          :label="t('world.map.web')"
          @move="move"
          @moved="moved"
          @select="walk"
          @open="w.openEntry($event)"
          @relate="relate"
          @escape="leaveFocus"
        >
          <p v-if="!phone" class="canvas-hint">
            {{ t(touch ? 'world.map.canvasHintTouch' : 'world.map.canvasHint') }}
          </p>
        </RelationCanvas>
        <!-- A phone: under the map, where it covers no one. -->
        <p v-if="phone" class="phone-hint">
          {{ t(touch ? 'world.map.canvasHintTouch' : 'world.map.canvasHint') }}
        </p>
        <div v-if="side" class="side">
          <MapFocusPanel
            v-if="focusEntry"
            :entry="focusEntry"
            :face="faceOf(focusEntry.id)"
            :meta="focusMeta"
            :rows="focusRows"
            :people="peopleForSentence"
            :vocab="vocab"
            @walk="walk"
            @open="w.openEntry($event)"
            @remove="remove"
            @open-scene="openScene"
            @quick="quick"
          />
          <section
            v-if="here && (here.began.length || here.ended.length)"
            class="card changes"
            data-testid="map-changes"
          >
            <p class="over">{{ t('world.map.changed.title') }}</p>
            <h2 class="t-section-title">{{ nowScene ? labelOfScene(nowScene) : '' }}</h2>
            <ul>
              <li v-for="e in here.began" :key="`b${keyOf(e)}`" :class="`l-${e.line}`">
                {{
                  t('world.map.changed.began', { a: nameOf(e.from), kind: e.kind, b: nameOf(e.to) })
                }}
              </li>
              <li v-for="e in here.ended" :key="`e${keyOf(e)}`" class="gone">
                {{
                  t('world.map.changed.ended', { a: nameOf(e.from), kind: e.kind, b: nameOf(e.to) })
                }}
              </li>
            </ul>
            <button v-if="nowScene" type="button" class="link" @click="openScene(nowScene)">
              {{ t('world.map.changed.open') }}
            </button>
          </section>
          <section
            v-if="!focus && noticed && (suggestions.length || checks.length)"
            class="noticed-list"
            :aria-label="t('world.map.noticedTitle')"
            data-testid="map-noticed"
          >
            <h2 class="t-section-title">{{ t('world.map.noticedTitle') }}</h2>
            <article v-for="s in suggestions" :key="pairKey(s.a, s.b)" class="card ai">
              <p>
                {{
                  t('world.map.suggest.text', {
                    a: nameOf(s.a),
                    b: nameOf(s.b),
                    n: s.scenes.length,
                  })
                }}
              </p>
              <div class="row">
                <button
                  type="button"
                  class="shiro-button ai-fill"
                  @click="startAdd({ from: s.a, to: s.b })"
                >
                  {{ t('world.map.suggest.add') }}
                </button>
                <button type="button" class="shiro-button quiet" @click="dismiss(s.a, s.b)">
                  {{ t('world.map.suggest.dismiss') }}
                </button>
              </div>
            </article>
            <article v-for="c in checks" :key="`${c.kind}${keyOf(c.edge)}`" class="card check">
              <p class="over warn">
                <AlertTriangle :size="14" aria-hidden="true" />
                {{ t('world.map.check.label') }}
              </p>
              <p>
                {{
                  c.kind === 'born'
                    ? t('world.map.check.born', {
                        parent: nameOf(c.parent!),
                        child: nameOf(c.child!),
                        kind: c.edge.type === 'parent' ? c.edge.kind : (c.edge.back ?? c.edge.kind),
                      })
                    : t('world.map.check.span', {
                        a: nameOf(c.from),
                        b: nameOf(c.to),
                        kind: c.edge.kind,
                      })
                }}
              </p>
              <div class="row">
                <button
                  v-for="id in [c.from, c.to]"
                  :key="id"
                  type="button"
                  class="shiro-button"
                  @click="w.openEntry(id)"
                >
                  {{ t('world.map.check.open', { name: nameOf(id) }) }}
                </button>
              </div>
            </article>
          </section>
        </div>
      </div>

      <template v-else-if="view === 'tree'">
        <p v-if="!tree?.people.length" class="none">{{ t('world.map.noFamily') }}</p>
        <div v-else class="tree-scroll">
          <svg
            class="tree"
            :width="tree.width"
            :height="tree.height"
            :viewBox="`0 0 ${tree.width} ${tree.height}`"
            role="group"
            :aria-label="t('world.map.tree')"
            data-testid="family-tree"
          >
            <g class="tree-lines" aria-hidden="true">
              <line
                v-for="c in tree.couples"
                :key="`${c.a}${c.b}`"
                :x1="treePerson(c.a)!.x"
                :y1="treePerson(c.a)!.y"
                :x2="treePerson(c.b)!.x"
                :y2="treePerson(c.b)!.y"
                class="couple"
                :class="{ partner: c.type === 'partner' }"
              />
              <line
                v-for="sl in tree.slots"
                :key="`l${sl.id}`"
                :x1="treePerson(sl.beside)!.x"
                :y1="sl.y"
                :x2="sl.x"
                :y2="sl.y"
                class="unknown"
              />
              <path v-for="l in tree.links" :key="`${l.to}${l.x1}`" :d="elbow(l)" class="link" />
            </g>
            <g
              v-for="sl in tree.slots"
              :key="sl.id"
              class="slot"
              :transform="`translate(${sl.x} ${sl.y})`"
              role="img"
              :aria-label="t('world.map.unknownParent')"
              data-testid="tree-slot"
            >
              <circle r="15" />
              <text dy="5">?</text>
            </g>
            <g
              v-for="p in tree.people"
              :key="p.id"
              class="person"
              :class="{ pov: povs.has(p.id) }"
              role="button"
              tabindex="0"
              :aria-label="t('world.map.person', { name: p.name, n: p.generation + 1 })"
              :transform="`translate(${p.x} ${p.y})`"
              :data-person="p.name"
              data-testid="tree-person"
              @click="w.openEntry(p.id)"
              @keydown.enter="w.openEntry(p.id)"
            >
              <circle r="22" />
              <text class="ini" dy="6">{{ initials(p.name) }}</text>
              <text class="name" dy="40">{{ p.name }}</text>
            </g>
          </svg>
        </div>
        <ul class="folds" :aria-label="t('world.map.branches')">
          <li v-for="p in tree?.people.filter((x) => x.parent || x.folded) ?? []" :key="p.id">
            <button
              type="button"
              class="shiro-button small"
              :aria-expanded="!p.folded"
              :data-testid="`fold-${p.name}`"
              @click="toggleFold(p.id)"
            >
              {{
                p.folded
                  ? t('world.map.unfold', { name: p.name })
                  : t('world.map.fold', { name: p.name })
              }}
            </button>
          </li>
        </ul>
      </template>

      <RelationGrid
        v-else
        :people="gridPeople"
        :grid="grid"
        @add="(a, b) => startAdd({ from: a, to: b })"
        @select="walk"
      />

      <StoryTimeStrip
        v-if="scenes.length"
        v-model="atIndex"
        v-model:follow="follow"
        :scenes="timeScenes"
        :chapters="chapterCount"
      />

      <section v-if="shownEdges.length && view === 'web'" class="list">
        <h2 class="t-section-title">{{ t('world.map.list') }} · {{ shownEdges.length }}</h2>
        <ul>
          <li v-for="e in shownEdges" :key="keyOf(e)" :class="`l-${e.line}`">
            <svg width="20" height="6" aria-hidden="true">
              <line x1="1" y1="3" x2="19" y2="3" />
            </svg>
            <span class="what">{{
              e.back
                ? t('world.map.inverseOf', {
                    a: nameOf(e.from),
                    b: nameOf(e.to),
                    kind: e.kind,
                    back: e.back,
                  })
                : t(e.mutual ? 'world.map.mutual' : 'world.map.oneWay', {
                    a: nameOf(e.from),
                    b: nameOf(e.to),
                    kind: e.kind || t('world.map.noKind'),
                  })
            }}</span>
            <span v-if="spanOf(e)" class="span">{{ spanOf(e) }}</span>
            <button
              type="button"
              class="icon"
              :aria-label="t('world.map.remove', { a: nameOf(e.from), b: nameOf(e.to) })"
              @click="remove(e)"
            >
              <X :size="14" aria-hidden="true" />
            </button>
          </li>
        </ul>
      </section>
    </template>

    <RelationForm
      v-model:open="formOpen"
      :draft="draft"
      :people="people"
      :vocab="vocab"
      :scene="nowScene"
      :scene-label="nowScene ? labelOfScene(nowScene) : ''"
      @submit="write"
    />
  </section>
</template>

<style scoped>
.map {
  container-type: inline-size;
  width: 100%;
  max-width: 1320px;
  display: flex;
  flex-direction: column;
  gap: 16px;
}
@media (max-width: 699px) {
  .map {
    gap: 12px;
  }
  .head {
    gap: 8px;
  }
}
.relation-ideas:empty {
  display: none;
}
.relation-ideas {
  max-width: 720px;
}
.head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 16px;
}
h1 {
  margin: 0;
  font: var(--type-display);
  color: var(--ink);
}
.summary {
  margin: 4px 0 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.trail {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin-bottom: 4px;
  font: var(--type-ui-body);
  color: var(--ink-faint);
}
.crumb {
  border: 0;
  padding: 2px 0;
  background: none;
  font: inherit;
  color: var(--ink-muted);
  text-decoration: underline;
  text-underline-offset: 3px;
  cursor: pointer;
}
.trail .here {
  color: var(--ink);
}
.esc {
  margin-left: 6px;
  font: var(--type-ui-meta);
}
.head-tools {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
}
.find input {
  width: 190px;
}
.sr {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
}
.tools {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px 14px;
}
/* A phone: the title is in the top bar, the controls are one row, the options fold under it. */
.bar-title {
  min-width: 0;
  margin-right: 12px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font: var(--type-ui-body-strong);
  color: var(--ink);
}
.phone-bar {
  display: flex;
  align-items: center;
  gap: 2px;
  min-width: 0;
}
.phone-bar .grow {
  flex: 1;
}
.phone-bar .shiro-segmented {
  flex: none;
}
.opts {
  position: relative;
}
.opts.dot::after {
  content: '';
  position: absolute;
  top: 8px;
  right: 8px;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--ai);
}
.add-round {
  flex: none;
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  margin-left: 4px;
  border: 0;
  border-radius: 50%;
  background: var(--ink);
  color: var(--sheet);
}
.add-round:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
}
.phone-find input {
  width: 100%;
}
.tools.sheet {
  flex-direction: column;
  align-items: stretch;
  gap: 12px;
  padding: 14px;
  border-radius: var(--radius-card);
  background: var(--panel);
}
.tools.sheet > .shiro-segmented {
  align-self: flex-start;
}
.chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.chip {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  height: 32px;
  padding: 0 12px;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-pill);
  background: var(--sheet);
  font: var(--type-ui-body);
  color: var(--ink);
  cursor: pointer;
}
.chip .n {
  color: var(--ink-faint);
}
.chip.off {
  border-color: transparent;
  background: var(--sheet-sunken);
  color: var(--ink-faint);
}
.chip.off svg {
  opacity: 0.4;
}
.chip.on {
  border-color: var(--ink);
}
.chip:focus-visible,
.crumb:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
}
.chip svg line,
.list svg line {
  stroke: var(--c);
  stroke-width: var(--w);
  stroke-dasharray: var(--dash);
  stroke-linecap: round;
}
.l-kin {
  --c: var(--ink);
  --w: 3;
  --dash: none;
}
.l-love {
  --c: var(--label-plum);
  --w: 2;
  --dash: none;
}
.l-allies {
  --c: var(--label-moss);
  --w: 2;
  --dash: 6 3;
}
.l-enemies {
  --c: var(--label-vermilion);
  --w: 2;
  --dash: 4 3;
}
.l-groups {
  --c: var(--label-slate);
  --w: 2;
  --dash: 1 4;
}
.l-other {
  --c: var(--ink-faint);
  --w: 1.5;
  --dash: none;
}
.noticed {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 36px;
  font: var(--type-ui-body);
  color: var(--ai);
  cursor: pointer;
}
.switch {
  appearance: none;
  position: relative;
  flex: none;
  width: 34px;
  height: 20px;
  margin: 0;
  border-radius: var(--radius-pill);
  background: var(--line-control);
  cursor: pointer;
}
.switch::after {
  content: '';
  position: absolute;
  top: 3px;
  left: 3px;
  width: 14px;
  height: 14px;
  border-radius: 50%;
  background: var(--sheet);
  transition: transform 0.15s;
}
.switch:checked {
  background: var(--ai);
}
.switch:checked::after {
  transform: translateX(14px);
}
.switch:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
}
.stage {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 16px;
  align-items: start;
}
.stage.with-side {
  grid-template-columns: minmax(0, 1fr) minmax(280px, 340px);
}
@container (max-width: 900px) {
  .stage.with-side {
    grid-template-columns: minmax(0, 1fr);
  }
}
.canvas-hint {
  position: absolute;
  left: 14px;
  bottom: 10px;
  margin: 0 60px 0 0;
  font: var(--type-ui-meta);
  color: var(--ink-faint);
  pointer-events: none;
}
.phone-hint {
  margin: -8px 0 0;
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
.side {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
}
.card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 14px 16px;
  border-radius: var(--radius-card);
  background: var(--panel);
  font: var(--type-ui-body);
  color: var(--ink);
}
.card p {
  margin: 0;
}
.card ul {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.changes li {
  padding-left: 10px;
  box-shadow: inset 3px 0 0 var(--c, var(--ink));
}
.changes li.gone {
  color: var(--ink-muted);
  box-shadow: inset 3px 0 0 var(--line-strong);
}
.over {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font: var(--type-overline);
  color: var(--ink-muted);
}
.over.warn {
  color: var(--warning);
}
.noticed-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.card.ai {
  background: var(--ai-soft);
}
.card.check {
  background: var(--sheet);
  box-shadow: inset 0 0 0 1.5px var(--warning);
}
.row {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.ai-fill {
  background: var(--ai);
  border-color: var(--ai);
  color: var(--on-ai);
}
.quiet {
  border-color: transparent;
  background: transparent;
}
.link {
  align-self: flex-start;
  border: 0;
  padding: 0;
  background: none;
  font: var(--type-ui-meta);
  color: var(--ai);
  text-decoration: underline;
  cursor: pointer;
}
.tree-scroll {
  overflow-x: auto;
  display: flex;
  justify-content: center;
  padding: 16px;
  border-radius: var(--radius-lg);
  background: var(--sheet);
  box-shadow: inset 0 0 0 1px var(--line);
}
.tree {
  flex: none;
}
.tree-lines .link {
  fill: none;
  stroke: var(--ink);
  stroke-width: 1.5;
}
.tree-lines .couple {
  stroke: var(--label-plum);
  stroke-width: 2.5;
}
.tree-lines .couple.partner {
  stroke-dasharray: 6 4;
}
.tree-lines .unknown {
  stroke: var(--line-control);
  stroke-dasharray: 3 4;
}
.slot circle {
  fill: var(--sheet);
  stroke: var(--line-control);
  stroke-dasharray: 3 3;
}
.slot text {
  font: 14px var(--font-sans);
  fill: var(--ink-muted);
  text-anchor: middle;
}
.person {
  cursor: pointer;
  outline: none;
}
.person circle {
  fill: var(--sheet-sunken);
  stroke: var(--line-strong);
  stroke-width: 1.5;
}
.person.pov circle {
  stroke: var(--ink);
  stroke-width: 2.5;
}
.person:hover circle {
  stroke: var(--ai);
}
.person:focus-visible circle {
  stroke: var(--focus);
  stroke-width: 3;
}
.person .ini {
  font: 500 16px var(--font-serif);
  fill: var(--ink);
  text-anchor: middle;
}
.person .name {
  font: 500 12px var(--font-sans);
  fill: var(--ink);
  text-anchor: middle;
  paint-order: stroke;
  stroke: var(--sheet);
  stroke-width: 4px;
}
.folds {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  list-style: none;
  margin: 0;
  padding: 0;
}
.list ul {
  list-style: none;
  margin: 0;
  padding: 0;
}
.list li {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 6px 0;
  font: var(--type-ui-body);
  color: var(--ink);
  border-bottom: 1px solid var(--line);
}
.list .what {
  flex: 1;
}
.list .span {
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
.icon {
  display: inline-flex;
  padding: 4px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink-muted);
}
.icon:hover {
  background: var(--hover);
}
.none {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
</style>
