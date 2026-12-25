<script setup lang="ts">
import {
  deleteTrashed,
  emptyTrash,
  listTrash,
  restoreTrashed,
  trashDays,
  type TrashItem,
  type VaultFs,
} from '@shiro/core'
import { computed, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { sizeLabel } from '../../drop/limits'
import { useRelativeTime } from '../../composables/useRelativeTime'
import { useInboxStore } from '../../stores/inbox'
import { useWorkspaceStore } from '../../stores/workspace'
import ConfirmDialog from '../base/ConfirmDialog.vue'
import ShiroSelect from '../base/ShiroSelect.vue'
import { useNotebookName } from '../../composables/useNotebookName'

// Publish › Trash: what the book's trash holds (scenes, notes, entries with their files, Inbox
// items), newest first, each restored to where it was or deleted for good; Empty trash, and how
// long the trash keeps things before it empties itself (30 days unless the book says). Deleting
// frees the space on the disk, and in Shiro Cloud a day later. With a series' World, its trash
// shows here too.
const { t, locale } = useI18n()
const notebookName = useNotebookName()
const workspace = useWorkspaceStore()
const inbox = useInboxStore()
const relative = useRelativeTime()

type Shown = TrashItem & { fs: VaultFs; series: boolean }
const items = shallowRef<Shown[]>([])
const loading = ref(true)
const busy = ref(false)
const said = ref('')
const asking = ref<null | 'all' | Shown>(null)
const askingOpen = computed({
  get: () => asking.value !== null,
  set: (v: boolean) => {
    if (!v) asking.value = null
  },
})

/** The book's own file system, then the series' World's when it lives elsewhere. */
const places = computed(() => {
  void workspace.version
  const v = workspace.vault
  const w = workspace.world
  const out: { fs: VaultFs; series: boolean }[] = v ? [{ fs: v.fs, series: false }] : []
  if (w && v && w.fs !== v.fs) out.push({ fs: w.fs, series: true })
  return out
})

async function load() {
  loading.value = true
  const all: Shown[] = []
  for (const p of places.value)
    for (const i of await listTrash(p.fs).catch(() => [])) all.push({ ...i, ...p })
  items.value = all.sort((a, b) => b.at.localeCompare(a.at))
  loading.value = false
}
watch(places, () => void load(), { immediate: true })

const bytes = computed(() => items.value.reduce((n, i) => n + i.bytes, 0))
const size = (n: number) => sizeLabel(n, locale.value)
const where = (i: Shown) => {
  const dir = i.from.includes('/') ? i.from.slice(0, i.from.lastIndexOf('/')) : ''
  return dir.replace(/(^|\/)\d+ /g, '$1')
}

/** Puts it back where it was, and the lists that show it read again. */
async function restore(i: Shown) {
  if (busy.value) return
  busy.value = true
  try {
    const v = workspace.vault
    const w = workspace.world
    if (!i.series && v && (i.kind === 'scene' || i.kind === 'chapter' || i.kind === 'note')) {
      await v.untrash(i.path, i.from)
      workspace.touch()
    } else if (w && i.kind === 'entry' && w.fs === i.fs) {
      await w.untrash(i.path, i.from)
      workspace.touchWorld()
    } else {
      await restoreTrashed(i.fs, i)
      await w?.scan()
      workspace.touchWorld()
      if (i.kind === 'inbox') await inbox.load()
    }
    said.value = t('publish.trash.restored', { title: i.title })
  } finally {
    busy.value = false
    await load()
  }
}

async function confirmed() {
  const what = asking.value
  asking.value = null
  if (!what || busy.value) return
  busy.value = true
  try {
    if (what === 'all') {
      let n = 0
      let b = 0
      for (const p of places.value) {
        const r = await emptyTrash(p.fs)
        n += r.items
        b += r.bytes
      }
      said.value = t('publish.trash.emptied', { n, size: size(b) }, n)
    } else {
      await deleteTrashed(what.fs, what)
      said.value = t('publish.trash.deleted', { title: what.title, size: size(what.bytes) })
    }
  } finally {
    busy.value = false
    await load()
  }
}

/**
 * Only the owner empties the trash, deletes from it for good or shortens how long it keeps things:
 * a co-author's slip would take everyone's trashed work. Anyone may make it keep things longer.
 */
const owner = computed(() => workspace.current?.sharedBy === undefined)
const DAYS = [7, 30, 90, 0] as const
/** 0 keeps things until the trash is emptied by hand: the longest. */
const longer = (a: number, b: number) => (a === 0 ? Infinity : a) >= (b === 0 ? Infinity : b)
const dayChoices = computed(() => (owner.value ? DAYS : DAYS.filter((d) => longer(d, days.value))))
const days = computed(() => {
  void workspace.version
  return workspace.vault ? trashDays(workspace.vault.project) : 30
})
async function setDays(v: string) {
  const n = Number(v)
  if (!workspace.vault || !Number.isFinite(n)) return
  if (!owner.value && !longer(n, days.value)) return
  await workspace.vault.saveProject({ trashDays: n })
  workspace.touch()
}
</script>

<template>
  <section class="pub" :aria-label="t('publish.sections.trash')" data-testid="trash">
    <div class="shiro-islands">
      <section class="shiro-island">
        <div class="row">
          <div class="what">
            <b data-testid="trash-count">{{
              items.length
                ? t('publish.trash.holds', { n: items.length, size: size(bytes) }, items.length)
                : t('publish.trash.empty')
            }}</b>
            <small>{{ t('publish.trash.hint') }}</small>
            <small v-if="!owner" data-testid="trash-owner-only">{{
              t('publish.trash.ownerOnly')
            }}</small>
          </div>
          <button
            type="button"
            class="shiro-button danger"
            :disabled="!items.length || busy || !owner"
            :title="owner ? undefined : t('publish.trash.ownerOnly')"
            data-testid="trash-empty"
            @click="asking = 'all'"
          >
            {{ t('publish.trash.emptyAll') }}
          </button>
        </div>
        <label class="row">
          <span class="what">
            <b>{{ t('publish.trash.keep') }}</b>
            <small>{{ t('publish.trash.keepHint') }}</small>
          </span>
          <ShiroSelect :value="days" data-testid="trash-days" @change="setDays">
            <option v-for="d in dayChoices" :key="d" :value="d">
              {{ d ? t('publish.trash.days', { n: d }, d) : t('publish.trash.never') }}
            </option>
          </ShiroSelect>
        </label>
      </section>

      <section v-if="items.length" class="shiro-island">
        <ul class="list">
          <li
            v-for="i in items"
            :key="`${i.series}:${i.path}`"
            class="row"
            data-testid="trash-item"
          >
            <div class="what">
              <b>{{ i.title }}</b>
              <small>
                {{
                  i.movedTo
                    ? t('publish.trash.movedTo', { name: notebookName, entry: i.movedTo })
                    : i.reason
                      ? t(`publish.trash.reasons.${i.reason}`)
                      : t(`publish.trash.kinds.${i.kind}`)
                }}
                <template v-if="where(i)"> · {{ where(i) }}</template>
                · {{ t('publish.trash.when', { when: relative(i.at) }) }}
                <template v-if="i.bytes"> · {{ size(i.bytes) }}</template>
              </small>
            </div>
            <button
              type="button"
              class="shiro-button"
              :disabled="busy"
              data-testid="trash-restore"
              @click="restore(i)"
            >
              {{ t('publish.trash.restore') }}
            </button>
            <button
              v-if="owner"
              type="button"
              class="shiro-button quiet"
              :disabled="busy"
              data-testid="trash-delete"
              @click="asking = i"
            >
              {{ t('publish.trash.delete') }}
            </button>
          </li>
        </ul>
      </section>
      <p v-else-if="!loading" class="none">{{ t('publish.trash.nothing') }}</p>
    </div>
    <p class="sr-only" role="status">{{ said }}</p>
    <ConfirmDialog
      v-model:open="askingOpen"
      :title="
        asking === 'all'
          ? t('publish.trash.emptyTitle')
          : t('publish.trash.deleteTitle', { title: asking?.title ?? '' })
      "
      :message="
        asking === 'all'
          ? t('publish.trash.emptyText', { n: items.length, size: size(bytes) }, items.length)
          : t('publish.trash.deleteText')
      "
      :action="asking === 'all' ? t('publish.trash.emptyAll') : t('publish.trash.delete')"
      danger
      @confirm="confirmed"
    />
  </section>
</template>

<style scoped src="./publish.css"></style>
<style scoped>
.list {
  list-style: none;
  margin: 0;
  padding: 0;
}
.list .row {
  gap: 8px;
}
.none {
  margin: 0;
  color: var(--ink-muted);
  font: var(--type-ui-body);
}
</style>
