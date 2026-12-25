<script setup lang="ts">
import type { ProjectSummary } from '@shiro/core'
import {
  Archive,
  ChevronDown,
  CloudDownload,
  CloudUpload,
  Copy,
  Download,
  LibraryBig,
  LogOut,
  Plus,
  Trash2,
  X,
} from 'lucide-vue-next'
import {
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuPortal,
  DropdownMenuRoot,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from 'reka-ui'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { useOpenSettings, type SettingsPlace } from '../../composables/useOpenSettings'
import { useBackend } from '../../backend/types'
import { download } from '../../compile'
import { projectsZip } from '../../compile/projects-zip'
import { useAccountStore } from '../../stores/account'
import { useWorkspaceStore } from '../../stores/workspace'
import ConfirmDialog from '../base/ConfirmDialog.vue'
import JoinSeriesDialog, { type HomeSeries } from './JoinSeriesDialog.vue'

// Home, Projects, while selecting: a bar that stays at the foot of the window under the covers, on
// one line: Done (the cross) and how many are selected (and how many of them the filter hides, which
// nothing here reaches), Select all, then what can be done to all of
// them at once, and Remove at the end. Only what applies to the selection shows, and the action that
// fits it best is filled: Series for two books or more that can make one, Export for one whole series.
// - Series opens a menu: make the selected books (local, standalone) books 1, 2, 3 of a new series,
//   in the order they were clicked, or put them at the end of a series on Home. Both review what the
//   Worlds have in common first (JoinSeriesDialog).
// - Duplicate copies each whole, beside its original, without the per-part dialog.
// - Export saves every selected project as a Markdown folder in one zip, a series' books inside the
//   series' folder with its shared World.
// - More: Back up (where backups are made) copies each local project into the backup folder now;
//   Move to cloud (local books outside a series, once signed in) moves each as Publish, Storage does.
// - Remove takes each off the list as its own menu would (a folder is forgotten and stays on disk, a
//   cloud project goes to Recently deleted, a shared one is left), and asks first.
// While one runs, the count says how far it is; then a line above the bar says how it went, and
// the selection stays, so a backup or an export can be followed by Remove.
const props = defineProps<{
  selected: ProjectSummary[]
  all: boolean
  /** How many selected projects the filter hides: they stay selected, out of reach of the actions. */
  hidden?: number
  /** The selection in click order, for the series actions. */
  pickedOrder?: ProjectSummary[]
  /** The series on Home, for Add to a series. */
  series?: HomeSeries[]
}>()
const emit = defineEmits<{ all: []; done: [] }>()
const { t, n } = useI18n()
const backend = useBackend()
const workspace = useWorkspaceStore()
const account = useAccountStore()
const router = useRouter()

type Work = 'duplicate' | 'move' | 'backup' | 'export' | 'join'
/** What is running, and how far it is. */
const work = ref<{ kind: Work; done: number; n: number } | null>(null)
/** How the last action went. */
/** The line after an action, and where in Settings what failed is explained. */
const note = ref<{ text: string; error?: boolean; fix?: SettingsPlace } | null>(null)
const openSettings = useOpenSettings()
async function track(kind: Work, total: number, job: (step: (d: number) => void) => Promise<void>) {
  work.value = { kind, done: 0, n: total }
  note.value = null
  try {
    await job((d) => work.value && (work.value.done = d))
  } finally {
    work.value = null
  }
}
/** The line after an action: how many it did, or how many it could not do. */
function report(done: number, failed: number, ok: string, ko: string, fix?: SettingsPlace) {
  note.value = failed
    ? { text: t(ko, { n: n(failed, 'count') }, failed), error: true, ...(fix ? { fix } : {}) }
    : { text: t(ok, { n: n(done, 'count') }, done) }
}

const local = computed(() => props.selected.filter((p) => p.storage === 'local'))
/** Cloud projects have no series yet, so a book in one stays on this computer. */
const movable = computed(() => local.value.filter((p) => !p.series))
const inSeries = computed(() => local.value.length - movable.value.length)
const canMove = computed(() => !!backend.cloud && movable.value.length > 0)
const canBackup = computed(() => !!backend.backups && local.value.length > 0)

async function duplicate() {
  const ids = props.selected.map((p) => p.id)
  await track('duplicate', ids.length, async (step) => {
    const title = (p: ProjectSummary) => t('home.menu.copyTitle', { title: p.title })
    const failed = await workspace.duplicateMany(ids, title, step).catch(() => ids)
    report(
      ids.length - failed.length,
      failed.length,
      'home.select.duplicated',
      'home.select.duplicateFailed',
    )
  })
}

async function backup() {
  const backups = backend.backups
  const ids = local.value.map((p) => p.id)
  if (!backups) return
  await track('backup', ids.length, async (step) => {
    let failed = 0
    for (const [i, id] of ids.entries()) {
      try {
        // The status keeps a failure only while it is newer than the last copy.
        if ((await backups.now(id)).status[id]?.error) failed++
      } catch {
        failed++
      }
      step(i + 1)
    }
    report(ids.length - failed, failed, 'home.select.backedUp', 'home.select.backupFailed', {
      section: 'backups',
    })
  })
}

const safe = (s: string) => s.replace(/[\\/:*?"<>|]/g, ' ').trim() || 'Book'
async function exportZip() {
  const list = props.selected
  await track('export', list.length, async (step) => {
    try {
      const data = await projectsZip(backend, list, step)
      const name =
        list.length === 1
          ? `${safe(list[0]!.title)}.zip`
          : `${t('home.select.zipName', { n: list.length })}.zip`
      if (backend.saveFile) {
        if ((await backend.saveFile(name, data)) === null) return
      } else download(name, data, 'application/zip')
      report(list.length, 0, 'home.select.exported', '')
    } catch {
      note.value = { text: t('home.select.exportFailed'), error: true }
    }
  })
}

/**
 * Make a series, Add to a series: standalone books of the writer's own, all on this computer or
 * all on Shiro Cloud (docs/series/cloud.md 3); encrypted books join no series yet.
 */
const canJoin = computed(() => !!backend.joinSeries && !!backend.startSeries)
const joinStorage = computed(() => props.selected[0]?.storage ?? 'local')
const joinBlocked = computed(() => {
  if (props.selected.some((p) => p.storage !== joinStorage.value))
    return t('home.select.join.mixed')
  if (props.selected.some((p) => p.e2e)) return t('home.select.join.encrypted')
  if (props.selected.some((p) => p.sharedBy !== undefined)) return t('home.select.join.shared')
  if (props.selected.some((p) => p.series)) return t('home.select.join.inSeries')
  return ''
})
/** Two books or more that can make a series: Series is the action that fits. */
const joinFits = computed(() => canJoin.value && !joinBlocked.value && props.selected.length >= 2)
/** Where Add to a series would number the selected books in each series on Home. */
const addTargets = computed(() =>
  (props.series ?? [])
    .filter((s) => (s.storage ?? 'local') === joinStorage.value)
    .map((s) => ({
      ...s,
      from: s.books + 1,
      to: s.books + props.selected.length,
    })),
)
/** The selection is one whole series and nothing else: Export is the action that fits. */
const wholeSeries = computed(() => {
  const first = props.selected[0]?.series
  return (
    !!first &&
    props.selected.every((p) => p.series?.name === first.name) &&
    props.selected.length === first.total
  )
})
/**
 * A whole series moves as one (docs/series/cloud.md 3): to Shiro Cloud with its World, or back
 * to a series folder on this computer.
 */
const seriesWhere = computed(() => (wholeSeries.value ? props.selected[0]!.storage : null))
const canSeriesUp = computed(() => !!backend.cloud && seriesWhere.value === 'local')
const canSeriesDown = computed(
  () =>
    !backend.cloudOnly &&
    !!backend.startSeries &&
    seriesWhere.value === 'cloud' &&
    props.selected.every((p) => p.sharedBy === undefined && !p.e2e),
)
const seriesName = computed(() => props.selected[0]?.series?.name ?? '')
async function seriesUp() {
  if (!account.account)
    return void router.push({ name: 'settings', params: { section: 'profile' } })
  await track('move', props.selected.length, async (step) => {
    try {
      await account.moveSeriesToCloud(props.selected[0]!.id, step)
      note.value = { text: t('home.select.seriesMoved', { name: seriesName.value }) }
    } catch {
      note.value = {
        text: t('home.select.seriesMoveFailed', { name: seriesName.value }),
        error: true,
      }
    }
  })
}
const confirmingDown = ref(false)
async function seriesDown() {
  const name = seriesName.value
  await track('move', props.selected.length, async (step) => {
    try {
      await account.moveSeriesToDevice(props.selected[0]!.id, step)
      note.value = { text: t('home.select.seriesMoved', { name }) }
    } catch {
      note.value = { text: t('home.select.seriesMoveFailed', { name }), error: true }
    } finally {
      confirmingDown.value = false
    }
  })
}
const canMore = computed(
  () => canBackup.value || canMove.value || canSeriesUp.value || canSeriesDown.value,
)
const joining = ref<{ mode: 'make' | 'add'; start?: string } | null>(null)
const joinOpen = computed({
  get: () => !!joining.value,
  set: (on: boolean) => {
    if (!on) joining.value = null
  },
})
const joinBooks = computed(() =>
  (props.pickedOrder ?? props.selected).filter((p) => props.selected.some((x) => x.id === p.id)),
)
function joined(done: number, failed: string[]) {
  report(done, failed.length, 'home.select.join.joined', 'home.select.join.failed')
}

/** Move to cloud: asks first, saying what stays behind. */
const confirmingMove = ref(false)
const moveFailed = ref(0)
function askMove() {
  if (!account.account)
    return void router.push({ name: 'settings', params: { section: 'profile' } })
  moveFailed.value = 0
  confirmingMove.value = true
}
const oneMove = computed(() => (movable.value.length === 1 ? movable.value[0] : undefined))
const moveNames = computed(() => movable.value.slice(0, NAMES).map((p) => p.title))
const moveMore = computed(() => Math.max(0, movable.value.length - NAMES))
async function move() {
  const ids = movable.value.map((p) => p.id)
  moveFailed.value = 0
  await track('move', ids.length, async (step) => {
    const failed = await account.moveManyToCloud(ids, step).catch(() => ids)
    if (failed.length) moveFailed.value = failed.length
    else {
      confirmingMove.value = false
      report(ids.length, 0, 'home.select.moved', '')
    }
  })
}

const NAMES = 5
type Removal = 'remove' | 'delete' | 'leave'
const KINDS: Removal[] = ['remove', 'delete', 'leave']
const removal = (p: ProjectSummary): Removal =>
  p.storage === 'local' ? 'remove' : p.sharedBy !== undefined ? 'leave' : 'delete'
/** A folder can be forgotten only where the backend can (the desktop app). */
const removable = computed(() =>
  props.selected.filter((p) => removal(p) !== 'remove' || !!backend.forget),
)
const counts = computed(() => {
  const c = { remove: 0, delete: 0, leave: 0 }
  for (const p of removable.value) c[removal(p)]++
  return c
})
const kind = computed<Removal | 'mixed'>(() => {
  const present = KINDS.filter((k) => counts.value[k])
  return present.length === 1 ? present[0]! : 'mixed'
})
const one = computed(() => (removable.value.length === 1 ? removable.value[0] : undefined))
const action = computed(() =>
  one.value ? t(`home.menu.${kind.value}`) : t(`home.select.actions.${kind.value}`),
)
const title = computed(() =>
  one.value
    ? t(`home.menu.${kind.value}Title`, { title: one.value.title })
    : t(`home.select.titles.${kind.value}`, { n: n(removable.value.length, 'count') }),
)
/** What happens to each kind; the folder line only where folders are (the desktop app). */
const lines = computed(() => {
  const shows = (k: Removal) =>
    counts.value[k] > 0 && (k !== 'remove' || backend.kind === 'desktop')
  if (one.value) return shows(kind.value as Removal) ? [t(`home.menu.${kind.value}Hint`)] : []
  return KINDS.filter(shows).map((k) =>
    t(`home.select.lines.${k}`, { n: n(counts.value[k], 'count') }, counts.value[k]),
  )
})
const busyAny = computed(() => busy.value || !!work.value)
const names = computed(() => removable.value.slice(0, NAMES).map((p) => p.title))
const more = computed(() => Math.max(0, removable.value.length - NAMES))

const confirming = ref(false)
const busy = ref(false)
/** How many could not be removed the last time: they stay selected, to try again. */
const failed = ref(0)
function ask() {
  failed.value = 0
  confirming.value = true
}
async function remove() {
  busy.value = true
  failed.value = 0
  const ids = removable.value.map((p) => p.id)
  let left: string[]
  try {
    left = await workspace.removeMany(ids)
  } catch {
    left = ids
  } finally {
    busy.value = false
  }
  if (left.length) failed.value = left.length
  else {
    confirming.value = false
    emit('done')
  }
}
</script>

<template>
  <div class="foot">
    <p
      v-if="note"
      class="note"
      :class="{ err: note.error }"
      role="status"
      data-testid="selection-note"
    >
      {{ note.text }}
      <button v-if="note.fix" type="button" class="act" @click="openSettings(note.fix)">
        {{ t('settings.openPage', { page: t(`settings.sections.${note.fix.section}`) }) }}
      </button>
    </p>
    <div class="bar" role="group" :aria-label="t('home.select.bar')" data-testid="selection-bar">
      <button
        type="button"
        class="shiro-button quiet small icon"
        :aria-label="t('home.select.done')"
        :title="t('home.select.done')"
        :disabled="!!work"
        data-testid="selection-done"
        @click="emit('done')"
      >
        <X :size="16" :stroke-width="1.8" aria-hidden="true" />
      </button>
      <span class="count" aria-live="polite">{{
        work
          ? t(`home.select.progress.${work.kind}`, {
              done: n(work.done, 'count'),
              n: n(work.n, 'count'),
            })
          : t('home.select.count', { n: n(selected.length, 'count') }, selected.length)
      }}</span>
      <span v-if="hidden && !work" class="unseen" data-testid="selection-hidden">{{
        t('home.select.hidden', { n: n(hidden, 'count') }, hidden)
      }}</span>
      <button
        v-if="!all"
        type="button"
        class="shiro-button quiet small soft"
        :disabled="busyAny"
        @click="emit('all')"
      >
        {{ t('home.select.all') }}
      </button>
      <span class="rule" aria-hidden="true" />
      <DropdownMenuRoot v-if="canJoin && !joinBlocked && selected.length">
        <DropdownMenuTrigger
          class="shiro-button small"
          :class="joinFits ? 'primary' : 'quiet'"
          :disabled="busyAny"
          data-testid="series-selected"
        >
          <LibraryBig :size="15" :stroke-width="1.8" aria-hidden="true" />
          {{ t('home.select.join.series') }}
          <ChevronDown :size="14" :stroke-width="1.8" aria-hidden="true" class="chev" />
        </DropdownMenuTrigger>
        <DropdownMenuPortal>
          <DropdownMenuContent class="shiro-menu" side="top" align="start" :side-offset="8">
            <DropdownMenuItem
              class="shiro-menu-item with-icon"
              data-testid="make-series-selected"
              @select="joining = { mode: 'make' }"
            >
              <Plus :size="16" :stroke-width="1.8" aria-hidden="true" />
              <span class="shiro-menu-text">{{
                t('home.select.join.makeOf', { n: n(selected.length, 'count') }, selected.length)
              }}</span>
            </DropdownMenuItem>
            <template v-if="addTargets.length">
              <DropdownMenuSeparator class="shiro-menu-sep" />
              <DropdownMenuLabel class="shiro-menu-label">{{
                t('home.select.join.addTo')
              }}</DropdownMenuLabel>
              <DropdownMenuItem
                v-for="s in addTargets"
                :key="s.member"
                class="shiro-menu-item with-icon"
                :data-testid="`add-to-series-${s.name}`"
                @select="joining = { mode: 'add', start: s.member }"
              >
                <span class="shiro-menu-text">{{ s.name }}</span>
                <span class="shiro-menu-hint">{{
                  t('home.select.join.asBooks', { from: s.from, to: s.to }, selected.length)
                }}</span>
              </DropdownMenuItem>
            </template>
          </DropdownMenuContent>
        </DropdownMenuPortal>
      </DropdownMenuRoot>
      <button
        type="button"
        class="shiro-button quiet small"
        :title="t('home.select.duplicateHint')"
        :disabled="busyAny || !selected.length"
        data-testid="duplicate-selected"
        @click="duplicate"
      >
        <Copy :size="15" :stroke-width="1.8" aria-hidden="true" />
        {{ t('home.select.duplicate') }}
      </button>
      <button
        type="button"
        class="shiro-button small"
        :class="wholeSeries ? 'primary' : 'quiet'"
        :title="t('home.select.exportHint')"
        :disabled="busyAny || !selected.length"
        data-testid="export-selected"
        @click="exportZip"
      >
        <Download :size="15" :stroke-width="1.8" aria-hidden="true" />
        {{ t(wholeSeries ? 'home.select.exportSeries' : 'home.select.export') }}
      </button>
      <DropdownMenuRoot v-if="canMore">
        <DropdownMenuTrigger
          class="shiro-button quiet small"
          :disabled="busyAny"
          data-testid="more-selected"
        >
          {{ t('home.select.moreActions') }}
          <ChevronDown :size="14" :stroke-width="1.8" aria-hidden="true" class="chev" />
        </DropdownMenuTrigger>
        <DropdownMenuPortal>
          <DropdownMenuContent class="shiro-menu" side="top" align="start" :side-offset="8">
            <DropdownMenuItem
              v-if="canBackup"
              class="shiro-menu-item with-icon"
              :title="t('home.select.backupHint')"
              data-testid="backup-selected"
              @select="backup"
            >
              <Archive :size="16" :stroke-width="1.8" aria-hidden="true" />
              <span class="shiro-menu-text">{{ t('home.select.backup') }}</span>
            </DropdownMenuItem>
            <DropdownMenuItem
              v-if="canMove"
              class="shiro-menu-item with-icon"
              :title="t('home.select.moveHint')"
              :disabled="account.offlineMode"
              data-testid="move-selected"
              @select="askMove"
            >
              <CloudUpload :size="16" :stroke-width="1.8" aria-hidden="true" />
              <span class="shiro-menu-text">{{ t('home.select.move') }}</span>
            </DropdownMenuItem>
            <DropdownMenuItem
              v-if="canSeriesUp"
              class="shiro-menu-item with-icon"
              :title="t('home.select.seriesUpHint')"
              :disabled="account.offlineMode"
              data-testid="series-up-selected"
              @select="seriesUp"
            >
              <CloudUpload :size="16" :stroke-width="1.8" aria-hidden="true" />
              <span class="shiro-menu-text">{{ t('home.select.seriesUp') }}</span>
            </DropdownMenuItem>
            <DropdownMenuItem
              v-if="canSeriesDown"
              class="shiro-menu-item with-icon"
              :disabled="account.offlineMode"
              data-testid="series-down-selected"
              @select="confirmingDown = true"
            >
              <CloudDownload :size="16" :stroke-width="1.8" aria-hidden="true" />
              <span class="shiro-menu-text">{{ t('home.select.seriesDown') }}</span>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenuPortal>
      </DropdownMenuRoot>
      <span class="rule" aria-hidden="true" />
      <button
        type="button"
        class="shiro-button quiet small icon remove"
        :aria-label="action"
        :title="action"
        :disabled="busyAny || !removable.length"
        data-testid="remove-selected"
        @click="ask"
      >
        <LogOut v-if="kind === 'leave'" :size="16" :stroke-width="1.8" aria-hidden="true" />
        <Trash2 v-else :size="16" :stroke-width="1.8" aria-hidden="true" />
      </button>
    </div>
  </div>

  <DialogRoot v-model:open="confirming">
    <DialogPortal>
      <DialogOverlay class="shiro-overlay" />
      <DialogContent class="shiro-dialog">
        <DialogTitle class="shiro-dialog-title">{{ title }}</DialogTitle>
        <DialogDescription v-if="lines.length" as="div" class="shiro-dialog-text">
          <p v-for="l in lines" :key="l">{{ l }}</p>
        </DialogDescription>
        <ul v-if="!one" class="names">
          <li v-for="(name, i) in names" :key="i">{{ name }}</li>
          <li v-if="more" class="more">{{ t('home.select.more', { n: n(more, 'count') }) }}</li>
        </ul>
        <p v-if="failed" class="failed" role="alert">
          {{ t('home.select.failed', { n: n(failed, 'count') }, failed) }}
        </p>
        <div class="shiro-dialog-actions">
          <DialogClose class="shiro-button" type="button">{{ t('scene.cancel') }}</DialogClose>
          <button
            type="button"
            class="shiro-button danger"
            :disabled="busy || !removable.length"
            data-testid="confirm-remove-selected"
            @click="remove"
          >
            {{ action }}
          </button>
        </div>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>

  <JoinSeriesDialog
    v-if="joining"
    v-model:open="joinOpen"
    :mode="joining.mode"
    :start="joining.start"
    :books="joinBooks"
    :series="series ?? []"
    @done="joined"
  />

  <DialogRoot v-model:open="confirmingMove">
    <DialogPortal>
      <DialogOverlay class="shiro-overlay" />
      <DialogContent class="shiro-dialog">
        <DialogTitle class="shiro-dialog-title">{{
          oneMove
            ? t('home.select.moveTitleOne', { title: oneMove.title })
            : t('home.select.moveTitle', { n: n(movable.length, 'count') })
        }}</DialogTitle>
        <DialogDescription as="div" class="shiro-dialog-text">
          <p>{{ t('home.select.moveText', movable.length) }}</p>
          <p v-if="inSeries">
            {{ t('home.select.moveSeries', { n: n(inSeries, 'count') }, inSeries) }}
          </p>
        </DialogDescription>
        <ul v-if="!oneMove" class="names">
          <li v-for="(name, i) in moveNames" :key="i">{{ name }}</li>
          <li v-if="moveMore" class="more">
            {{ t('home.select.more', { n: n(moveMore, 'count') }) }}
          </li>
        </ul>
        <p v-if="moveFailed" class="failed" role="alert">
          {{ t('home.select.moveFailed', { n: n(moveFailed, 'count') }, moveFailed) }}
        </p>
        <div class="shiro-dialog-actions">
          <DialogClose class="shiro-button" type="button" :disabled="!!work">{{
            t('scene.cancel')
          }}</DialogClose>
          <button
            type="button"
            class="shiro-button primary"
            :disabled="!!work || !movable.length || account.offlineMode"
            data-testid="confirm-move-selected"
            @click="move"
          >
            {{
              work?.kind === 'move'
                ? t('home.select.progress.move', {
                    done: n(work.done, 'count'),
                    n: n(work.n, 'count'),
                  })
                : t('home.select.move')
            }}
          </button>
        </div>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
  <ConfirmDialog
    v-model:open="confirmingDown"
    :title="t('home.select.seriesDownTitle', { name: seriesName })"
    :message="t('home.select.seriesDownText')"
    :action="t('home.select.seriesDown')"
    :busy="!!work"
    stay
    @confirm="seriesDown"
  />
</template>

<style scoped>
/* Floats at the foot of the window while the projects are on screen, and sits under the last row
   once the list is scrolled to its end. */
.foot {
  position: sticky;
  bottom: var(--space-5);
  z-index: 2;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-2);
  margin-top: var(--space-6);
}
.note {
  max-width: 100%;
  margin: 0;
  padding: 6px var(--space-3);
  border-radius: var(--radius-pill);
  background: var(--sheet);
  box-shadow: var(--shadow-card);
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.note.err {
  color: var(--danger);
}
.note .act {
  margin-left: 6px;
  padding: 0;
  border: 0;
  background: none;
  color: var(--ink);
  font: inherit;
  font-weight: 600;
  text-decoration: underline;
  text-underline-offset: 2px;
  white-space: nowrap;
  cursor: pointer;
}
.bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 2px;
  justify-content: center;
  width: fit-content;
  max-width: 100%;
  padding: 6px;
  border-radius: var(--radius-pill);
  background: var(--sheet);
  box-shadow: var(--shadow-float);
}
.count {
  padding: 0 var(--space-2) 0 2px;
  font: var(--type-ui-body-strong);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.unseen {
  padding-right: var(--space-2);
  font: var(--type-ui-meta);
  color: var(--ink-muted);
  white-space: nowrap;
}
.rule {
  width: 1px;
  height: 18px;
  margin: 0 var(--space-1);
  background: var(--line);
}
/* Above the buttons' own padding beside an icon. */
.bar .shiro-button.icon {
  justify-content: center;
  width: 28px;
  padding: 0;
}
.soft {
  color: var(--ink-muted);
}
.chev {
  margin-left: -2px;
}
.remove {
  color: var(--danger);
}
/* On a phone the bar wraps onto a few rows: a card rather than a pill, centred. */
@media (max-width: 599px) {
  .bar {
    padding: var(--space-2) var(--space-3);
    border-radius: var(--radius-lg);
  }
  .rule {
    display: none;
  }
}
.shiro-button:disabled {
  opacity: 0.5;
}
.shiro-dialog-text p {
  margin: 0;
}
.shiro-dialog-text p + p {
  margin-top: var(--space-2);
}
.names {
  max-height: 160px;
  margin: var(--space-3) 0 0;
  padding: 0;
  overflow-y: auto;
  list-style: none;
  font: var(--type-ui-body-strong);
  color: var(--ink);
}
.names li {
  overflow: hidden;
  padding: 2px 0;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.names .more {
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.failed {
  margin: var(--space-3) 0 0;
  font: var(--type-ui-body);
  color: var(--danger);
}
</style>
