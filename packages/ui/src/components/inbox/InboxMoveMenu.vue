<script setup lang="ts">
import {
  canFile,
  entryKindsOn,
  noteFolders,
  thirdLens,
  type CaptureDestination,
  type InboxItem,
} from '@shiro/core'
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuPortal,
  DropdownMenuRoot,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuTrigger,
} from 'reka-ui'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useInboxStore } from '../../stores/inbox'
import { useShiroStore } from '../../stores/shiro'
import { useWorkspaceStore } from '../../stores/workspace'
import SubmenuTrigger from '../menu/SubmenuTrigger.vue'

// Move to, for one Inbox item: into the open book (a scene, a note, its stash, World or Research,
// a board), or into another Inbox, Unsorted's or a book's, to wait there (inbox pick 5B). With no
// book open, only the other Inboxes.
const props = withDefaults(defineProps<{ item: InboxItem; triggerClass?: string }>(), {
  triggerClass: 'shiro-button small',
})
const emit = defineEmits<{ file: [dest: CaptureDestination]; move: [to: string] }>()
const { t } = useI18n()
const inbox = useInboxStore()
const workspace = useWorkspaceStore()
const shiro = useShiroStore()

const lens = computed(() => (workspace.current ? thirdLens(workspace.current.type) : 'world'))
/** The chapters a scene can be filed in, those in parts named with their part; else the book. */
const chapters = computed<{ id: string; title: string }[]>(() => {
  void workspace.version
  const v = workspace.vault
  if (!v) return []
  const folders = v.bookFolders({ parts: false }).map((f) => ({ id: f.node.id, title: f.title }))
  return folders.length ? folders : [{ id: v.manuscript.id, title: '' }]
})
const notes = computed(() => {
  void workspace.version
  const v = workspace.vault
  return v ? noteFolders(v.notes) : []
})
const kinds = computed(() => {
  const w = workspace.world
  if (!w) return []
  const v = workspace.vault
  return v ? entryKindsOn(v.project, v.series) : []
})
/** A Carnet files its items as pages, in one of its folders (docs/specs/2026-12-06-carnet.md). */
const carnet = computed(() => workspace.current?.type === 'carnet')
const carnetFolders = computed(() => {
  void workspace.worldVersion
  return carnet.value ? ['', ...(workspace.world?.folders() ?? [])] : []
})
const boards = computed(() => {
  void workspace.worldVersion
  return workspace.world?.boards ?? []
})
const scene = computed(() => (shiro.focus.view === 'write' ? (shiro.focus.scene ?? null) : null))
const sceneTitle = computed(() => (scene.value ? workspace.vault?.node(scene.value)?.title : ''))
const entry = computed(() => (shiro.focus.view === 'world' ? (shiro.focus.entry ?? null) : null))
const entryName = computed(() => {
  void workspace.worldVersion
  return entry.value ? workspace.world?.get(entry.value)?.name : ''
})

/** The other Inboxes: Unsorted (signed in), then each book this device knows, but the item's own. */
const places = computed(() => {
  const unsorted = inbox.unsorted.some((x) => x.path === props.item.path && x.id === props.item.id)
  const here = unsorted ? 'unsorted' : workspace.current?.id
  return [
    ...(inbox.personalFs ? [{ id: 'unsorted', title: t('inbox.unsorted') }] : []),
    ...workspace.projects
      .filter((p) => !p.e2e)
      .map((p) => ({ id: p.id, title: p.title || t('inbox.untitled') })),
  ].filter((p) => p.id !== here)
})
</script>

<template>
  <DropdownMenuRoot :modal="false">
    <DropdownMenuTrigger :class="triggerClass" data-testid="inbox-move" @click.stop>
      {{ t('inbox.moveTo') }}
    </DropdownMenuTrigger>
    <DropdownMenuPortal>
      <DropdownMenuContent class="shiro-menu inbox-menu" align="end" :side-offset="6">
        <template v-if="workspace.vault && carnet && workspace.world">
          <DropdownMenuLabel class="shiro-menu-label">{{ t('carnet.name') }}</DropdownMenuLabel>
          <DropdownMenuSub>
            <SubmenuTrigger class="shiro-menu-item" data-testid="inbox-to-page">{{
              t('inbox.to.page')
            }}</SubmenuTrigger>
            <DropdownMenuPortal>
              <DropdownMenuSubContent class="shiro-menu inbox-menu" :side-offset="4">
                <DropdownMenuItem
                  v-for="f in carnetFolders"
                  :key="f"
                  class="shiro-menu-item"
                  @select="emit('file', { to: 'entry', kind: 'custom', folder: f })"
                  >{{ f || t('inbox.carnetRoot') }}</DropdownMenuItem
                >
              </DropdownMenuSubContent>
            </DropdownMenuPortal>
          </DropdownMenuSub>
          <DropdownMenuItem
            v-if="entry"
            class="shiro-menu-item"
            @select="emit('file', { to: 'onto-entry', entry })"
            >{{ t('inbox.to.onto', { name: entryName }) }}</DropdownMenuItem
          >
          <DropdownMenuSub v-if="boards.length">
            <SubmenuTrigger class="shiro-menu-item" :disabled="!canFile(item, 'board')">{{
              t('inbox.to.board')
            }}</SubmenuTrigger>
            <DropdownMenuPortal>
              <DropdownMenuSubContent class="shiro-menu inbox-menu" :side-offset="4">
                <DropdownMenuItem
                  v-for="b in boards"
                  :key="b.id"
                  class="shiro-menu-item"
                  @select="emit('file', { to: 'board', board: b.id })"
                  >{{ b.name }}</DropdownMenuItem
                >
              </DropdownMenuSubContent>
            </DropdownMenuPortal>
          </DropdownMenuSub>
        </template>
        <template v-else-if="workspace.vault">
          <DropdownMenuLabel class="shiro-menu-label">{{ t('lens.write') }}</DropdownMenuLabel>
          <DropdownMenuSub>
            <SubmenuTrigger
              class="shiro-menu-item"
              :disabled="!canFile(item, 'scene')"
              data-testid="inbox-to-scene"
              >{{ t('inbox.to.scene') }}</SubmenuTrigger
            >
            <DropdownMenuPortal>
              <DropdownMenuSubContent class="shiro-menu inbox-menu" :side-offset="4">
                <DropdownMenuItem
                  v-for="c in chapters"
                  :key="c.id"
                  class="shiro-menu-item"
                  @select="emit('file', { to: 'scene', parent: c.id })"
                  >{{
                    c.id === workspace.vault?.manuscript.id ? t('inbox.manuscript') : c.title
                  }}</DropdownMenuItem
                >
              </DropdownMenuSubContent>
            </DropdownMenuPortal>
          </DropdownMenuSub>
          <DropdownMenuSub>
            <SubmenuTrigger class="shiro-menu-item" :disabled="!canFile(item, 'note')">{{
              t('inbox.to.note')
            }}</SubmenuTrigger>
            <DropdownMenuPortal>
              <DropdownMenuSubContent class="shiro-menu inbox-menu" :side-offset="4">
                <DropdownMenuItem
                  v-for="n in notes"
                  :key="n.node.id"
                  class="shiro-menu-item"
                  :style="{ paddingInlineStart: `${12 + n.depth * 12}px` }"
                  @select="emit('file', { to: 'note', parent: n.node.id })"
                  >{{ n.depth ? n.node.title : t('inbox.notes') }}</DropdownMenuItem
                >
              </DropdownMenuSubContent>
            </DropdownMenuPortal>
          </DropdownMenuSub>
          <template v-if="scene">
            <DropdownMenuItem
              class="shiro-menu-item"
              :disabled="!canFile(item, 'linked-note')"
              data-testid="inbox-to-linked"
              @select="emit('file', { to: 'linked-note', target: scene })"
              >{{ t('inbox.to.linked', { title: sceneTitle }) }}</DropdownMenuItem
            >
            <DropdownMenuItem
              class="shiro-menu-item"
              :disabled="!canFile(item, 'stash')"
              @select="emit('file', { to: 'stash', scene })"
              >{{ t('inbox.to.stash', { title: sceneTitle }) }}</DropdownMenuItem
            >
          </template>
          <template v-if="workspace.world">
            <DropdownMenuSeparator class="shiro-menu-sep" />
            <DropdownMenuLabel class="shiro-menu-label">{{ t(`lens.${lens}`) }}</DropdownMenuLabel>
            <DropdownMenuItem
              v-if="kinds.includes('source')"
              class="shiro-menu-item"
              data-testid="inbox-to-source"
              @select="emit('file', { to: 'entry', kind: 'source' })"
              >{{ t('inbox.to.source') }}</DropdownMenuItem
            >
            <DropdownMenuSub>
              <SubmenuTrigger class="shiro-menu-item" data-testid="inbox-to-entry">{{
                t('inbox.to.entry')
              }}</SubmenuTrigger>
              <DropdownMenuPortal>
                <DropdownMenuSubContent class="shiro-menu inbox-menu" :side-offset="4">
                  <DropdownMenuItem
                    v-for="k in kinds"
                    :key="k"
                    class="shiro-menu-item"
                    @select="emit('file', { to: 'entry', kind: k })"
                    >{{ t(`world.kind.${k}`) }}</DropdownMenuItem
                  >
                </DropdownMenuSubContent>
              </DropdownMenuPortal>
            </DropdownMenuSub>
            <DropdownMenuItem
              v-if="entry"
              class="shiro-menu-item"
              @select="emit('file', { to: 'onto-entry', entry })"
              >{{ t('inbox.to.onto', { name: entryName }) }}</DropdownMenuItem
            >
            <DropdownMenuSub v-if="boards.length">
              <SubmenuTrigger class="shiro-menu-item" :disabled="!canFile(item, 'board')">{{
                t('inbox.to.board')
              }}</SubmenuTrigger>
              <DropdownMenuPortal>
                <DropdownMenuSubContent class="shiro-menu inbox-menu" :side-offset="4">
                  <DropdownMenuItem
                    v-for="b in boards"
                    :key="b.id"
                    class="shiro-menu-item"
                    @select="emit('file', { to: 'board', board: b.id })"
                    >{{ b.name }}</DropdownMenuItem
                  >
                </DropdownMenuSubContent>
              </DropdownMenuPortal>
            </DropdownMenuSub>
          </template>
        </template>
        <DropdownMenuSeparator v-if="workspace.vault" class="shiro-menu-sep" />
        <DropdownMenuSub>
          <SubmenuTrigger class="shiro-menu-item" data-testid="inbox-to-inbox">{{
            t('inbox.to.inbox')
          }}</SubmenuTrigger>
          <DropdownMenuPortal>
            <DropdownMenuSubContent class="shiro-menu inbox-menu" :side-offset="4">
              <DropdownMenuItem
                v-for="p in places"
                :key="p.id"
                class="shiro-menu-item"
                :data-testid="`inbox-to-inbox-${p.id}`"
                @select="emit('move', p.id)"
                >{{ p.title }}</DropdownMenuItem
              >
            </DropdownMenuSubContent>
          </DropdownMenuPortal>
        </DropdownMenuSub>
      </DropdownMenuContent>
    </DropdownMenuPortal>
  </DropdownMenuRoot>
</template>
