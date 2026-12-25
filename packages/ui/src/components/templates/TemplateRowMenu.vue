<script setup lang="ts">
import type { Template } from '@shiro/core'
import {
  Copy,
  Download,
  Ellipsis,
  FolderOpen,
  Link,
  Link2Off,
  Pencil,
  RefreshCw,
  Star,
  StarOff,
  TextCursorInput,
  Trash2,
} from 'lucide-vue-next'
import {
  DropdownMenuContent,
  DropdownMenuPortal,
  DropdownMenuRoot,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from 'reka-ui'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useNoticesStore } from '../../stores/notices'
import { useTemplateSharesStore, type ShareResult } from '../../stores/templateShares'
import ConfirmDialog from '../base/ConfirmDialog.vue'
import MenuRow from '../menu/MenuRow.vue'
import { useTemplateLibrary, type TemplateAction } from './templateLibrary'

// The ⋯ menu of a template's card or row (docs/templates/README.md, “The library”), the same
// wherever a template of the writer's is listed: the shelf's Your templates, My library, and
// Settings › Book › Templates. These are actions a writer takes rarely, so they wait here instead
// of standing in a row of buttons. Delete asks first, naming the template and saying that the books
// made from it keep their copies; Remove from this book is done at once, with Undo, by the page. A
// template of the writer's own in My library (`share`) can be shared by link when signed in (4.6):
// Share link, then Copy link, Update shared template and Stop sharing, which asks first. The menu
// does these itself, through the shares store, so every list of the writer's templates offers them
// alike.
const props = defineProps<{
  name: string
  actions: readonly TemplateAction[]
  /** Blank book starts from it: Set as default reads Clear default. */
  isDefault?: boolean
  disabled?: boolean
  /** A template of the writer's in My library, which can be shared by link. */
  share?: { kind: Template['kind']; id: string }
}>()
const emit = defineEmits<{ select: [action: TemplateAction] }>()
const { t } = useI18n()

const ICONS = {
  default: Star,
  edit: Pencil,
  duplicate: Copy,
  rename: TextCursorInput,
  export: Download,
  reveal: FolderOpen,
  delete: Trash2,
  remove: Trash2,
} as const
const rows = computed(() =>
  (['default', 'edit', 'duplicate', 'rename', 'export', 'reveal'] as const).filter((a) =>
    props.actions.includes(a),
  ),
)
const last = computed(() =>
  (['remove', 'delete'] as const).filter((a) => props.actions.includes(a)),
)
const label = (a: TemplateAction) =>
  a === 'default' && props.isDefault
    ? t('templates.library.clearDefault')
    : t(`templates.library.${a}`)

const confirming = ref(false)
function pick(a: TemplateAction) {
  if (a === 'delete') confirming.value = true
  else emit('select', a)
}

const shares = useTemplateSharesStore()
const notices = useNoticesStore()
const library = useTemplateLibrary()
/** Its link when it is shared; shown only to a writer signed in. */
const link = computed(() =>
  props.share && shares.signedIn ? shares.linkOf(props.share.kind, props.share.id) : null,
)
const sharable = computed(() => !!props.share && shares.signedIn)
const stopping = ref(false)

async function copy(url: string, said: string) {
  try {
    await navigator.clipboard.writeText(url)
    notices.say(said)
  } catch {
    // No clipboard here: the link itself, to copy by hand.
    notices.say({ text: t('templates.share.linkIs', { url }), sticky: true })
  }
}
async function done(r: ShareResult, said: string) {
  if (r.ok) return copy(r.link.url, said)
  notices.say({
    text: t('templates.share.refused', { reason: r.problems.map(library.problemLine).join('; ') }),
    colour: 'vermilion',
  })
}
async function act(what: 'share' | 'copy' | 'update' | 'stop') {
  const s = props.share
  if (!s) return
  try {
    if (what === 'copy' && link.value) await copy(link.value.url, t('templates.share.copied'))
    else if (what === 'share')
      await done(await shares.share(s.kind, s.id), t('templates.share.shared'))
    else if (what === 'update')
      await done(await shares.update(s.kind, s.id), t('templates.share.updated'))
    else if (what === 'stop') {
      await shares.stop(s.kind, s.id)
      notices.say(t('templates.share.stopped', { name: props.name }))
    }
  } catch {
    notices.say({ text: t('templates.share.failed'), colour: 'vermilion' })
  }
}
</script>

<template>
  <DropdownMenuRoot :modal="false">
    <DropdownMenuTrigger
      class="more"
      type="button"
      :disabled="disabled"
      :aria-label="t('templates.library.more', { name })"
      data-testid="template-more"
    >
      <Ellipsis :size="16" :stroke-width="1.8" aria-hidden="true" />
    </DropdownMenuTrigger>
    <DropdownMenuPortal>
      <DropdownMenuContent
        class="shiro-menu"
        align="end"
        :side-offset="6"
        data-testid="template-menu"
      >
        <MenuRow
          v-for="a in rows"
          :key="a"
          :icon="a === 'default' && isDefault ? StarOff : ICONS[a]"
          :label="label(a)"
          :data-action="a"
          @select="pick(a)"
        />
        <template v-if="sharable">
          <DropdownMenuSeparator v-if="rows.length" class="shiro-menu-sep" />
          <template v-if="link">
            <MenuRow
              :icon="Link"
              :label="t('templates.share.copy')"
              data-action="share-copy"
              @select="act('copy')"
            />
            <MenuRow
              :icon="RefreshCw"
              :label="t('templates.share.update')"
              data-action="share-update"
              :disabled="shares.busy"
              @select="act('update')"
            />
            <MenuRow
              :icon="Link2Off"
              :label="t('templates.share.stop')"
              data-action="share-stop"
              :disabled="shares.busy"
              @select="stopping = true"
            />
          </template>
          <MenuRow
            v-else
            :icon="Link"
            :label="t('templates.share.share')"
            data-action="share"
            :disabled="shares.busy"
            @select="act('share')"
          />
        </template>
        <DropdownMenuSeparator v-if="rows.length && last.length" class="shiro-menu-sep" />
        <MenuRow
          v-for="a in last"
          :key="a"
          :icon="ICONS[a]"
          :label="label(a)"
          :data-action="a"
          danger
          @select="pick(a)"
        />
      </DropdownMenuContent>
    </DropdownMenuPortal>
  </DropdownMenuRoot>
  <ConfirmDialog
    v-model:open="confirming"
    :title="t('templates.library.deleteTitle', { name })"
    :message="t('templates.library.deleteMessage')"
    :action="t('confirm.delete')"
    danger
    @confirm="emit('select', 'delete')"
  />
  <ConfirmDialog
    v-model:open="stopping"
    :title="t('templates.share.stopTitle', { name })"
    :message="t('templates.share.stopMessage')"
    :action="t('templates.share.stop')"
    danger
    @confirm="act('stop')"
  />
</template>

<style scoped>
.more {
  display: inline-grid;
  place-items: center;
  width: 28px;
  height: 28px;
  flex: none;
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
.more:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 1px;
}
.more:disabled {
  opacity: 0.5;
  cursor: default;
}
</style>
