<script setup lang="ts">
import AiMark from '../base/AiMark.vue'
import { useAiStore } from '../../stores/ai'
import { useMakeSkillStore } from '../../stores/makeSkill'
import { mediaType, type EntryKind } from '@shiro/core'
import {
  Copy,
  FileText,
  CornerUpRight,
  FolderOpen,
  Link,
  Lock,
  LockOpen,
  Pencil,
  Repeat2,
  Star,
  StarOff,
  Trash2,
} from 'lucide-vue-next'
import { DropdownMenuSeparator } from 'reka-ui'
import { computed, inject, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { usePlatform } from '../../platform'
import { useWorld } from '../../composables/useWorld'
import { useBookmarksStore } from '../../stores/bookmarks'
import { useWorkspaceStore } from '../../stores/workspace'
import { KIND_ICONS } from '../world/kindIcons'
import { OUTLINE } from '../world/outline'
import MenuRow from './MenuRow.vue'
import MenuSubRow from './MenuSubRow.vue'
import OpenItems from './OpenItems.vue'

// A World (or Research) entry's menu in the outline, from its ⋯ button or a right-click (pick 3A,
// after Notion's page menu): the ways to open it, its bookmark, then Copy link (a [[link]] to
// paste in a scene), Duplicate, Rename, Move to… and Turn into, then its lock and Show in Finder,
// then Move to trash. At the foot, when it last changed and who changed it. Fields, templates
// and where it is included stay in the entry's own ⋯ menu, on its page.
const props = defineProps<{ id: string; open?: () => unknown }>()
const { t, d } = useI18n()
/** Where the file is shown: the Finder on a Mac, the system's file manager elsewhere. */
const finder = usePlatform().mac
const w = useWorld()
const ai = useAiStore()
const makeSkill = useMakeSkillStore()
const o = inject(OUTLINE, null)
const workspace = useWorkspaceStore()
const bookmarks = useBookmarksStore()

const entry = computed(() => {
  void workspace.worldVersion
  return w.world.value?.get(props.id)
})
const starred = computed(() => bookmarks.has({ kind: 'entry', id: props.id }))
const locked = computed(() => entry.value?.data.locked === true)
/** The kinds an entry can turn into: its World's, not the one it is. */
const kinds = computed(() => {
  const e = entry.value
  const list = w.kinds.value.filter((k): k is EntryKind => k !== e?.kind && k !== 'source')
  // An entry with an image (one dropped before pictures were their own kind) can become a picture.
  const image = e?.media[0] && mediaType(e.media[0]) === 'image'
  return image && e?.kind !== 'picture' ? [...list, 'picture' as EntryKind] : list
})
// The entry shown gives way to its folder's page; another one leaves the page as it is
// (useWorld.trash). Both say so, with Undo.
const trash = () => w.trash(props.id)
async function copyLink() {
  const e = entry.value
  if (!e) return
  try {
    await navigator.clipboard.writeText(`[[${e.name}]]`)
  } catch {
    // The clipboard can refuse (no focus, no permission): nothing else to do.
  }
}

/** Who changed it last, from the book's history: the writer, with Shiro, an agent or a plugin. */
const who = ref<string | null>(null)
watch(
  () => [props.id, workspace.worldVersion] as const,
  async () => {
    who.value = null
    const list = (await w.world.value?.history?.list().catch(() => [])) ?? []
    const last = list.find((h) =>
      h.ops.some((op) => op.kind === 'entry' && (op as { node?: string }).node === props.id),
    )
    if (!last) return
    who.value =
      last.by ??
      (last.source === 'shiro'
        ? t('world.edited.withShiro')
        : last.source === 'agent'
          ? t('world.edited.agent')
          : last.source === 'plugin'
            ? t('world.edited.plugin')
            : t('world.edited.you'))
  },
  { immediate: true },
)
// A file's time from the disk; the browser demo's files count changes instead, so no date there.
const edited = computed(() =>
  (entry.value?.edited ?? 0) > 1e11 ? d(new Date(entry.value!.edited!), 'long') : null,
)
const hint = (keys: string) => o?.keyHint(keys) ?? null
</script>

<template>
  <template v-if="entry">
    <OpenItems :target="{ kind: 'entry', id }" :open="open" />
    <DropdownMenuSeparator class="shiro-menu-sep" />
    <MenuRow
      :icon="starred ? StarOff : Star"
      :label="starred ? t('bookmarks.remove') : t('bookmarks.add')"
      @select="bookmarks.toggle({ kind: 'entry', id })"
    />
    <DropdownMenuSeparator class="shiro-menu-sep" />
    <MenuRow
      :icon="Link"
      :label="t('world.copyLink')"
      :hint="hint('L')"
      data-testid="menu-copy-link"
      @select="copyLink"
    />
    <MenuRow
      :icon="Copy"
      :label="t('world.duplicate')"
      :hint="hint('D')"
      data-testid="menu-duplicate"
      @select="w.duplicate(id)"
    />
    <MenuRow
      v-if="o"
      :icon="Pencil"
      :label="t('itemMenu.rename')"
      :hint="hint('⇧R')"
      data-testid="menu-rename"
      @select="o.renameEntry(id)"
    />
    <MenuRow
      v-if="o"
      :icon="CornerUpRight"
      :label="t('world.moveTo')"
      :hint="hint('⇧P')"
      data-testid="menu-move"
      @select="o.moveEntry(id)"
    />
    <MenuSubRow :icon="Repeat2" :label="t('world.turnInto')" testid="menu-turn-into">
      <MenuRow
        v-for="k in kinds"
        :key="k"
        :icon="KIND_ICONS[k]"
        :label="t(`world.kind.${k}`)"
        :data-testid="`turn-${k}`"
        @select="w.turnInto(id, k)"
      />
      <template v-if="entry.folder !== ''">
        <DropdownMenuSeparator class="shiro-menu-sep" />
        <MenuRow
          :icon="FileText"
          :label="t('world.turnIntoPage')"
          data-testid="turn-page"
          @select="w.moveEntryTo(id, '')"
        />
      </template>
    </MenuSubRow>
    <MenuRow
      v-if="!ai.toolsOff"
      :icon="AiMark"
      :label="t('makeSkill.menu')"
      data-testid="menu-make-skill"
      @select="makeSkill.open({ kind: 'entry', id, title: entry.name })"
    />
    <DropdownMenuSeparator class="shiro-menu-sep" />
    <MenuRow
      :icon="locked ? LockOpen : Lock"
      :label="locked ? t('shiro.lock.unlock') : t('shiro.lock.lock')"
      @select="w.update(id, { locked: locked ? undefined : true })"
    />
    <MenuRow
      v-if="o?.canReveal"
      :icon="FolderOpen"
      :label="t(finder ? 'world.reveal' : 'world.revealFolder')"
      @select="o.reveal(entry.path.slice(entry.path.indexOf('/') + 1))"
    />
    <DropdownMenuSeparator class="shiro-menu-sep" />
    <MenuRow
      :icon="Trash2"
      :label="t('world.trash')"
      danger
      data-testid="menu-trash"
      @select="trash"
    />
    <template v-if="edited || who">
      <DropdownMenuSeparator class="shiro-menu-sep" />
      <p class="foot" data-testid="menu-edited">
        <span>{{ t('world.edited.label') }}</span>
        <span>{{
          who && edited ? t('world.edited.byOn', { who, date: edited }) : (who ?? edited)
        }}</span>
      </p>
    </template>
  </template>
</template>

<style scoped>
.foot {
  display: grid;
  gap: 2px;
  max-width: 260px;
  margin: 4px 10px 6px;
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
</style>
