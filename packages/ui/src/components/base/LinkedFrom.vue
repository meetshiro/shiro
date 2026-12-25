<script setup lang="ts">
import type { Backlink, UnlinkedMention } from '@shiro/core'
import { BookMarked, FileText, NotebookPen, Sparkle } from 'lucide-vue-next'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useLinks } from '../../composables/useLinks'
import { useWorkspaceStore } from '../../stores/workspace'

// "Linked from" for a scene, note or entry: the documents whose text links to it with `[[...]]`
// and the notes linked to it by hand, then the places that name it without a link, each of which
// one click turns into a wikilink.
const props = defineProps<{
  id: string
  /** Saves what an open editor holds before mentions are linked in the files. */
  flush?: () => Promise<void>
  /** Shows the section with a line when nothing links here. */
  always?: boolean
  /** Heading level of the section's title. */
  level?: 'h2' | 'h3'
  /** Only links in the text: where the notes linked by hand are listed already. */
  textOnly?: boolean
}>()
const emit = defineEmits<{ open: [id: string]; say: [text: string] }>()
const { t, n } = useI18n()
const workspace = useWorkspaceStore()
const links = useLinks()

const from = computed<Backlink[]>(() =>
  links.linkedFrom(props.id).filter((b) => !props.textOnly || b.count > 0),
)
const showUnlinked = ref(false)
const unlinked = computed<UnlinkedMention[]>(() => links.unlinked(props.id))
const busy = ref(false)

function icon(b: { id: string; kind: string }) {
  if (b.kind === 'scene') return FileText
  if (b.kind === 'note') return NotebookPen
  return workspace.world?.get(b.id)?.kind === 'source' ? BookMarked : Sparkle
}
const title = (b: { title: string }) => b.title || t('write.untitled')

function open(id: string) {
  if (workspace.vault?.node(id) || workspace.world?.get(id)) emit('open', id)
}

async function link(spans: UnlinkedMention[]) {
  if (busy.value || !spans.length) return
  busy.value = true
  try {
    await props.flush?.()
    const made = await links.link(props.id, spans)
    emit('say', t('links.linked', { n: n(made, 'count') }, made))
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <section
    v-if="always || from.length || unlinked.length"
    class="linked-from"
    data-testid="linked-from"
    :aria-label="t('links.linkedFrom')"
  >
    <component :is="level ?? 'h3'" class="head">{{ t('links.linkedFrom') }}</component>
    <ul v-if="from.length" class="rows">
      <li v-for="b in from" :key="b.id">
        <button type="button" class="row" @click="open(b.id)">
          <component :is="icon(b)" :size="14" :stroke-width="1.7" aria-hidden="true" />
          <span class="text">
            <b>{{ title(b) }}</b>
            <small v-if="b.snippet">{{ b.snippet }}</small>
            <small v-else>{{ t('links.byNote') }}</small>
          </span>
        </button>
      </li>
    </ul>
    <p v-else class="none">{{ t('links.nothing') }}</p>

    <template v-if="unlinked.length">
      <button
        type="button"
        class="toggle"
        :aria-expanded="showUnlinked"
        data-testid="unlinked-toggle"
        @click="showUnlinked = !showUnlinked"
      >
        {{ t('links.unlinked', { n: n(unlinked.length, 'count') }, unlinked.length) }}
      </button>
      <template v-if="showUnlinked">
        <ul class="rows" :aria-label="t('links.unlinkedList')">
          <li v-for="m in unlinked" :key="`${m.id}:${m.from}`" class="mention">
            <button type="button" class="row" @click="open(m.id)">
              <component :is="icon(m)" :size="14" :stroke-width="1.7" aria-hidden="true" />
              <span class="text">
                <b>{{ title(m) }}</b>
                <small>{{ m.snippet }}</small>
              </span>
            </button>
            <button
              type="button"
              class="shiro-button small"
              :disabled="busy"
              :aria-label="t('links.linkOne', { title: title(m) })"
              @click="link([m])"
            >
              {{ t('links.link') }}
            </button>
          </li>
        </ul>
        <button
          v-if="unlinked.length > 1"
          type="button"
          class="shiro-button small all"
          :disabled="busy"
          @click="link(unlinked)"
        >
          {{ t('links.linkAll') }}
        </button>
      </template>
    </template>
  </section>
</template>

<style scoped>
.linked-from {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.head {
  margin: 0 0 2px;
  font: var(--type-overline);
  color: var(--ink-muted);
}
.rows {
  margin: 0;
  padding: 0;
  list-style: none;
}
.row {
  display: flex;
  flex: 1;
  align-items: flex-start;
  gap: 8px;
  width: 100%;
  min-width: 0;
  padding: 5px 6px;
  border: 0;
  border-radius: var(--radius-md);
  background: none;
  font: var(--type-ui-body);
  color: var(--ink);
  text-align: left;
  cursor: pointer;
}
.row svg {
  flex: none;
  margin-top: 2px;
  color: var(--ink-muted);
}
.row:hover {
  background: var(--hover);
}
.row:focus-visible,
.toggle:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 1px;
}
.text {
  display: flex;
  flex-direction: column;
  min-width: 0;
  line-height: 1.35;
}
.text b {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-weight: 500;
}
.text small {
  display: -webkit-box;
  overflow: hidden;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  color: var(--ink-muted);
}
.mention {
  display: flex;
  align-items: center;
  gap: 6px;
}
.none {
  margin: 0;
  padding: 2px 6px;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.toggle {
  align-self: flex-start;
  padding: 4px 6px;
  border: 0;
  border-radius: var(--radius-md);
  background: none;
  font: var(--type-ui-body);
  color: var(--ink-muted);
  cursor: pointer;
}
.toggle:hover {
  color: var(--ink);
}
.shiro-button.small {
  flex: none;
  height: 26px;
  padding: 0 10px;
  font: var(--type-ui-meta);
}
.all {
  align-self: flex-start;
  margin-top: 4px;
}
</style>
