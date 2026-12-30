<script setup lang="ts">
import { SHELF_TONES, type ProjectSummary, type ShelfTone } from '@shiro/core'
import {
  AppWindow,
  BookOpen,
  Check,
  CloudDownload,
  Copy,
  Ellipsis,
  LibraryBig,
  LogOut,
  Palette,
  PenLine,
  Pin,
  PinOff,
  SquareCheck,
  Trash2,
  UserPen,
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
  DropdownMenuPortal,
  DropdownMenuRoot,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from 'reka-ui'
import { createReusableTemplate } from '@vueuse/core'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useBackend } from '../../backend/types'
import { useAccountStore } from '../../stores/account'
import { usePenNamesStore } from '../../stores/pennames'
import { useShelfStore } from '../../stores/shelf'
import { useOfflineStore } from '../../stores/offline'
import { useWorkspaceStore } from '../../stores/workspace'
import ItemMenu from '../menu/ItemMenu.vue'
import MenuSubRow from '../menu/MenuSubRow.vue'
import DuplicateProjectDialog from './DuplicateProjectDialog.vue'

// The "…" on a project card: open (in a new window on desktop); rename it (in place, on the card),
// give it a pen name, pick its cloth colour and pin it to the top of Home (the shelf, kept with
// the account); duplicate (choosing what the copy keeps), select it (Home then selects several
// projects at once), and take it off the list.
// With `context`, the same menu on a right-click on what it wraps (the cover).
const props = defineProps<{ project: ProjectSummary; context?: boolean }>()
const [DefineItems, ReuseItems] = createReusableTemplate()
const emit = defineEmits<{ open: []; select: []; rename: [] }>()
const { t } = useI18n()
const backend = useBackend()
const workspace = useWorkspaceStore()

const confirming = ref(false)
const duplicating = ref(false)
const busy = ref(false)
const failed = ref(false)

/** What removing means here: forget a folder, delete a cloud project, or leave a shared one. */
const removal = computed(() =>
  props.project.storage === 'local'
    ? 'remove'
    : props.project.sharedBy !== undefined
      ? 'leave'
      : 'delete',
)
const canRemove = computed(() => removal.value !== 'remove' || !!backend.forget)

async function run(action: () => Promise<unknown>) {
  busy.value = true
  failed.value = false
  try {
    await action()
    return true
  } catch {
    failed.value = true
    return false
  } finally {
    busy.value = false
  }
}

/** A cloud book of the writer's own in a series may leave it, with a copy of its World. */
const canLeaveSeries = computed(
  () =>
    props.project.storage === 'cloud' &&
    !!props.project.series &&
    props.project.sharedBy === undefined &&
    !!backend.cloud,
)
/**
 * Keep on this device (the Mac and iPhone apps): a cloud book downloads with its files and stays
 * up to date, so it opens without a connection. Books opened here stay anyway.
 */
const offline = useOfflineStore()
const canKeep = computed(
  () => offline.opensOffline && props.project.storage === 'cloud' && !props.project.e2e,
)
const kept = computed(() => !!offline.book(props.project.id)?.kept)
function toggleKeep() {
  if (kept.value) void offline.remove(props.project.id).catch(() => undefined)
  else void offline.download(props.project.id).catch(() => undefined)
}
const account = useAccountStore()
async function leaveSeries() {
  await run(() => account.leaveCloudSeries(props.project.id))
}

const shelf = useShelfStore()
const penNames = usePenNamesStore()
const pinned = computed(() => shelf.isPinned(props.project.id))
/** A book whose text the writer may change: theirs, or one they co-author, and readable here. */
const canEdit = computed(
  () =>
    !props.project.locked &&
    (props.project.sharedBy === undefined || props.project.role === 'coauthor'),
)
/** A pen name is the owner's to give. */
const canAuthor = computed(() => !props.project.locked && props.project.sharedBy === undefined)
/** The cloth shows only on a cover without a picture. */
const canTone = computed(() => !props.project.cover && !props.project.coverFile)
const tone = computed(() => shelf.toneOf(props.project.id))
function pickTone(t: ShelfTone) {
  shelf.setTone(props.project.id, t)
}
// Rename puts a field on the card, which takes the focus: asked once the menu has closed, and
// the menu does not give the focus back to what opened it.
let renameNext = false
const askRename = () => (renameNext = true)
function closed(e: Event) {
  if (!renameNext) return
  renameNext = false
  e.preventDefault()
  emit('rename')
}
async function giveAuthor(id: string) {
  if (id === props.project.penName) return
  await run(() => penNames.giveTo(props.project.id, id))
}

/** New pen name…: named in a dialog, then given to the book. */
const naming = ref(false)
const newPen = ref('')
function startPen() {
  newPen.value = ''
  naming.value = true
}
async function makePen() {
  const name = newPen.value.trim()
  if (!name) return
  const p = penNames.create(name)
  if (await run(() => penNames.giveTo(props.project.id, p.id))) naming.value = false
}

async function remove() {
  if (await run(() => workspace.remove(props.project.id))) confirming.value = false
}
</script>

<template>
  <DefineItems>
    <DropdownMenuItem class="shiro-menu-item item" @select="emit('open')">
      <BookOpen :size="16" :stroke-width="1.8" aria-hidden="true" />{{ t('home.menu.open') }}
    </DropdownMenuItem>
    <DropdownMenuItem
      v-if="backend.openWindow"
      class="shiro-menu-item item"
      @select="backend.openWindow?.(`/p/${project.id}/write`)"
    >
      <AppWindow :size="16" :stroke-width="1.8" aria-hidden="true" />{{ t('home.menu.newWindow') }}
    </DropdownMenuItem>
    <template v-if="canEdit || canAuthor">
      <DropdownMenuSeparator class="shiro-menu-sep" />
      <DropdownMenuItem
        v-if="canEdit"
        class="shiro-menu-item item"
        data-testid="project-rename"
        @select="askRename"
      >
        <PenLine :size="16" :stroke-width="1.8" aria-hidden="true" />{{ t('home.menu.rename') }}
      </DropdownMenuItem>
      <MenuSubRow
        v-if="canAuthor"
        :icon="UserPen"
        :label="t('home.menu.author')"
        testid="project-author"
      >
        <DropdownMenuItem
          v-for="p in penNames.list"
          :key="p.id"
          class="shiro-menu-item item"
          :data-pen-name="p.id"
          @select="giveAuthor(p.id)"
        >
          <Check
            :size="16"
            :stroke-width="1.8"
            aria-hidden="true"
            :class="{ off: p.id !== project.penName }"
          /><span class="shiro-menu-text">{{ p.name }}</span>
        </DropdownMenuItem>
        <DropdownMenuSeparator v-if="penNames.list.length" class="shiro-menu-sep" />
        <DropdownMenuItem
          class="shiro-menu-item item"
          data-testid="project-author-new"
          @select="startPen"
        >
          {{ t('publish.details.penNew') }}
        </DropdownMenuItem>
      </MenuSubRow>
    </template>
    <MenuSubRow
      v-if="canTone"
      :icon="Palette"
      :label="t('home.menu.colour')"
      testid="project-colour"
    >
      <DropdownMenuItem
        v-for="c in SHELF_TONES"
        :key="c"
        class="shiro-menu-item item"
        :data-tone="c"
        :aria-checked="c === tone"
        role="menuitemradio"
        @select="pickTone(c)"
      >
        <span class="swatch" :style="{ '--swatch': `var(--label-${c})` }" aria-hidden="true" /><span
          class="shiro-menu-text"
          >{{ t(`values.colours.${c}`) }}</span
        ><Check v-if="c === tone" :size="14" :stroke-width="1.8" aria-hidden="true" />
      </DropdownMenuItem>
    </MenuSubRow>
    <DropdownMenuItem
      class="shiro-menu-item item"
      data-testid="project-pin"
      @select="shelf.pin(project.id)"
    >
      <PinOff v-if="pinned" :size="16" :stroke-width="1.8" aria-hidden="true" />
      <Pin v-else :size="16" :stroke-width="1.8" aria-hidden="true" />{{
        t(pinned ? 'home.menu.unpin' : 'home.menu.pin')
      }}
    </DropdownMenuItem>
    <DropdownMenuItem
      v-if="canKeep"
      class="shiro-menu-item item"
      data-testid="project-keep"
      :disabled="!offline.online && !kept"
      @select="toggleKeep"
    >
      <CloudDownload :size="16" :stroke-width="1.8" aria-hidden="true" />{{
        t(
          offline.downloading[project.id]
            ? 'offline.menu.downloading'
            : kept
              ? 'offline.menu.unkeep'
              : 'offline.menu.keep',
        )
      }}
    </DropdownMenuItem>
    <DropdownMenuSeparator class="shiro-menu-sep" />
    <DropdownMenuItem class="shiro-menu-item item" @select="duplicating = true">
      <Copy :size="16" :stroke-width="1.8" aria-hidden="true" />{{ t('home.menu.duplicate') }}
    </DropdownMenuItem>
    <DropdownMenuItem class="shiro-menu-item item" @select="emit('select')">
      <SquareCheck :size="16" :stroke-width="1.8" aria-hidden="true" />{{ t('home.menu.select') }}
    </DropdownMenuItem>
    <DropdownMenuItem
      v-if="canLeaveSeries"
      class="shiro-menu-item item"
      data-testid="leave-series"
      @select="leaveSeries"
    >
      <LibraryBig :size="16" :stroke-width="1.8" aria-hidden="true" />{{
        t('home.menu.leaveSeries')
      }}
    </DropdownMenuItem>
    <template v-if="canRemove">
      <DropdownMenuSeparator class="shiro-menu-sep" />
      <DropdownMenuItem class="shiro-menu-item item danger" @select="confirming = true">
        <LogOut v-if="removal === 'leave'" :size="16" :stroke-width="1.8" aria-hidden="true" />
        <Trash2 v-else :size="16" :stroke-width="1.8" aria-hidden="true" />{{
          t(`home.menu.${removal}`)
        }}
      </DropdownMenuItem>
    </template>
  </DefineItems>
  <ItemMenu v-if="context" testid="project-context" @close-auto-focus="closed">
    <slot />
    <template #items><ReuseItems /></template>
  </ItemMenu>
  <DropdownMenuRoot v-else>
    <DropdownMenuTrigger
      class="more"
      :aria-label="t('home.menu.label', { title: project.title })"
      :disabled="busy"
      data-testid="project-menu"
    >
      <Ellipsis :size="16" :stroke-width="1.8" aria-hidden="true" />
    </DropdownMenuTrigger>
    <DropdownMenuPortal>
      <DropdownMenuContent
        class="shiro-menu"
        align="end"
        :side-offset="4"
        @close-auto-focus="closed"
      >
        <ReuseItems />
      </DropdownMenuContent>
    </DropdownMenuPortal>
  </DropdownMenuRoot>
  <p v-if="failed && !confirming" class="failed" role="alert">{{ t('home.menu.failed') }}</p>

  <DuplicateProjectDialog v-model:open="duplicating" :project="project" />
  <DialogRoot v-model:open="naming">
    <DialogPortal>
      <DialogOverlay class="shiro-overlay" />
      <DialogContent class="shiro-dialog">
        <form @submit.prevent="makePen">
          <DialogTitle class="shiro-dialog-title">{{
            t('home.menu.authorNew', { title: project.title })
          }}</DialogTitle>
          <DialogDescription class="shiro-dialog-text">{{
            t('home.menu.authorNewHint')
          }}</DialogDescription>
          <input
            v-model="newPen"
            class="shiro-input"
            name="pen-name"
            :aria-label="t('publish.details.penNewName')"
            :placeholder="t('publish.details.penNewName')"
            data-testid="project-author-name"
          />
          <p v-if="failed" class="failed" role="alert">{{ t('home.menu.failed') }}</p>
          <div class="shiro-dialog-actions">
            <DialogClose class="shiro-button" type="button">{{ t('scene.cancel') }}</DialogClose>
            <button
              type="submit"
              class="shiro-button primary"
              :disabled="busy || !newPen.trim()"
              data-testid="project-author-create"
            >
              {{ t('publish.details.penCreate') }}
            </button>
          </div>
        </form>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
  <DialogRoot v-model:open="confirming">
    <DialogPortal>
      <DialogOverlay class="shiro-overlay" />
      <DialogContent class="shiro-dialog">
        <DialogTitle class="shiro-dialog-title">{{
          t(`home.menu.${removal}Title`, { title: project.title })
        }}</DialogTitle>
        <DialogDescription
          v-if="removal !== 'remove' || backend.kind === 'desktop'"
          class="shiro-dialog-text"
          >{{ t(`home.menu.${removal}Hint`) }}</DialogDescription
        >
        <p v-if="failed" class="failed" role="alert">{{ t('home.menu.failed') }}</p>
        <div class="shiro-dialog-actions">
          <DialogClose class="shiro-button" type="button">{{ t('scene.cancel') }}</DialogClose>
          <button
            type="button"
            class="shiro-button primary"
            :disabled="busy"
            data-testid="confirm-remove"
            @click="remove"
          >
            {{ t(`home.menu.${removal}`) }}
          </button>
        </div>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style scoped>
.more {
  display: grid;
  place-items: center;
  flex: none;
  width: 28px;
  height: 28px;
  padding: 0;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink-muted);
  cursor: pointer;
}
.more:hover,
.more[data-state='open'] {
  background: var(--hover);
  color: var(--ink);
}
.item {
  justify-content: flex-start;
  gap: 10px;
}
.item.danger {
  color: var(--danger);
}
/* A pen name not the book's keeps the check's room, so the names line up. */
.off {
  visibility: hidden;
}
.swatch {
  flex: none;
  width: 14px;
  height: 14px;
  border-radius: 50%;
  background: var(--swatch);
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--ink) 12%, transparent);
}
form .shiro-input {
  width: 100%;
  margin-top: var(--space-3);
}
.failed {
  margin: var(--space-2) 0 0;
  font: var(--type-ui-body);
  color: var(--danger);
}
</style>
