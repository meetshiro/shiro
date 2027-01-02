<script setup lang="ts">
import { useBesideAllowed } from '../../composables/phoneNav'
import AiMark from '../base/AiMark.vue'
import {
  factsOf,
  factText,
  findMentions,
  isPageKind,
  orderOf,
  parsePosition,
  resolveCriticMarkup,
  sceneInfo,
  type Entry,
  type Fact,
} from '@shiro/core'
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Columns2,
  FileText,
  History,
  Link2,
  ListChecks,
  Lock,
  LockOpen,
  MessageSquare,
  Star,
  X,
} from 'lucide-vue-next'
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuRoot,
  DropdownMenuTrigger,
} from 'reka-ui'
import { computed, nextTick, ref, useTemplateRef, type Component } from 'vue'
import { useI18n } from 'vue-i18n'
import { useLinks } from '../../composables/useLinks'
import { useAppearances, useWorld } from '../../composables/useWorld'
import { useBookmarksStore } from '../../stores/bookmarks'
import { useCommentsStore } from '../../stores/comments'
import { useShiroStore } from '../../stores/shiro'
import { useStoryStore } from '../../stores/story'
import { useUiStore, type EntryTab } from '../../stores/ui'
import { useWorkspaceStore } from '../../stores/workspace'
import { useWorldScanStore } from '../../stores/worldScan'
import IconButton from '../base/IconButton.vue'
import LinkedFrom from '../base/LinkedFrom.vue'
import CommentsView from '../shell/CommentsView.vue'
import ProposalCard from './ProposalCard.vue'
import { pageRect } from '../../uiZoom'

// The panel of a World or Research entry, in the same drawer as Write's and built as the scene's
// (docs/world/README.md): the entry's own actions in the header (bookmark, pin beside Write, lock),
// then where it is in the story, one bar a chapter, then its parts, each a row that says what it
// holds and opens as a page of its own, with a back arrow and a switcher. The entry's fields stay
// on the page; the panel is about the entry in the book.
const props = defineProps<{ entry: Entry }>()
const emit = defineEmits<{ open: [scene: string]; close: [] }>()
const { t, te, n } = useI18n()
const ui = useUiStore()
const w = useWorld()
const links = useLinks()
const workspace = useWorkspaceStore()
const scan = useWorldScanStore()
const comments = useCommentsStore()
const story = useStoryStore()
const shiro = useShiroStore()
const bookmarks = useBookmarksStore()
const { appearanceOf } = useAppearances()

/** Sources, claims and pages are text: they have no story strip and no changes. */
const plain = computed(
  () =>
    props.entry.kind === 'source' || props.entry.kind === 'claim' || isPageKind(props.entry.kind),
)
const people = computed(() => props.entry.kind === 'character')
const isPlace = computed(() => props.entry.kind === 'place')

// ---------------------------------------------------------------- the header's actions

const starred = computed(() => bookmarks.has({ kind: 'entry', id: props.entry.id }))
const locked = computed(() => props.entry.data.locked === true)
const said = ref('')
/** No pane beside the text on a phone. */
const paneOk = useBesideAllowed()
function pinInWrite() {
  if (!workspace.currentId) return
  ui.pin(workspace.currentId, { kind: 'entry', id: props.entry.id })
  said.value = t('beside.pinned', { title: props.entry.name })
}
function toggleLock() {
  void w.update(props.entry.id, { locked: locked.value ? undefined : true })
}

// ---------------------------------------------------------------- the scenes and the strip

/** Whether a name in a scene's front matter is this entry, by its name or an alias. */
const isThis = (name: string | null) => !!name && workspace.world?.find(name)?.id === props.entry.id

/** Every scene of this book in reading order: whether it names the entry, and whether it is told
 *  through the entry's eyes (a character) or set there (a place). */
const book = computed(() => {
  void workspace.version
  void workspace.textChange
  void workspace.worldVersion
  const v = workspace.vault
  if (!v) return []
  const named = new Set(appearanceOf(props.entry.id).inThisBook)
  return v.scenes().map((node) => {
    const info = sceneInfo(node)
    const parent = v.parentOf(node.id)
    const inChapter = parent && parent.id !== v.manuscript.id
    return {
      id: node.id,
      title: node.title || t('write.untitled'),
      chapter: inChapter ? parent.id : node.id,
      chapterTitle: inChapter ? parent.title || t('write.untitled') : '',
      named: named.has(node.id),
      strong: people.value ? isThis(info.pov) : isPlace.value ? isThis(info.location) : false,
    }
  })
})

/** The book a chapter at a time (a scene outside any chapter is its own), one tick a scene in
 *  it: empty, named, or strong. */
const chapters = computed(() => {
  const out: {
    id: string
    title: string
    named: number
    strong: number
    ticks: { id: string; named: boolean; strong: boolean }[]
  }[] = []
  for (const s of book.value) {
    let c = out[out.length - 1]
    if (!c || c.id !== s.chapter) {
      c = { id: s.chapter, title: s.chapterTitle || s.title, named: 0, strong: 0, ticks: [] }
      out.push(c)
    }
    if (s.named) c.named++
    if (s.strong) c.strong++
    c.ticks.push({ id: s.id, named: s.named, strong: s.strong })
  }
  return out
})
const strongCount = computed(() => book.value.filter((s) => s.strong).length)
const stripLine = computed(() => {
  const total = chapters.value.length
  const lit = chapters.value.filter((c) => c.named || c.strong).length
  const first = t('world.panel.strip.chapters', { n: n(lit), total: n(total) }, total)
  const k = strongCount.value
  if (!k) return first
  const second = people.value
    ? t('world.panel.strip.pov', { n: n(k) }, k)
    : t('world.panel.strip.setHere', { n: n(k) }, k)
  return `${first} ${second}`
})
function barLabel(c: (typeof chapters.value)[number]) {
  const what = c.strong
    ? people.value
      ? t('world.panel.strip.pov', { n: n(c.strong) }, c.strong)
      : t('world.panel.strip.setHere', { n: n(c.strong) }, c.strong)
    : c.named
      ? t('world.panel.strip.named', { n: n(c.named) }, c.named)
      : t('world.panel.strip.absent')
  return `${c.title}: ${what}`
}

// The curve (3.1): how much of each chapter names the entry, a soft hill over the book, a dot
// under the chapters told through its eyes or set there. No line under it: pointing at a
// chapter shows its scenes and the sentence that names the entry, a click opens the first.
const CURVE_W = 300
const CURVE_BASE = 32
const CURVE_TOP = 3
const curve = computed(() => {
  const all = chapters.value
  const count = all.length
  if (!count) return { line: '', area: '' }
  const step = CURVE_W / count
  const y = (c: (typeof all)[number]) =>
    CURVE_BASE - ((c.named + c.strong) / Math.max(1, c.ticks.length)) * (CURVE_BASE - CURVE_TOP)
  const pts: [number, number][] = [
    [0, CURVE_BASE],
    ...all.map((c, i): [number, number] => [i * step + step / 2, y(c)]),
    [CURVE_W, CURVE_BASE],
  ]
  // Catmull-Rom as cubic Béziers, held between the top and the baseline.
  const clamp = (v: number) => Math.min(CURVE_BASE, Math.max(CURVE_TOP, v))
  const f = (v: number) => v.toFixed(1)
  let d = `M0,${CURVE_BASE}`
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i]!
    const p1 = pts[i]!
    const p2 = pts[i + 1]!
    const p3 = pts[i + 2] ?? p2
    const c1x = p1[0] + (p2[0] - p0[0]) / 6
    const c1y = clamp(p1[1] + (p2[1] - p0[1]) / 6)
    const c2x = p2[0] - (p3[0] - p1[0]) / 6
    const c2y = clamp(p2[1] - (p3[1] - p1[1]) / 6)
    d += ` C${f(c1x)},${f(c1y)} ${f(c2x)},${f(c2y)} ${f(p2[0])},${f(p2[1])}`
  }
  return { line: d, area: `${d} L0,${CURVE_BASE} Z` }
})

/** The chapter pointed at, its card open under the curve. */
const pointed = ref<string | null>(null)
const pointedAt = ref(0)
let leaving: ReturnType<typeof setTimeout> | undefined
let touch = false
/** Whether the last press was a finger: no hover, so a first tap shows the card. */
const pressed = (e: PointerEvent) => (touch = e.pointerType === 'touch')
const card = computed(() => {
  const i = chapters.value.findIndex((c) => c.id === pointed.value)
  if (i < 0) return null
  const c = chapters.value[i]!
  const hits = scenes.value.find((x) => x.id === c.id)?.items ?? []
  return { index: i, chapter: c, hits }
})
function point(id: string, e: Event) {
  clearTimeout(leaving)
  const el = e.currentTarget as HTMLElement
  const strip = el.closest('.strip') as HTMLElement | null
  if (strip) {
    const a = pageRect(el)
    const b = pageRect(strip)
    pointedAt.value = a.left - b.left + a.width / 2
  }
  pointed.value = id
}
function unpoint() {
  clearTimeout(leaving)
  leaving = setTimeout(() => (pointed.value = null), 120)
}
function holdCard() {
  clearTimeout(leaving)
}
/** The card's count, after the chapter's number unless its title already says it. */
const cardKicker = computed(() => {
  const c = card.value
  if (!c) return ''
  const total = c.chapter.ticks.length
  const count = t(
    'world.panel.strip.cardScenes',
    { hits: n(c.hits.length), total: n(total) },
    total,
  )
  const num = String(c.index + 1)
  return c.chapter.title.includes(num)
    ? count
    : `${t('world.panel.strip.chapterLong', { n: n(c.index + 1) })} · ${count}`
})
/** Where the card sits: centred on the chapter, kept inside the drawer. */
const cardStyle = computed(() => ({ '--at': `${pointedAt.value}px` }))
/** A click opens the chapter's first scene that names the entry; a first tap shows the card. */
function openChapter(id: string, e: MouseEvent) {
  if (touch && pointed.value !== id) {
    point(id, e)
    return
  }
  const c = chapters.value.find((x) => x.id === id)
  const first = c?.ticks.find((x) => x.named || x.strong)
  if (first) emit('open', first.id)
}

/** The scenes of this book that name the entry (or are told by it, or set there), by chapter,
 *  each with the sentence it is in. */
const scenes = computed(() => {
  const v = workspace.vault
  if (!v) return []
  const out: {
    id: string
    chapter: string
    items: { id: string; title: string; line: string; strong: boolean }[]
  }[] = []
  for (const s of book.value) {
    if (!s.named && !s.strong) continue
    // The sentence as it reads: a comment on a passage is not part of it.
    const body = resolveCriticMarkup(v.bodyOf(s.id), true)
    const hit = findMentions(body, workspace.matcher).find((m) => m.id === props.entry.id)
    const item = {
      id: s.id,
      title: s.title,
      line: hit ? around(body, hit.from, hit.to) : '',
      strong: s.strong,
    }
    const last = out[out.length - 1]
    if (last && last.id === s.chapter) last.items.push(item)
    else out.push({ id: s.chapter, chapter: s.chapterTitle, items: [item] })
  }
  return out
})
const sceneIds = computed(() => scenes.value.flatMap((c) => c.items.map((x) => x.id)))
const sceneCount = computed(() => sceneIds.value.length)
const otherBooks = computed(() => {
  const a = appearanceOf(props.entry.id)
  return a.books - (a.inThisBook.length ? 1 : 0)
})
const scenesLine = computed(() => {
  const here = sceneCount.value
    ? t('world.panel.scenesHere', { n: sceneCount.value }, sceneCount.value)
    : t('world.notMentioned')
  const k = otherBooks.value
  return k > 0 ? `${here} ${t('world.panel.otherBooks', { n: k }, k)}` : here
})

/** The sentence around a mention, without Markdown, the name kept apart to mark it. */
function around(body: string, from: number, to: number) {
  const start = Math.max(
    body.lastIndexOf('\n', from) + 1,
    ...['. ', '! ', '? '].map((p) => {
      const i = body.lastIndexOf(p, from)
      return i < 0 ? 0 : i + 2
    }),
  )
  const ends = ['. ', '! ', '? ', '\n'].map((p) => body.indexOf(p, to)).filter((i) => i >= 0)
  const end = Math.min(body.length, ...ends.map((i) => i + 1))
  const clean = (s: string) =>
    s.replace(/\[\[([^\]|]*\|)?([^\]]*)\]\]/g, '$2').replace(/[*_#>`]/g, '')
  const text = clean(body.slice(start, end)).trim()
  return text.length > 180 ? `${text.slice(0, 180)}…` : text
}

// ---------------------------------------------------------------- links, changes, checks, Shiro

const relations = computed(() =>
  props.entry.relations.map((r) => ({ ...r, id: w.world.value?.find(r.to)?.id ?? null })),
)
const linkedCount = computed(() => links.linkedFrom(props.entry.id).length)
function openLinked(id: string) {
  if (workspace.world?.get(id)) w.openEntry(id)
  else links.open(id)
}

/** What changes for the entry over the story, in reading order: a role from a scene on. */
const changes = computed<Fact[]>(() => {
  const d = story.data
  if (!d || plain.value) return []
  const o = orderOf(d.index, 'reading')
  const rank = (f: Fact) => {
    const p = parsePosition(f.from ?? f.scene ?? '')
    return (p ? o.rank(p) : null) ?? -Infinity
  }
  return factsOf(d)
    .filter((f) => f.subject === props.entry.id && !f.derived && (f.from || f.scene))
    .sort((a, b) => rank(a) - rank(b))
})
const fieldLabel = (key: string) =>
  te(`world.fields.${key}`)
    ? t(`world.fields.${key}`)
    : key.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase())
const factValue = (v: unknown) => {
  if (typeof v === 'string' && v.startsWith('entry:'))
    return workspace.world?.get(v.slice(6))?.name ?? v
  return v === null || v === undefined ? t('world.changes.none') : factText(v)
}
const sceneTitle = (id: string | undefined) =>
  (id && workspace.vault?.node(id)?.title) || (id ? (parsePosition(id)?.kind ?? '') : '')
const changedFields = computed(() => [...new Set(changes.value.map((f) => fieldLabel(f.type)))])

/** The checks' open findings about this entry (World › Checks). */
const findings = computed(() =>
  story.findings.filter((f) => f.subjects?.includes(props.entry.id) && !story.isDismissed(f.id)),
)
const dismiss = (id: string) => story.dismiss(id, shiro.book()?.hooks?.writer?.())

const proposals = computed(() => scan.forEntry(props.entry.name))
/**
 * Comments live on scenes: the open ones in the scenes that name the entry. In a Carnet they live
 * on the page itself, kept by its id, or by its file while it has none.
 */
const commentDocs = computed(() =>
  workspace.vault?.isCarnet
    ? [...new Set([props.entry.id, `path:${props.entry.path}`])]
    : sceneIds.value,
)
const openComments = computed(() => {
  void workspace.version
  return commentDocs.value.flatMap((id) => comments.forDoc(id)).filter((c) => !c.resolved).length
})

// ---------------------------------------------------------------- the parts

interface Part {
  id: EntryTab
  label: string
  icon: Component
  line: string
}
/** Every part, always in the same order; an empty one is its faint name. */
const parts = computed<Part[]>(() => {
  const k = relations.value.length
  const l = linkedCount.value
  const linksLine = [
    k ? t('world.panel.lines.relations', { n: n(k) }, k) : '',
    l ? t('world.panel.lines.linkedHere', { n: n(l) }, l) : '',
  ]
    .filter(Boolean)
    .join(' · ')
  const out: Part[] = [
    {
      id: 'scenes',
      label: t('world.panel.scenes'),
      icon: FileText,
      line: sceneCount.value
        ? [
            t('world.panel.lines.scenes', { n: n(sceneCount.value) }, sceneCount.value),
            otherBooks.value
              ? t('world.panel.lines.otherBooks', { n: n(otherBooks.value) }, otherBooks.value)
              : '',
          ]
            .filter(Boolean)
            .join(' · ')
        : '',
    },
    { id: 'links', label: t('world.panel.links'), icon: Link2, line: linksLine },
  ]
  if (!plain.value)
    out.push({
      id: 'changes',
      label: t('world.panel.changes'),
      icon: History,
      line: changedFields.value.length
        ? t('world.panel.lines.changes', { fields: changedFields.value.join(', ') })
        : '',
    })
  out.push(
    {
      id: 'checks',
      label: t('world.panel.checks'),
      icon: ListChecks,
      line: findings.value.length
        ? t('world.panel.lines.checks', { n: n(findings.value.length) }, findings.value.length)
        : '',
    },
    {
      id: 'shiro',
      label: t('world.panel.shiro'),
      icon: AiMark,
      line: proposals.value.length
        ? t('world.panel.lines.shiro', { n: n(proposals.value.length) }, proposals.value.length)
        : '',
    },
    {
      id: 'comments',
      label: t('world.panel.comments'),
      icon: MessageSquare,
      line: openComments.value
        ? t('world.panel.lines.comments', { n: n(openComments.value) }, openComments.value)
        : '',
    },
  )
  return out
})
/** The part open, or none: the entry's page. */
const tab = computed(() => parts.value.find((x) => x.id === ui.entryTab) ?? null)

const list = useTemplateRef<HTMLElement>('list')
const switcher = useTemplateRef<{ $el: HTMLElement }>('switcher')
function selectTab(id: EntryTab) {
  ui.entryTab = id
}
/** Back to the entry's page, the caret on the part just left. */
async function back() {
  const from = ui.entryTab
  ui.entryTab = null
  await nextTick()
  list.value?.querySelector<HTMLElement>(`[data-part="${from}"]`)?.focus()
}
/** Alt+Down and Alt+Up: the next or the previous part. */
async function step(e: KeyboardEvent) {
  if (e.defaultPrevented || !e.altKey || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp')) return
  const all = parts.value
  e.preventDefault()
  const at = all.findIndex((x) => x.id === ui.entryTab)
  const by = e.key === 'ArrowDown' ? 1 : -1
  const next = at < 0 ? (by > 0 ? 0 : all.length - 1) : (at + by + all.length) % all.length
  selectTab(all[next]!.id)
  await nextTick()
  switcher.value?.$el?.focus()
}
</script>

<template>
  <aside
    class="entry-panel pane-edge-start"
    :aria-label="t('world.panel.label')"
    data-testid="entry-panel"
  >
    <header class="head">
      <h2 data-testid="scope-title" :title="entry.name">{{ entry.name }}</h2>
      <span class="spacer" />
      <template v-if="!tab">
        <IconButton
          :label="starred ? t('bookmarks.remove') : t('bookmarks.add')"
          :pressed="starred"
          :size="28"
          data-testid="panel-bookmark"
          @click="bookmarks.toggle({ kind: 'entry', id: entry.id })"
        >
          <Star
            :size="16"
            :stroke-width="1.8"
            :fill="starred ? 'currentColor' : 'none'"
            aria-hidden="true"
          />
        </IconButton>
        <IconButton
          v-if="paneOk"
          :label="t('beside.pinInWrite')"
          :size="28"
          data-testid="panel-pin"
          @click="pinInWrite"
        >
          <Columns2 :size="16" :stroke-width="1.8" aria-hidden="true" />
        </IconButton>
        <IconButton
          :label="locked ? t('shiro.lock.unlock') : t('shiro.lock.lock')"
          :pressed="locked"
          :size="28"
          data-testid="panel-lock"
          @click="toggleLock"
        >
          <Lock v-if="locked" :size="16" :stroke-width="1.8" aria-hidden="true" />
          <LockOpen v-else :size="16" :stroke-width="1.8" aria-hidden="true" />
        </IconButton>
      </template>
      <!-- On a phone the drawer is a bottom sheet, away from the button in the sheet's corner. -->
      <IconButton
        class="sheet-close"
        :label="t('scenePage.close')"
        :size="28"
        @click="emit('close')"
      >
        <X :size="16" :stroke-width="1.8" aria-hidden="true" />
      </IconButton>
    </header>

    <div v-if="tab" class="part-head">
      <IconButton
        :label="t('scenePage.backTo', { name: entry.name })"
        :size="28"
        data-testid="part-back"
        @click="back"
      >
        <ChevronLeft :size="16" :stroke-width="1.8" aria-hidden="true" />
      </IconButton>
      <DropdownMenuRoot>
        <DropdownMenuTrigger
          ref="switcher"
          class="switcher"
          data-testid="tool-name"
          :aria-label="t('scenePage.switchFrom', { name: tab.label })"
          @keydown="step"
        >
          <span class="switcher-name">{{ tab.label }}</span>
          <ChevronDown :size="14" :stroke-width="1.8" aria-hidden="true" />
        </DropdownMenuTrigger>
        <DropdownMenuPortal>
          <DropdownMenuContent class="shiro-menu parts-menu" align="start" :side-offset="4">
            <DropdownMenuItem
              v-for="x in parts"
              :key="x.id!"
              class="shiro-menu-item part-item"
              :class="{ on: x.id === tab.id, quiet: !x.line }"
              @select="selectTab(x.id)"
            >
              <component :is="x.icon" :size="16" :stroke-width="1.7" aria-hidden="true" />
              <span class="part-name">{{ x.label }}</span>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenuPortal>
      </DropdownMenuRoot>
    </div>

    <div ref="body" class="body" :class="{ first: !tab }" role="region" :aria-label="tab?.label">
      <template v-if="!tab">
        <section
          v-if="!plain && chapters.length"
          class="strip"
          :aria-label="t('world.panel.strip.title')"
          data-testid="entry-strip"
        >
          <h3 class="kicker">{{ t('world.panel.strip.title') }}</h3>
          <div class="curve" @pointerdown="pressed">
            <div class="cols">
              <button
                v-for="c in chapters"
                :key="c.id"
                type="button"
                class="col"
                :class="{ on: pointed === c.id }"
                :aria-label="barLabel(c)"
                :disabled="!c.named && !c.strong"
                data-testid="strip-bar"
                @pointerenter="point(c.id, $event)"
                @pointerleave="unpoint"
                @focus="point(c.id, $event)"
                @blur="unpoint"
                @click="openChapter(c.id, $event)"
              >
                <span v-if="c.strong" class="mark" />
              </button>
            </div>
            <svg
              class="hill"
              :viewBox="`0 0 ${CURVE_W} ${CURVE_BASE + 1}`"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <path class="area" :d="curve.area" />
              <path class="ridge" :d="curve.line" vector-effect="non-scaling-stroke" />
              <line
                class="base"
                x1="0"
                :y1="CURVE_BASE + 0.5"
                :x2="CURVE_W"
                :y2="CURVE_BASE + 0.5"
                vector-effect="non-scaling-stroke"
              />
            </svg>
          </div>
          <div class="ends" aria-hidden="true">
            <span>{{ t('world.panel.strip.chapterShort', { n: n(1) }) }}</span>
            <span v-if="chapters.length > 1">{{
              t('world.panel.strip.chapterShort', { n: n(chapters.length) })
            }}</span>
          </div>
          <p class="sr-only" data-testid="strip-line">{{ stripLine }}</p>
          <div
            v-if="card"
            class="strip-card"
            :style="cardStyle"
            data-testid="strip-card"
            @pointerenter="holdCard"
            @pointerleave="unpoint"
          >
            <p class="card-kicker">{{ cardKicker }}</p>
            <p class="card-title">{{ card.chapter.title }}</p>
            <button
              v-for="h in card.hits"
              :key="h.id"
              type="button"
              class="card-scene"
              data-testid="strip-card-scene"
              @click="emit('open', h.id)"
            >
              <span class="card-scene-name"
                ><b>{{ h.title }}</b
                ><span v-if="h.strong" class="card-tag">{{
                  people ? t('world.panel.strip.legendPov') : t('world.panel.strip.legendSetHere')
                }}</span></span
              >
              <q v-if="h.line">{{ h.line }}</q>
            </button>
            <p v-if="!card.hits.length" class="card-none">
              {{ t('world.panel.strip.absentHere') }}
            </p>
          </div>
        </section>
        <nav ref="list" class="parts" :aria-label="t('world.panel.label')" @keydown="step">
          <button
            v-for="x in parts"
            :key="x.id!"
            type="button"
            class="part"
            :class="{ quiet: !x.line }"
            :data-part="x.id"
            :data-testid="`entry-tab-${x.id}`"
            :title="t(`world.panel.tips.${x.id}`)"
            @click="selectTab(x.id)"
          >
            <span class="tile"
              ><component :is="x.icon" :size="16" :stroke-width="1.7" aria-hidden="true"
            /></span>
            <span class="part-text">
              <span class="part-name">{{ x.label }}</span>
              <span v-if="x.line" class="part-line">{{ x.line }}</span>
            </span>
            <ChevronRight class="go" :size="14" :stroke-width="1.8" aria-hidden="true" />
          </button>
        </nav>
      </template>

      <template v-else-if="tab.id === 'scenes'">
        <p class="muted pad">{{ scenesLine }}</p>
        <section v-for="c in scenes" :key="c.id" class="chapter" :data-chapter="c.id">
          <h3 v-if="c.chapter" class="chapter-name">{{ c.chapter }}</h3>
          <button
            v-for="s in c.items"
            :key="s.id"
            type="button"
            class="hit"
            data-testid="entry-scene"
            @click="emit('open', s.id)"
          >
            <b>{{ s.title }}</b>
            <span v-if="s.line">{{ s.line }}</span>
            <span v-if="s.strong" class="hit-tag">{{
              people ? t('world.panel.strip.legendPov') : t('world.panel.strip.legendSetHere')
            }}</span>
          </button>
        </section>
      </template>

      <template v-else-if="tab.id === 'links'">
        <section v-if="relations.length" class="chapter">
          <h3 class="chapter-name">{{ t('world.relations') }}</h3>
          <component
            :is="r.id ? 'button' : 'span'"
            v-for="r in relations"
            :key="`${r.to}:${r.kind}`"
            :type="r.id ? 'button' : undefined"
            class="hit"
            @click="r.id && w.openEntry(r.id)"
          >
            <b>{{ r.to }}</b>
            <span v-if="r.kind">{{ r.kind }}</span>
          </component>
        </section>
        <LinkedFrom
          :id="entry.id"
          class="pad"
          always
          @open="openLinked"
          @say="(text: string) => (said = text)"
        />
      </template>

      <template v-else-if="tab.id === 'changes'">
        <section v-if="changes.length" class="chapter" data-testid="entry-changes">
          <button
            v-for="(c, i) in changes"
            :key="(c.reading ?? '') + c.type + i"
            type="button"
            class="hit"
            @click="(c.scene ?? c.from) && emit('open', (c.scene ?? c.from)!)"
          >
            <span class="hit-kicker"
              >{{ fieldLabel(c.type)
              }}<span v-if="c.state === 'found'" class="ai-dot" :title="t('world.changes.found')"
            /></span>
            <b>{{ factValue(c.value) }}</b>
            <span>{{ t('world.panel.from', { scene: sceneTitle(c.from ?? c.scene) }) }}</span>
          </button>
        </section>
        <p v-else class="muted pad">{{ t('world.panel.noChanges') }}</p>
      </template>

      <template v-else-if="tab.id === 'checks'">
        <section v-if="findings.length" class="chapter" data-testid="entry-findings">
          <div v-for="f in findings" :key="f.id" class="hit finding" :class="f.severity">
            <b>{{ f.message }}</b>
            <button
              v-for="p in f.passages"
              :key="p.scene + (p.quote ?? '')"
              type="button"
              class="passage"
              @click="emit('open', p.scene)"
            >
              <span class="passage-title">{{ p.title }}</span>
              <span v-if="p.quote"> “{{ p.quote }}”</span>
            </button>
            <button type="button" class="link-button" @click="dismiss(f.id)">
              {{ t('world.continuity.dismiss') }}
            </button>
          </div>
        </section>
        <p v-else class="muted pad">{{ t('world.panel.noChecks') }}</p>
      </template>

      <template v-else-if="tab.id === 'shiro'">
        <div v-if="proposals.length" class="pad cards">
          <ProposalCard v-for="p in proposals" :key="p.id" :proposal="p" />
        </div>
        <template v-else>
          <p class="muted pad">{{ t('world.panel.nothingFound') }}</p>
          <button type="button" class="shiro-button small pad-x" @click="w.openQueue()">
            {{ t('world.scan.queue') }}
          </button>
        </template>
      </template>

      <CommentsView v-else :docs="commentDocs" />
      <p v-if="said" class="muted pad said" role="status">{{ said }}</p>
    </div>
  </aside>
</template>

<style scoped>
.entry-panel {
  flex: 0 0 var(--drawer-width, 320px);
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  background-color: var(--sheet);
}
/* The header's row, clear of the button in the sheet's corner. */
.head {
  flex: none;
  display: flex;
  align-items: center;
  min-height: var(--sheet-header-h, 52px);
  padding: 0 50px 0 var(--space-4);
}
.head .sheet-close {
  display: none;
}
.head > .icon-button {
  margin-left: 2px;
}
.head h2 {
  min-width: 0;
  margin: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font: var(--type-ui-body-strong);
  color: var(--ink);
}
.spacer {
  flex: 1;
}
.body {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow-y: auto;
  padding-bottom: var(--space-4);
}
.pad {
  padding: 0 var(--space-4);
}
.pad-x {
  align-self: flex-start;
  margin: var(--space-2) var(--space-4) 0;
}
.muted {
  margin: 0 0 var(--space-2);
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}

/* In the story: a soft hill of how much of each chapter names the entry, a dot under the chapters
   told through its eyes or set there. Pointing at a chapter shows its card; a click opens it. */
.strip {
  position: relative;
  padding: var(--space-2) var(--space-4) var(--space-1);
}
.kicker {
  margin: 0 0 var(--space-2);
  color: var(--ink-muted);
  font: var(--type-ui-label);
  letter-spacing: 0.06em;
  text-transform: uppercase;
}
/* The curve: one column a chapter under a soft hill; the column pointed at is lit, the card under
   it. The hill is drawn over the columns and lets the pointer through. */
.curve {
  position: relative;
  height: 44px;
}
.cols {
  position: absolute;
  inset: 0;
  display: flex;
}
.col {
  position: relative;
  flex: 1 1 0;
  min-width: 0;
  padding: 0;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
}
.col:not(:disabled) {
  cursor: pointer;
}
.col:not(:disabled):hover,
.col.on:not(:disabled),
.col:focus-visible {
  background: color-mix(in srgb, var(--ink) 5%, transparent);
}
.col:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: -2px;
}
/* Told through its eyes, or set there, in this chapter. */
.mark {
  position: absolute;
  left: 50%;
  bottom: 2px;
  width: 5px;
  height: 5px;
  margin-left: -2.5px;
  border-radius: 50%;
  background: var(--ink);
}
.hill {
  position: absolute;
  left: 0;
  top: 0;
  width: 100%;
  height: 34px;
  overflow: visible;
  pointer-events: none;
}
.hill .area {
  fill: color-mix(in srgb, var(--ink) 10%, transparent);
}
.hill .ridge {
  fill: none;
  stroke: color-mix(in srgb, var(--ink) 45%, var(--sheet));
  stroke-width: 1.5;
}
.hill .base {
  stroke: var(--line);
  stroke-width: 1;
}
.ends {
  display: flex;
  justify-content: space-between;
  margin-top: 2px;
  font: var(--type-ui-meta);
  color: var(--ink-faint);
  font-variant-numeric: tabular-nums;
}
/* A chapter's card: its scenes that name the entry, each with the sentence it is in. */
.strip-card {
  position: absolute;
  z-index: 3;
  top: calc(100% - 8px);
  left: clamp(var(--space-2), calc(var(--at) - 130px), calc(100% - 268px));
  width: min(260px, calc(100% - var(--space-4)));
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 10px 6px 6px;
  border-radius: var(--radius-md);
  background: var(--sheet);
  box-shadow: var(--shadow-float);
}
.card-kicker {
  margin: 0 6px;
  font: var(--type-ui-meta);
  color: var(--ink-faint);
  font-variant-numeric: tabular-nums;
}
.card-title {
  margin: 0 6px 4px;
  font: var(--type-ui-body-strong);
  color: var(--ink);
}
.card-scene {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 6px;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  text-align: left;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
  cursor: pointer;
}
.card-scene:hover,
.card-scene:focus-visible {
  background: var(--hover);
}
.card-scene-name {
  display: flex;
  align-items: center;
  gap: 6px;
}
.card-scene b {
  font: var(--type-ui-body);
  font-weight: 500;
  color: var(--ink);
}
.card-tag {
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
.card-scene q {
  display: block;
  font-family: var(--font-serif);
  font-style: italic;
  font-size: 14px;
  line-height: 19px;
  color: var(--ink-muted);
}
.card-none {
  margin: 0 6px 4px;
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}

/* A part's own page: back to the entry, then its name, a menu of the other parts. */
.part-head {
  flex: none;
  display: flex;
  align-items: center;
  gap: 2px;
  padding: 0 var(--space-3) var(--space-2) var(--space-2);
}
.switcher {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
  height: 28px;
  padding: 0 8px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink);
  font: var(--type-ui-body-strong);
}
.switcher:hover,
.switcher[data-state='open'] {
  background: var(--hover);
}
.switcher svg {
  flex: none;
  color: var(--ink-muted);
}
.switcher-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* The parts, as on the scene's page: one tinted block, ruled between, each a row that leads
   somewhere with a muted line of what it holds; an empty part is its faint name alone. */
.parts {
  display: flex;
  flex-direction: column;
  margin: var(--space-3) var(--space-4) var(--space-4);
  padding: 4px;
  border-radius: var(--radius-md);
  background: var(--sheet-sunken);
}
.part + .part {
  border-top: 1px solid var(--line);
  border-radius: 0;
}
.part:hover,
.part:hover + .part {
  border-top-color: transparent;
}
.part {
  flex: none;
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  min-height: 48px;
  padding: 6px var(--space-2);
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink);
  text-align: left;
}
.part:hover {
  border-radius: var(--radius-sm);
  background: var(--sheet);
}
.part .tile {
  flex: none;
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  border-radius: var(--radius-sm);
  background: var(--sheet);
  color: var(--ink);
}
.part-text {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}
.part .part-name {
  font: var(--type-ui-body-strong);
}
.part-line {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.part.quiet {
  min-height: 36px;
  padding-block: 3px;
}
.part.quiet .tile {
  height: 24px;
  background: transparent;
  color: var(--ink-faint);
}
.part.quiet .part-name {
  font: var(--type-ui-body);
  color: var(--ink-faint);
}
.part .go {
  flex: none;
  color: var(--ink-faint);
  opacity: 0;
}
.part:hover .go,
.part:focus-visible .go {
  opacity: 1;
}
.shiro-menu-item.part-item {
  display: flex;
  align-items: center;
  justify-content: flex-start;
  gap: 10px;
  min-width: 200px;
}
.part-item .part-name {
  flex: 1;
  text-align: left;
}
.part-item svg {
  flex: none;
  color: var(--ink-muted);
}
.part-item.quiet {
  color: var(--ink-faint);
}
.part-item.on {
  font-weight: 600;
}

/* A part's rows. */
.chapter {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: var(--space-2) var(--space-3);
  scroll-margin-top: var(--space-2);
}
.chapter h3 {
  margin: 0;
  padding: 0 var(--space-1);
}
.chapter-name {
  font: var(--type-ui-body);
  font-weight: 500;
  color: var(--ink-muted);
}
.hit {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 8px 10px;
  border: 0;
  border-radius: var(--radius-md);
  background: var(--sheet-sunken);
  text-align: left;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
button.hit:hover {
  background: var(--hover);
  color: var(--ink);
}
.hit b {
  font-weight: 500;
  color: var(--ink);
}
.hit-tag,
.hit-kicker {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
.ai-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--focus);
}
.finding .passage {
  padding: 0;
  border: 0;
  background: none;
  text-align: left;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.finding .passage:hover .passage-title {
  text-decoration: underline;
}
.passage-title {
  color: var(--ink);
}
.link-button {
  align-self: flex-start;
  margin-top: 2px;
  padding: 0;
  border: 0;
  background: none;
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
.link-button:hover {
  color: var(--ink);
}
.said {
  margin-top: var(--space-3);
}
.cards {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
button:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: -2px;
}
/* A phone: a bottom sheet, as Write's panel is. */
@media (max-width: 699px) {
  .entry-panel {
    position: fixed;
    top: auto;
    left: 0;
    right: 0;
    bottom: 0;
    z-index: 10;
    width: 100%;
    height: 80%;
    padding-bottom: env(safe-area-inset-bottom, 0);
    background-image: none;
    border-radius: var(--radius-sheet) var(--radius-sheet) 0 0;
  }
  .head {
    min-height: 40px;
    padding-right: 6px;
  }
  .head .sheet-close {
    display: inline-flex;
  }
}
</style>
