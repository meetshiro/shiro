<script setup lang="ts">
/**
 * What one collaborator changed in the book lately, newest first, under their face in the
 * header: an outside agent (by its name) or a co-author (by their name in the history), the same
 * list for both. Each row says the scene and how many words came or went, with Go and Undo (as
 * History's own Undo, so it keeps what was typed since). A row in progress stays on top while the
 * agent writes there.
 */
import { Undo2 } from 'lucide-vue-next'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import type { ChangeRow } from '../../composables/agentNews'
import { useAgentNewsStore } from '../../stores/agentNews'
import { useWorkspaceStore } from '../../stores/workspace'

const props = defineProps<{
  who: { agent: string } | { person: string }
  /** The scene it is writing in now, if any. */
  writingIn?: string | null
}>()
const emit = defineEmits<{ go: [id: string, kind: 'scene' | 'entry'] }>()

const { t, n, locale } = useI18n()
const agentNews = useAgentNewsStore()
const workspace = useWorkspaceStore()

const rows = computed(() => agentNews.changesBy(props.who))
const titleOf = (id: string, fallback: string) => {
  void workspace.version
  return workspace.vault?.node(id)?.title || fallback || t('write.untitled')
}
/** A row's name: its scene's title, or its Notebook page's name as it is now. */
const nameOf = (r: ChangeRow) => {
  if (r.kind !== 'entry') return titleOf(r.scene, r.title)
  void workspace.worldVersion
  return workspace.world?.get(r.scene)?.name || r.title
}
/** What a row changed, before when: words, details by name, or the page. */
function what(r: ChangeRow) {
  if (r.kind === 'text') return words(r.words)
  if (r.kind === 'details')
    return new Intl.ListFormat(locale.value, { type: 'conjunction' }).format(
      (r.fields ?? []).map((k) => agentNews.fieldName(k) ?? k),
    )
  return t(`collabChanges.page.${r.page ?? 'changed'}`)
}
/** Whether Go can open it: a scene still in the book, a page not in the trash. */
const canGo = (r: ChangeRow) => {
  if (r.kind !== 'entry') return !!workspace.vault?.node(r.scene)
  return r.page !== 'trashed' && !!workspace.world?.get(r.scene)
}
const nowTitle = computed(() => (props.writingIn ? titleOf(props.writingIn, '') : null))

function ago(at: string) {
  const min = Math.round((Date.now() - Date.parse(at)) / 60000)
  if (min < 1) return t('collabChanges.justNow')
  const [v, unit] = min < 60 ? [min, 'minute'] : [Math.round(min / 60), 'hour']
  return new Intl.RelativeTimeFormat(locale.value, { numeric: 'auto', style: 'short' }).format(
    -v,
    unit as Intl.RelativeTimeFormatUnit,
  )
}
const words = (w: number) =>
  w === 0
    ? t('collabChanges.sameLength')
    : t(w > 0 ? 'collabChanges.added' : 'collabChanges.removed', { n: n(Math.abs(w), 'count') })

const busy = ref<string | null>(null)
const failed = ref<string | null>(null)
async function undo(entry: string) {
  if (busy.value) return
  busy.value = entry
  failed.value = null
  try {
    if (!(await agentNews.undoChange(entry))) failed.value = entry
  } finally {
    busy.value = null
  }
}
</script>

<template>
  <div v-if="rows.length || nowTitle" class="cc" data-testid="collab-changes">
    <p class="cc-head">{{ t('collabChanges.title') }}</p>
    <ul class="cc-list">
      <li v-if="nowTitle && writingIn" class="cc-row now" data-testid="collab-change-now">
        <span class="cc-scene">{{ nowTitle }}</span>
        <span class="cc-meta">{{ t('collabChanges.writing') }}</span>
        <span class="cc-acts">
          <button
            type="button"
            class="shiro-button small quiet cc-go"
            @click="emit('go', writingIn, 'scene')"
          >
            {{ t('collabChanges.go') }}
          </button>
        </span>
      </li>
      <li
        v-for="r in rows"
        :key="`${r.entry}:${r.kind}:${r.scene}`"
        class="cc-row"
        :class="{ undone: r.undone }"
        data-testid="collab-change"
      >
        <span class="cc-scene">{{ nameOf(r) }}</span>
        <span class="cc-meta">
          {{
            r.undone
              ? t('collabChanges.undone')
              : failed === r.entry
                ? t('collabChanges.cannotUndo')
                : `${what(r)} · ${ago(r.at)}`
          }}
        </span>
        <span class="cc-acts">
          <button
            v-if="canGo(r)"
            type="button"
            class="shiro-button small quiet cc-go"
            @click="emit('go', r.scene, r.kind === 'entry' ? 'entry' : 'scene')"
          >
            {{ t('collabChanges.go') }}
          </button>
          <button
            v-if="!r.undone && r.kind === 'text'"
            type="button"
            class="shiro-button small quiet"
            :disabled="!!busy"
            data-testid="collab-change-undo"
            @click="undo(r.entry)"
          >
            <Undo2 :size="14" :stroke-width="1.8" aria-hidden="true" />{{ t('collabChanges.undo') }}
          </button>
        </span>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.cc {
  display: grid;
  gap: 4px;
  min-width: 0;
}
.cc-head {
  margin: 0;
  color: var(--ink-muted);
  font: var(--type-ui-caption);
}
.cc-list {
  display: grid;
  max-height: 260px;
  margin: 0;
  padding: 0;
  overflow-y: auto;
  list-style: none;
}
.cc-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 0 8px;
  padding: 6px 0;
  border-top: 1px solid var(--edge);
}
.cc-scene {
  overflow: hidden;
  font-weight: 500;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.now .cc-scene::before {
  content: '';
  display: inline-block;
  width: 6px;
  height: 6px;
  margin-right: 6px;
  border-radius: var(--radius-pill);
  background: var(--agent, var(--peer, var(--ai)));
  vertical-align: 1px;
  animation: cc-pulse 1.4s ease-in-out infinite;
}
.cc-meta {
  grid-column: 1;
  color: var(--ink-faint);
  font: var(--type-ui-caption);
  font-variant-numeric: tabular-nums;
}
.cc-acts {
  grid-row: 1 / span 2;
  grid-column: 2;
  display: flex;
  align-items: center;
  gap: 2px;
}
.cc-go {
  color: var(--agent, var(--peer, var(--ai)));
}
.undone .cc-scene {
  color: var(--ink-faint);
  text-decoration: line-through;
}
@keyframes cc-pulse {
  50% {
    opacity: 0.35;
  }
}
@media (prefers-reduced-motion: reduce) {
  .now .cc-scene::before {
    animation: none;
  }
}
</style>
