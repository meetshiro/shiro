<script setup lang="ts">
import CompareInDrawer from './CompareInDrawer.vue'
import { rememberImages } from '../../composables/restoreImages'
import {
  HISTORY_DAYS,
  historyWords,
  isOutlineChange,
  isPlaceOp,
  parseFile,
  type HistoryEntry,
  type HistoryVersion,
  type Snapshot,
} from '@shiro/core'
import {
  Camera,
  ChevronRight,
  Cloud,
  Columns2,
  MoreHorizontal,
  Pencil,
  Pin,
  PinOff,
  Star,
  Trash2,
} from 'lucide-vue-next'
import {
  DropdownMenuContent,
  DropdownMenuPortal,
  DropdownMenuRoot,
  DropdownMenuTrigger,
} from 'reka-ui'
import { computed, nextTick, ref, shallowRef, toRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useBackend } from '../../backend/types'
import {
  useHistoryList,
  dayKey,
  type HistoryFilter,
  type HistoryGroup,
} from '../../composables/useHistoryList'
import { useProjectRole } from '../../composables/useProjectRole'
import { useAccountStore } from '../../stores/account'
import { useAppStoreStore } from '../../stores/appStore'
import { useRouter } from 'vue-router'
import { useExactTime } from '../../composables/useRelativeTime'
import { saveEverything } from '../../composables/saving'
import { namedByShiro, snapshotLabel } from '../../composables/snapshotLabel'
import { useUiStore } from '../../stores/ui'
import { useWorkspaceStore } from '../../stores/workspace'
import { checkInBook } from '../../onboarding/checklist'
import MenuRow from '../menu/MenuRow.vue'
import ProjectSnapshots from './ProjectSnapshots.vue'
import type { CompareVersion } from './CompareDialog.vue'

// Versions, a part of Write's panel. On a scene: its versions as beads on a thread from Now down
// (the snapshots Shiro keeps as the writer goes, the ones they named, and on Shiro Cloud the versions
// it kept). The changes between two versions fold into one line that opens to them, grouped by
// sitting. A version picked shows in the text in place of the scene, the changes since marked, to
// restore or compare: going back is Restore, never an Undo of one change. A scene's thread is its
// own text and details: where it sits in the outline and what it is called are the outline's. On
// the book: every change to the book, each with Undo, as the project's history always listed them.
// On the Board (`outline`): only the outline's changes, each with Undo, since a card moved or a
// chapter deleted is one change to take back, not a version to go back to.
const props = defineProps<{
  /** The scene; none for the whole book. */
  scene: string | null
  canEdit: boolean
  /** The Board's: only the outline's changes, never the text's. */
  outline?: boolean
}>()
const emit = defineEmits<{
  restore: [scene: string, read: () => Promise<string>, label: string]
  compare: [scene: string, versions: CompareVersion[], initial: string]
  open: [id: string]
}>()
const { t, te, d, n, locale } = useI18n()
const ui = useUiStore()
const workspace = useWorkspaceStore()
const role = useProjectRole()
const exact = useExactTime()
const cloud = useBackend().cloud ?? null

const account = useAccountStore()
const router = useRouter()

const scene = toRef(props, 'scene')
const isNote = (id: string) => workspace.vault?.node(id)?.kind === 'note'

// A free account's cloud book shows the last 24 hours of versions and changes; Shiro Cloud shows
// 90 days. The versions the writer named or pinned always show. A co-author's book is the owner's,
// and only a paid owner has co-authors, so the limit is the owner's own.
const project = computed(() => workspace.currentId)
const isCloud = computed(() => !!project.value && !!cloud?.isCloud(project.value))
const limited = computed(
  () =>
    isCloud.value &&
    !!project.value &&
    cloud?.role(project.value) === 'owner' &&
    account.account?.plan === 'free',
)
const shownFrom = () => Date.now() - HISTORY_DAYS.free * 86_400_000
const inWindow = (iso: string) => !limited.value || Date.parse(iso) >= shownFrom()
const h = useHistoryList(
  scene,
  (e) => (!props.outline || isOutlineChange(e, isNote)) && inWindow(e.end),
)
/** A phone app from a store that sells no plan says nothing of one (stores/appStore). */
const shop = useAppStoreStore()
const seePlans = () => void router.push({ name: 'settings', params: { section: 'plan' } })

// ---------------------------------------------------------------- the scene's versions

interface Version {
  key: string
  at: string
  label: string
  sub: string
  read: () => Promise<string>
  snapshot?: Snapshot
  cloud?: boolean
}
const snapshots = shallowRef<Snapshot[]>([])
const cloudVersions = shallowRef<HistoryVersion[]>([])
async function loadVersions() {
  const v = workspace.vault
  const id = props.scene
  if (!v || !id || !v.node(id)) {
    snapshots.value = []
    cloudVersions.value = []
    return
  }
  const list = (await v.listSnapshots(id).catch(() => [])).reverse()
  if (id === props.scene) snapshots.value = list
  // An end-to-end encrypted book has no history on Shiro Cloud, which cannot read it: its
  // versions are the ones kept in the book.
  if (isCloud.value && cloud?.token && project.value && !cloud.isE2E(project.value)) {
    // The newest is the text as it is now.
    const kept = (await cloud.api.history(project.value, id).catch(() => [])).slice(1)
    if (id === props.scene) cloudVersions.value = kept
  } else cloudVersions.value = []
}
watch(
  () =>
    [
      props.scene,
      workspace.historyVersion,
      workspace.version,
      ui.versionsChanged,
      workspace.vault,
    ] as const,
  () => void loadVersions(),
  { immediate: true },
)

const when = (iso: string) => d(new Date(iso), 'long')
const clock = (iso: string) =>
  new Intl.DateTimeFormat(locale.value, { hour: 'numeric', minute: '2-digit' }).format(
    new Date(iso),
  )
/**
 * Kept by Shiro, not by the writer: taken on its own as they write, or before a change it makes
 * for them (a rename across the book, a replace, a restore). The second kind is never thinned out,
 * so it is stored like a named version; its name is Shiro's all the same.
 */
const byShiro = (s: Snapshot) => !!s.auto || (!!s.name && namedByShiro(s.name))
const versions = computed<Version[]>(() => {
  const v = workspace.vault
  if (!v) return []
  const p = project.value
  const kept = (s: Snapshot) => s.pinned || (!s.auto && !!s.name) || inWindow(s.at)
  return [
    ...snapshots.value.filter(kept).map<Version>((s) => ({
      key: `snapshot:${s.path}`,
      at: s.at,
      label: s.name ? snapshotLabel(s.name, t) : when(s.at),
      sub: s.pinned
        ? t('versions.kept')
        : byShiro(s)
          ? t('versions.auto')
          : s.name
            ? t('versions.named')
            : t('versions.saved'),
      read: () => v.readSnapshot(s),
      snapshot: s,
    })),
    ...cloudVersions.value.map<Version>((c) => ({
      key: `cloud:${c.id}`,
      at: c.at,
      label: t('versions.cloud'),
      sub: t('write.words', { n: n(c.words) }, c.words),
      read: async () => {
        if (!cloud || !p) return ''
        const r = await cloud.api.historyText(p, c.id)
        const body = parseFile(r.text).body
        // The files it pointed to, for its restore (never lose a file, C4).
        rememberImages(body, r.images)
        return body
      },
      cloud: true,
    })),
  ]
})
/** A version the writer made and named stands out; Shiro's own, and one kept under its time, read
 *  quieter. */
const named = (x: Version) => !!x.snapshot && !byShiro(x.snapshot) && !!x.snapshot.name

// ---------------------------------------------------------------- one timeline, by day

type Item =
  { kind: 'version'; at: string; v: Version } | { kind: 'change'; at: string; g: HistoryGroup }
function dayLabel(iso: string) {
  const now = new Date()
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1)
  if (dayKey(iso) === dayKey(now.toISOString())) return t('history.today')
  if (dayKey(iso) === dayKey(yesterday.toISOString())) return t('history.yesterday')
  const at = new Date(iso)
  return new Intl.DateTimeFormat(locale.value, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    ...(at.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}),
  }).format(at)
}
/** The book's changes, by day. */
const days = computed(() => {
  const items: Item[] = [
    ...h.groups.value.map<Item>((g) => ({ kind: 'change', at: g.at, g })),
  ].sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0))
  const out: { key: string; label: string; items: Item[] }[] = []
  for (const it of items) {
    const key = dayKey(it.at)
    let day = out[out.length - 1]
    if (day?.key !== key) out.push((day = { key, label: dayLabel(it.at), items: [] }))
    day.items.push(it)
  }
  return out
})
const nowWords = computed(() => {
  void workspace.version
  const w = props.scene ? (workspace.vault?.node(props.scene)?.words ?? 0) : 0
  return t('write.words', { n: n(w) }, w)
})

// ---------------------------------------------------------------- the scene's thread

/** Changes alike in one sitting (no pause over half an hour), shown as one. */
interface Change {
  id: string
  entries: HistoryEntry[]
  at: string
}
/** The changes between two versions, folded into one line. */
interface Run {
  id: string
  entries: HistoryEntry[]
  changes: Change[]
}
type Row =
  | { kind: 'day'; id: string; label: string }
  | { kind: 'version'; id: string; v: Version }
  | { kind: 'run'; id: string; run: Run }

const SITTING_MS = 30 * 60 * 1000
const opsHere = (e: HistoryEntry) => {
  const here = e.ops.filter((o) => o.node === props.scene)
  return here.length ? here : e.ops
}
const isText = (e: HistoryEntry) => opsHere(e).every((o) => o.kind === 'text' && !o.alt)
const isMeta = (e: HistoryEntry) => opsHere(e).every((o) => o.kind === 'meta')
const fieldName = (key: string) => (te(`scene.${key}`) ? t(`scene.${key}`) : key)
function fieldsOf(list: HistoryEntry[]): string[] {
  const keys = new Set<string>()
  for (const e of list)
    for (const o of opsHere(e)) if (o.kind === 'meta') for (const c of o.changes) keys.add(c.key)
  return [...keys]
}
/** Who made it, when it was not the writer. */
function byWhom(e: HistoryEntry): string {
  const w = h.who(e)
  return w === t('history.who.me') ? '' : w
}
function keyOf(e: HistoryEntry): string {
  if (e.undoneBy) return `undone:${e.id}`
  const kind = isText(e)
    ? 'text'
    : isMeta(e)
      ? `meta:${fieldsOf([e]).sort().join(',')}`
      : `other:${h.describe(e)}`
  return `${kind}|${h.who(e)}`
}
function sittings(list: HistoryEntry[]): Change[] {
  const out: Change[] = []
  let open = new Map<string, Change>()
  let last = 0
  for (const e of list) {
    const at = Date.parse(e.end)
    if (last && last - at > SITTING_MS) open = new Map()
    last = at
    const key = keyOf(e)
    const c = open.get(key)
    if (c) c.entries.push(e)
    else {
      const fresh = { id: e.id, entries: [e], at: e.end }
      out.push(fresh)
      open.set(key, fresh)
    }
  }
  return out
}
const timeline = computed<Row[]>(() => {
  if (!props.scene) return []
  const items = [
    ...versions.value.map((v) => ({ at: v.at, v, e: null })),
    ...h.shown.value
      .filter((e) => !opsHere(e).every(isPlaceOp))
      .map((e) => ({ at: e.end, v: null, e })),
  ].sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0))
  const rows: Row[] = []
  let day = ''
  let run: HistoryEntry[] = []
  const flush = () => {
    if (!run.length) return
    rows.push({
      kind: 'run',
      id: `run:${run[0]!.id}`,
      run: { id: `run:${run[0]!.id}`, entries: run, changes: sittings(run) },
    })
    run = []
  }
  for (const it of items) {
    const key = dayKey(it.at)
    if (key !== day) {
      flush()
      rows.push({ kind: 'day', id: `day:${key}`, label: dayLabel(it.at) })
      day = key
    }
    if (it.v) {
      flush()
      rows.push({ kind: 'version', id: it.v.key, v: it.v })
    } else if (it.e) run.push(it.e)
  }
  flush()
  return rows
})
/** The changes since the newest version start open; the rest folded. */
const firstRun = computed(() => {
  for (const r of timeline.value) {
    if (r.kind === 'version') return null
    if (r.kind === 'run') return r.id
  }
  return null
})
const runOpen = ref(new Map<string, boolean>())
const isOpen = (id: string) => runOpen.value.get(id) ?? id === firstRun.value
function toggleRun(id: string) {
  const next = new Map(runOpen.value)
  next.set(id, !isOpen(id))
  runOpen.value = next
}
watch(
  () => props.scene,
  () => {
    runOpen.value = new Map()
    opened.value = null
  },
)
const changesLabel = (r: Run) => t('versions.changes', { n: r.entries.length }, r.entries.length)
const wordsOf = (list: HistoryEntry[]) => list.reduce((sum, e) => sum + historyWords(e), 0)

/** A change, short: what it was, and the fields or words it touched. */
function whatOf(c: Change): string {
  const e = c.entries[0]!
  if (isText(e)) {
    const w = wordsOf(c.entries)
    return w > 0 ? t('versions.wrote') : w < 0 ? t('versions.cut') : t('versions.edited')
  }
  if (isMeta(e)) return t('versions.details')
  return h.describe(e)
}
function extraOf(c: Change): string {
  const e = c.entries[0]!
  if (isMeta(e)) return fieldsOf(c.entries).map(fieldName).join(', ')
  return ''
}

// ---------------------------------------------------------------- naming a version now

const naming = ref(false)
const nameText = ref('')
const nameEl = ref<HTMLInputElement>()
async function startNaming() {
  naming.value = true
  nameText.value = ''
  await nextTick()
  nameEl.value?.focus()
}
/** Enter keeps the version, named or, with nothing typed, under its time. */
async function keep() {
  const v = workspace.vault
  const id = props.scene
  const name = nameText.value.trim()
  naming.value = false
  nameText.value = ''
  if (!v || !id) return
  await saveEverything()
  await v.takeSnapshot(id, name || undefined)
  ui.versionsChanged++
  checkInBook('version')
}
watch(
  () => props.scene,
  () => (naming.value = false),
)

// ---------------------------------------------------------------- picking a version

const picked = computed(() =>
  ui.versionPreview && ui.versionPreview.scene === props.scene ? ui.versionPreview.key : null,
)
async function pick(x: Version) {
  const id = props.scene
  if (!id) return
  if (picked.value === x.key) return void (ui.versionPreview = null)
  const text = await x.read()
  if (id === props.scene) ui.versionPreview = { scene: id, key: x.key, label: x.label, text }
}
watch(
  () => props.scene,
  () => (ui.versionPreview = null),
)
function restore(x: Version) {
  if (props.scene) emit('restore', props.scene, x.read, x.label)
}
function compare(x: Version) {
  if (!props.scene) return
  const all = versions.value.map<CompareVersion>((v) => ({
    key: v.key,
    label: v.cloud ? t('write.compare.cloud', { when: when(v.at) }) : v.label,
    at: v.at,
    read: v.read,
  }))
  emit('compare', props.scene, all, x.key)
}

// Keeping, naming and deleting a snapshot.
async function pin(s: Snapshot) {
  const v = workspace.vault
  if (!v || !props.scene) return
  await v.pinSnapshot(props.scene, s, !s.pinned)
  await loadVersions()
}
// Renaming a version is the outline's way (docs/design, "Renaming"): Rename in its ⋯ menu, a
// double-click on its name, or F2 on its row, turns the name into a field where it sits. Enter or
// leaving the field keeps the name, Escape puts it back; an empty name goes back to the time.
const renaming = ref<string | null>(null)
const renameEl = ref<HTMLInputElement[]>()
const threadEl = ref<HTMLElement>()
const mayRename = (x: Version) => props.canEdit && !!x.snapshot
async function startRename(s: Snapshot) {
  if (!props.canEdit) return
  renaming.value = s.path
  await nextTick()
  renameEl.value?.[0]?.focus()
  renameEl.value?.[0]?.select()
}
/** After renaming from the keyboard, the focus goes back to the version's row. */
async function focusVersion(key: string) {
  await nextTick()
  threadEl.value?.querySelector<HTMLElement>(`[data-version="${CSS.escape(key)}"] .pick`)?.focus()
}
function cancelRename(s: Snapshot) {
  renaming.value = null
  void focusVersion(`snapshot:${s.path}`)
}
async function rename(s: Snapshot, name: string) {
  const v = workspace.vault
  if (renaming.value !== s.path) return
  renaming.value = null
  if (!v || !props.scene || (s.name ?? '') === name.trim())
    return void focusVersion(`snapshot:${s.path}`)
  const r = await v.renameSnapshot(props.scene, s, name)
  if (ui.versionPreview?.key === `snapshot:${s.path}`)
    ui.versionPreview = {
      ...ui.versionPreview,
      key: `snapshot:${r.path}`,
      label: r.name ? snapshotLabel(r.name, t) : when(r.at),
    }
  await loadVersions()
  void focusVersion(`snapshot:${r.path}`)
}
const deleting = ref<string | null>(null)
async function remove(s: Snapshot) {
  const v = workspace.vault
  if (!v || !props.scene) return
  if (deleting.value !== s.path) return void (deleting.value = s.path)
  deleting.value = null
  if (ui.versionPreview?.key === `snapshot:${s.path}`) ui.versionPreview = null
  await v.deleteSnapshot(props.scene, s)
  await loadVersions()
}

// ---------------------------------------------------------------- changes

const opened = ref<string | null>(null)
async function toggle(g: HistoryGroup) {
  opened.value = opened.value === g.id ? null : g.id
  if (opened.value === g.id) await h.loadPreviews(g.entries)
}
const exists = (id: string) => {
  void workspace.version
  return !!workspace.vault?.node(id)
}
const undoneOf = (g: HistoryGroup) => (g.entries.length === 1 ? g.entries[0]!.undoneBy : undefined)
function redo(g: HistoryGroup) {
  h.redo(g.entries[0]!)
}
const first = (g: HistoryGroup): HistoryEntry => g.entries[0]!
const filters = computed<HistoryFilter[]>(() =>
  h.hasOthers.value ? ['all', 'mine', 'shiro', 'others'] : ['all', 'mine', 'shiro'],
)
</script>

<template>
  <div class="versions" :class="{ scene: !!scene }" data-testid="versions-panel">
    <CompareInDrawer part="history" />
    <template v-if="scene">
      <ol ref="threadEl" class="thread">
        <li class="node now" :class="{ on: !picked }">
          <span class="bead now" aria-hidden="true" />
          <input
            v-if="naming"
            ref="nameEl"
            v-model="nameText"
            class="shiro-input name-field"
            :placeholder="t('versions.namePlaceholder')"
            :aria-label="t('versions.name')"
            data-testid="versions-name-field"
            @keydown.enter.prevent="keep"
            @keydown.escape.stop="naming = false"
            @blur="nameText.trim() ? keep() : (naming = false)"
          />
          <button
            v-else
            type="button"
            class="pick"
            data-testid="version-now"
            @click="ui.versionPreview = null"
          >
            <span class="name">{{ t('versions.now') }}</span>
            <span class="sub">{{ nowWords }}</span>
          </button>
          <button
            v-if="canEdit && !naming"
            type="button"
            class="shiro-button quiet small name-btn"
            data-testid="versions-name"
            @click="startNaming"
          >
            <Camera :size="14" :stroke-width="1.8" aria-hidden="true" />
            {{ t('versions.nameShort') }}
          </button>
        </li>
        <template v-for="row in timeline" :key="row.id">
          <li v-if="row.kind === 'day'" class="day t-section-title" aria-hidden="true">
            {{ row.label }}
          </li>
          <li
            v-else-if="row.kind === 'version'"
            class="node version"
            :class="{ on: picked === row.v.key }"
            :data-version="row.v.key"
            data-testid="version"
          >
            <span
              class="bead"
              :class="{
                star: named(row.v),
                cloud: row.v.cloud,
                auto: !named(row.v) && !row.v.cloud,
              }"
              aria-hidden="true"
            >
              <Star v-if="named(row.v)" :size="13" :stroke-width="1.8" fill="currentColor" />
              <Cloud v-else-if="row.v.cloud" :size="13" :stroke-width="1.8" />
            </span>
            <input
              v-if="row.v.snapshot && renaming === row.v.snapshot.path"
              ref="renameEl"
              class="shiro-input rename"
              :value="row.v.snapshot.name ?? ''"
              :placeholder="when(row.v.at)"
              :aria-label="t('write.snapshotRename', { when: when(row.v.at) })"
              data-testid="version-rename-field"
              @keydown.enter.prevent="
                rename(row.v.snapshot!, ($event.target as HTMLInputElement).value)
              "
              @keydown.escape.stop="cancelRename(row.v.snapshot!)"
              @blur="rename(row.v.snapshot!, ($event.target as HTMLInputElement).value)"
            />
            <button
              v-else
              type="button"
              class="pick"
              :aria-pressed="picked === row.v.key"
              :aria-label="t('versions.show', { label: row.v.label })"
              @click="$event.detail < 2 && pick(row.v)"
              @dblclick="mayRename(row.v) && startRename(row.v.snapshot!)"
              @keydown.f2.prevent="mayRename(row.v) && startRename(row.v.snapshot!)"
            >
              <span class="name" :class="{ strong: named(row.v) }">{{ row.v.label }}</span>
              <span class="sub">{{ row.v.sub }}</span>
            </button>
            <time class="time" :datetime="row.v.at" :title="exact(row.v.at)">{{
              clock(row.v.at)
            }}</time>
            <div v-if="picked === row.v.key" class="acts">
              <button
                v-if="canEdit"
                type="button"
                class="shiro-button small primary"
                data-testid="version-restore"
                @click="restore(row.v)"
              >
                {{ t('versions.restore') }}
              </button>
              <button
                type="button"
                class="shiro-button small"
                data-testid="version-compare"
                @click="compare(row.v)"
              >
                <Columns2 :size="14" :stroke-width="1.8" aria-hidden="true" />
                {{ t('versions.compare') }}
              </button>
              <DropdownMenuRoot v-if="row.v.snapshot && canEdit">
                <DropdownMenuTrigger
                  class="shiro-button small more"
                  :aria-label="t('versions.more', { label: row.v.label })"
                >
                  <MoreHorizontal :size="15" :stroke-width="1.8" aria-hidden="true" />
                </DropdownMenuTrigger>
                <DropdownMenuPortal>
                  <DropdownMenuContent class="shiro-menu" align="end" :side-offset="4">
                    <MenuRow
                      :icon="row.v.snapshot.pinned ? PinOff : Pin"
                      :label="
                        row.v.snapshot.pinned ? t('write.snapshotUnpin') : t('write.snapshotPin')
                      "
                      @select="pin(row.v.snapshot!)"
                    />
                    <MenuRow
                      :icon="Pencil"
                      :label="t('write.snapshotRenameShort')"
                      hint="F2"
                      data-testid="version-rename"
                      @select="startRename(row.v.snapshot!)"
                    />
                    <MenuRow
                      :icon="Trash2"
                      :label="
                        deleting === row.v.snapshot.path
                          ? t('write.snapshotDeleteSure')
                          : t('write.snapshotDelete')
                      "
                      danger
                      @select="
                        (e: Event) => {
                          e.preventDefault()
                          remove(row.v.snapshot!)
                        }
                      "
                    />
                  </DropdownMenuContent>
                </DropdownMenuPortal>
              </DropdownMenuRoot>
            </div>
          </li>
          <li v-else class="run" data-testid="versions-run">
            <button
              type="button"
              class="run-head"
              :aria-expanded="isOpen(row.id)"
              @click="toggleRun(row.id)"
            >
              <ChevronRight
                class="chev"
                :class="{ open: isOpen(row.id) }"
                :size="14"
                :stroke-width="1.8"
                aria-hidden="true"
              />
              <span>{{ changesLabel(row.run) }}</span>
              <span
                v-if="wordsOf(row.run.entries)"
                :class="wordsOf(row.run.entries) > 0 ? 'plus' : 'minus'"
                >{{ h.words(row.run.entries) }}</span
              >
            </button>
            <ul v-if="isOpen(row.id)" class="changes">
              <li
                v-for="c in row.run.changes"
                :key="c.id"
                class="change"
                :class="{ open: opened === c.id, undone: !!c.entries[0]!.undoneBy }"
                data-testid="history-entry"
              >
                <component
                  :is="h.icon(c.entries[0]!)"
                  class="ico"
                  :size="14"
                  :stroke-width="1.8"
                  aria-hidden="true"
                />
                <div class="text">
                  <button
                    type="button"
                    class="what"
                    :aria-expanded="opened === c.id"
                    :title="t('history.details')"
                    @click="toggle(c)"
                  >
                    <span class="w">{{ whatOf(c) }}</span>
                    <span
                      v-if="isText(c.entries[0]!) && wordsOf(c.entries)"
                      :class="wordsOf(c.entries) > 0 ? 'plus' : 'minus'"
                      >{{ h.words(c.entries) }}</span
                    >
                    <span v-if="extraOf(c)" class="m">{{ extraOf(c) }}</span>
                    <span v-if="c.entries.length > 1 && !isText(c.entries[0]!)" class="f"
                      >×{{ c.entries.length }}</span
                    >
                  </button>
                  <p v-if="byWhom(c.entries[0]!) || c.entries[0]!.undoneBy" class="sub">
                    <span v-if="byWhom(c.entries[0]!)">{{ byWhom(c.entries[0]!) }}</span>
                    <span v-if="c.entries[0]!.undoneBy" class="tag">{{ t('history.undone') }}</span>
                  </p>
                  <div v-if="opened === c.id" class="details">
                    <template v-for="e in c.entries" :key="e.id">
                      <div v-for="(op, i) in e.ops" :key="`${e.id}${i}`" class="op">
                        <p v-if="!scene || e.ops.length > 1" class="op-title">
                          <button
                            v-if="exists(op.node) && op.kind !== 'arrange'"
                            type="button"
                            class="link"
                            :aria-label="t('history.open', { title: op.title })"
                            @click="emit('open', op.node)"
                          >
                            {{ op.title }}
                          </button>
                          <span v-else>{{ op.title }}</span>
                          <span v-if="e.ops.length > 1" class="op-what">{{
                            h.describeOp(op)
                          }}</span>
                        </p>
                        <template v-if="op.kind === 'text'">
                          <p v-if="h.previews.value.get(op) === null" class="hint">
                            {{ t('history.noPreview') }}
                          </p>
                          <p
                            v-for="(b, j) in (h.previews.value.get(op) ?? []).slice(0, 4)"
                            :key="j"
                            class="diff"
                          >
                            <template v-if="b.kind === 'changed'">
                              <template v-for="(p, k) in b.parts" :key="k">
                                <span v-if="p.kind === 'same'">{{
                                  h.around(
                                    p.text,
                                    k === 0
                                      ? 'before'
                                      : k === b.parts.length - 1
                                        ? 'after'
                                        : 'both',
                                  )
                                }}</span>
                                <template v-else
                                  ><del v-if="p.hunk.del">{{ p.hunk.del }}</del
                                  ><ins v-if="p.hunk.add">{{ p.hunk.add }}</ins></template
                                >
                              </template>
                            </template>
                          </p>
                        </template>
                        <p v-for="(line, j) in h.opLine(op)" :key="`m${j}`" class="hint">
                          {{ line }}
                        </p>
                      </div>
                    </template>
                  </div>
                </div>
                <time class="time" :datetime="c.at" :title="exact(c.at)">{{ clock(c.at) }}</time>
              </li>
            </ul>
          </li>
        </template>
      </ol>
      <p v-if="!timeline.length" class="empty">{{ t('versions.empty') }}</p>
      <p v-if="limited" class="plan-line" data-testid="versions-plan-line">
        {{ t(shop.offersPlans ? 'versions.freeWindow' : 'versions.freeWindowStore') }}
        <button v-if="shop.offersPlans" type="button" class="plan-link" @click="seePlans">
          {{ t('versions.seePlans') }}
        </button>
      </p>
    </template>

    <template v-else>
      <p class="lede">{{ outline ? t('versions.outlineLede') : t('versions.bookLede') }}</p>
      <div
        class="shiro-segmented small filters"
        role="radiogroup"
        :aria-label="t('history.filter.label')"
      >
        <button
          v-for="f in filters"
          :key="f"
          type="button"
          role="radio"
          :aria-checked="h.filter.value === f"
          :class="{ on: h.filter.value === f }"
          @click="h.filter.value = f"
        >
          {{ t(`history.filter.${f}`) }}
        </button>
      </div>

      <p class="said" role="status">{{ h.said.value }}</p>

      <ul class="list">
        <template v-for="day in days" :key="day.key">
          <li class="day t-section-title" aria-hidden="true">{{ day.label }}</li>
          <template v-for="it in day.items" :key="it.kind === 'change' ? it.g.id : it.at">
            <li
              v-if="it.kind === 'change'"
              class="row change"
              :class="{ undone: !!undoneOf(it.g), open: opened === it.g.id }"
              data-testid="history-entry"
            >
              <span class="time"
                ><time :datetime="it.g.at" :title="exact(it.g.at)">{{ clock(it.g.at) }}</time></span
              >
              <component
                :is="h.icon(first(it.g))"
                class="ico"
                :size="14"
                :stroke-width="1.8"
                aria-hidden="true"
              />
              <div class="text">
                <button
                  type="button"
                  class="what"
                  :aria-expanded="opened === it.g.id"
                  :title="t('history.details')"
                  @click="toggle(it.g)"
                >
                  {{ h.describe(first(it.g)) }}
                </button>
                <p class="sub">
                  <span>{{ h.who(first(it.g)) }}</span>
                  <span v-if="it.g.entries.length > 1">{{
                    t('versions.times', { n: it.g.entries.length }, it.g.entries.length)
                  }}</span>
                  <span v-if="h.words(it.g.entries)">{{ h.words(it.g.entries) }}</span>
                  <span v-if="h.count(first(it.g))">{{ h.count(first(it.g)) }}</span>
                  <span v-if="undoneOf(it.g)" class="tag">{{ t('history.undone') }}</span>
                </p>
                <div v-if="opened === it.g.id" class="details">
                  <template v-for="e in it.g.entries" :key="e.id">
                    <div v-for="(op, i) in e.ops" :key="`${e.id}${i}`" class="op">
                      <p v-if="!scene || e.ops.length > 1" class="op-title">
                        <button
                          v-if="exists(op.node) && op.kind !== 'arrange'"
                          type="button"
                          class="link"
                          :aria-label="t('history.open', { title: op.title })"
                          @click="emit('open', op.node)"
                        >
                          {{ op.title }}
                        </button>
                        <span v-else>{{ op.title }}</span>
                        <span v-if="e.ops.length > 1" class="op-what">{{ h.describeOp(op) }}</span>
                      </p>
                      <template v-if="op.kind === 'text'">
                        <p v-if="h.previews.value.get(op) === null" class="hint">
                          {{ t('history.noPreview') }}
                        </p>
                        <p
                          v-for="(b, j) in (h.previews.value.get(op) ?? []).slice(0, 4)"
                          :key="j"
                          class="diff"
                        >
                          <template v-if="b.kind === 'changed'">
                            <template v-for="(p, k) in b.parts" :key="k">
                              <span v-if="p.kind === 'same'">{{
                                h.around(
                                  p.text,
                                  k === 0 ? 'before' : k === b.parts.length - 1 ? 'after' : 'both',
                                )
                              }}</span>
                              <template v-else
                                ><del v-if="p.hunk.del">{{ p.hunk.del }}</del
                                ><ins v-if="p.hunk.add">{{ p.hunk.add }}</ins></template
                              >
                            </template>
                          </template>
                        </p>
                      </template>
                      <p v-for="(line, j) in h.opLine(op)" :key="`m${j}`" class="hint">
                        {{ line }}
                      </p>
                    </div>
                  </template>
                </div>
              </div>
              <template v-if="role.full.value">
                <button
                  v-if="undoneOf(it.g)"
                  type="button"
                  class="shiro-button small"
                  :disabled="h.busy.value || !h.byId.value.get(undoneOf(it.g)!)"
                  :aria-label="t('history.redoLabel', { what: h.describe(first(it.g)) })"
                  @click="redo(it.g)"
                >
                  {{ t('history.redo') }}
                </button>
                <button
                  v-else
                  type="button"
                  class="shiro-button small"
                  :disabled="h.busy.value"
                  :aria-label="t('history.undoLabel', { what: h.describe(first(it.g)) })"
                  data-testid="history-undo"
                  @click="h.undo(it.g.entries)"
                >
                  {{ t('history.undo') }}
                </button>
              </template>
            </li>
          </template>
        </template>
      </ul>
      <p v-if="!days.length" class="empty">
        {{
          h.filter.value !== 'all'
            ? t('history.emptyFiltered')
            : outline
              ? t('versions.outlineEmpty')
              : t('history.empty')
        }}
      </p>
      <p v-if="limited" class="plan-line" data-testid="versions-plan-line">
        {{ t(shop.offersPlans ? 'versions.freeWindow' : 'versions.freeWindowStore') }}
        <button v-if="shop.offersPlans" type="button" class="plan-link" @click="seePlans">
          {{ t('versions.seePlans') }}
        </button>
      </p>
      <ProjectSnapshots v-if="!outline" />
    </template>
  </div>
</template>

<style scoped>
.versions {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  padding: 2px var(--space-4) var(--space-5);
}
.top {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--space-2);
}
.lede {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.filters {
  align-self: flex-start;
  flex-wrap: nowrap;
  max-width: 100%;
}
.filters button {
  white-space: nowrap;
  padding-inline: 9px;
}
.said {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.said:empty {
  display: none;
}
.list {
  margin: 0 calc(-1 * var(--space-2));
  padding: 0;
  list-style: none;
}
.day {
  margin: var(--space-4) var(--space-2) var(--space-1);
}
.row {
  border-radius: var(--radius-card);
}
.row.on {
  background: var(--sheet-sunken);
}
.pick {
  display: grid;
  grid-template-columns: 64px 1fr;
  gap: 0 var(--space-2);
  width: 100%;
  padding: 8px var(--space-2);
  border: 0;
  border-radius: var(--radius-card);
  background: none;
  color: var(--ink);
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.pick:hover {
  background: var(--sheet-sunken);
}
.pick:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: -2px;
}
.time {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
  font-variant-numeric: tabular-nums;
  padding-top: 1px;
}
.text {
  min-width: 0;
  display: flex;
  flex-direction: column;
}
.name {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font: var(--type-ui-body);
  overflow-wrap: anywhere;
}
.name.strong,
.now .name {
  font: var(--type-ui-body-strong);
}
.star {
  flex: none;
  color: var(--label-ochre);
}
.ico {
  flex: none;
  color: var(--ink-faint);
}
.sub {
  display: flex;
  flex-wrap: wrap;
  gap: 2px var(--space-2);
  margin: 2px 0 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.acts {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  padding: 0 var(--space-2) 10px calc(64px + var(--space-2) * 2);
}
.small {
  height: 28px;
  padding: 0 10px;
  font-size: 13px;
  gap: 6px;
}
.more {
  width: 28px;
  padding: 0;
  justify-content: center;
}
.rename {
  width: calc(100% - var(--space-4));
  margin: 6px var(--space-2);
}
.change {
  display: grid;
  grid-template-columns: 64px 16px 1fr auto;
  align-items: start;
  gap: 0 var(--space-2);
  padding: 8px var(--space-2);
}
.change .ico {
  margin-top: 3px;
}
.what {
  display: block;
  width: 100%;
  padding: 0;
  border: 0;
  background: none;
  color: var(--ink);
  font: var(--type-ui-body);
  text-align: left;
  cursor: pointer;
  overflow-wrap: anywhere;
}
.what:hover {
  text-decoration: underline;
  text-underline-offset: 3px;
}
.undone .what {
  color: var(--ink-muted);
  text-decoration: line-through;
}
.tag {
  padding: 0 6px;
  border-radius: var(--radius-pill);
  background: var(--sheet-sunken);
}
.details {
  margin-top: var(--space-2);
}
.op + .op {
  margin-top: var(--space-2);
}
.op-title {
  display: flex;
  flex-wrap: wrap;
  gap: 2px var(--space-2);
  margin: 0;
  font: var(--type-ui-body);
  font-weight: 500;
}
.op-what {
  font-weight: 400;
  color: var(--ink-muted);
}
.link {
  padding: 0;
  border: 0;
  background: none;
  color: var(--ink);
  font: inherit;
  text-align: left;
  text-decoration: underline;
  text-underline-offset: 3px;
  cursor: pointer;
}
.hint {
  margin: 2px 0 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.diff {
  margin: 4px 0 0;
  padding: 6px 8px;
  border-radius: var(--radius-card);
  background: var(--sheet-sunken);
  font: 400 13px/19px var(--font-serif);
  color: var(--ink-muted);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
del,
ins {
  border-radius: 2px;
}
del {
  background: var(--vermilion-soft);
  color: var(--vermilion-text);
  text-decoration: line-through;
}
ins {
  background: var(--ai-soft);
  color: var(--ai);
  text-decoration: underline;
  text-underline-offset: 4px;
}
.empty {
  margin: var(--space-3) 0 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
/* A free account's cloud book: one quiet line under the list, never a dialog. */
.plan-line {
  margin: var(--space-2) 0 0;
  padding-top: var(--space-2);
  border-top: 1px solid var(--line);
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.plan-link {
  margin-left: var(--space-1);
  padding: 0;
  border: 0;
  background: none;
  color: var(--ink);
  font: inherit;
  text-decoration: underline;
  text-decoration-color: var(--line-strong);
  text-underline-offset: 3px;
  cursor: pointer;
}
.plan-link:hover {
  text-decoration-color: currentColor;
}
/* The scene's thread: Now and the versions are beads on a hairline, the changes between them fold
   under one line. Times sit at the end of each row. */
.thread {
  position: relative;
  margin: 0 calc(-1 * var(--space-2)) 0 0;
  padding: 0;
  list-style: none;
}
.thread::before {
  content: '';
  position: absolute;
  left: 7px;
  top: 16px;
  bottom: 12px;
  width: 1px;
  background: var(--line);
}
.thread .day {
  margin: var(--space-4) 0 var(--space-1) 24px;
}
.node {
  position: relative;
  display: grid;
  grid-template-columns: 16px 1fr auto;
  align-items: start;
  gap: 0 var(--space-2);
  padding: 2px var(--space-2) 2px 0;
  border-radius: var(--radius-card);
}
.node .pick {
  display: flex;
  flex-direction: column;
  padding: 6px 0;
  margin: 0 calc(-1 * var(--space-2));
  padding-inline: var(--space-2);
  width: calc(100% + var(--space-2) * 2);
}
.node .pick:hover {
  background: none;
}
.node:has(.pick:hover) {
  background: var(--sheet-sunken);
}
.node .time {
  padding-top: 7px;
}
.node .acts {
  grid-column: 2 / 4;
  padding: 2px 0 10px;
}
.node .rename,
.name-field {
  width: 100%;
  margin: 4px 0;
}
.name-field {
  grid-column: 2 / 4;
}
.name-btn {
  align-self: center;
  color: var(--ink-muted);
}
.bead {
  position: relative;
  z-index: 1;
  justify-self: center;
  margin-top: 11px;
  width: 9px;
  height: 9px;
  border-radius: 50%;
  background: var(--sheet);
  box-shadow: 0 0 0 1.5px var(--ink-faint);
}
.bead.now {
  background: var(--ink);
  box-shadow:
    0 0 0 3px var(--sheet),
    0 0 0 4px var(--ink);
}
.bead.auto {
  width: 7px;
  height: 7px;
  margin-top: 12px;
}
.bead.star,
.bead.cloud {
  display: grid;
  place-items: center;
  width: 16px;
  height: 16px;
  margin-top: 8px;
  box-shadow: none;
  color: var(--label-ochre);
}
.bead.cloud {
  color: var(--ink-faint);
}
.now .name {
  font: var(--type-ui-body-strong);
}
.version .name:not(.strong) {
  color: var(--ink);
}
.run {
  position: relative;
}
.run-head {
  display: grid;
  grid-template-columns: 16px auto auto 1fr;
  align-items: center;
  gap: 0 var(--space-2);
  width: 100%;
  padding: 4px 0;
  border: 0;
  background: none;
  color: var(--ink-muted);
  font: var(--type-ui-meta);
  text-align: left;
  cursor: pointer;
}
.run-head:hover {
  color: var(--ink);
}
.run-head:focus-visible,
.what:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
  border-radius: 4px;
}
.chev {
  position: relative;
  z-index: 1;
  justify-self: center;
  background: var(--sheet);
  color: var(--ink-faint);
  transition: transform 0.15s ease;
}
.chev.open {
  transform: rotate(90deg);
}
.plus {
  color: var(--label-moss);
}
.minus {
  color: var(--vermilion-text);
}
.changes {
  margin: 0 0 var(--space-1) 24px;
  padding: 0;
  list-style: none;
}
.changes .change {
  grid-template-columns: 16px 1fr auto;
  padding: 6px var(--space-2) 6px 6px;
  margin-left: -6px;
  border-radius: var(--radius-card);
}
.changes .change.open {
  background: var(--sheet-sunken);
}
.changes .what {
  display: flex;
  flex-wrap: wrap;
  gap: 0 6px;
}
.changes .what:hover .w {
  text-decoration: underline;
  text-underline-offset: 3px;
}
.changes .what:hover {
  text-decoration: none;
}
.changes .m {
  color: var(--ink-muted);
}
.changes .f {
  color: var(--ink-faint);
}
.changes .diff {
  background: var(--sheet);
}
@media (prefers-reduced-motion: reduce) {
  .chev {
    transition: none;
  }
}
</style>
