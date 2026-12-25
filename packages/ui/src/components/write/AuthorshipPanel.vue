<script setup lang="ts">
import { AUTHOR_KINDS, type AuthorKind, type AuthorTally } from '@shiro/core'
import { Play } from 'lucide-vue-next'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { KIND_COLOR, percentOf } from '../../authorship'
import { useLive } from '../../composables/useLive'
import { useUiStore, type WhoWrote } from '../../stores/ui'
import { useWorkspaceStore } from '../../stores/workspace'

// How the text on the sheet arrived, in its section of the scene page. Opening the section colours
// the text; closing it takes the colours off. A row per origin says what it means and how much of
// the text it is, and a click brings that origin forward. The whole project's record is in Publish.
// Cloud projects also choose here whose edits show.
const props = defineProps<{ tally: AuthorTally; canReplay: boolean }>()
const emit = defineEmits<{ replay: [] }>()
const { t } = useI18n()
const ui = useUiStore()
const live = useLive()
const router = useRouter()
const workspace = useWorkspaceStore()

const WHO_WROTE: WhoWrote[] = ['off', 'others', 'everyone']
const tally = computed(() => props.tally)
const total = computed(() => AUTHOR_KINDS.reduce((n, k) => n + tally.value[k], 0))
const kinds = computed(() => AUTHOR_KINDS.filter((k) => tally.value[k] > 0))
const num = (x: number) => x.toLocaleString(workspace.vault?.project.language ?? 'en')
/** Every word predates the record: nothing to explain by origin, and nothing to play back. */
const unrecorded = computed(() => total.value > 0 && tally.value.unrecorded === total.value)

function focus(k: AuthorKind) {
  ui.setAuthorship({ focus: ui.authorship.focus === k ? null : k })
}
onBeforeUnmount(() => ui.setAuthorship({ focus: null }))
const announce = ref('')
watch(
  () => ui.authorship.focus,
  (k) =>
    (announce.value = k ? t('authorship.dock.focused', { kind: t(`authorship.kinds.${k}`) }) : ''),
)
const openReport = () =>
  void router.push({
    name: 'lens',
    params: { projectId: workspace.currentId, lens: 'publish' },
  })
</script>

<template>
  <aside class="au-panel" :aria-label="t('authorship.title')" data-testid="authorship-panel">
    <div
      class="bar"
      role="img"
      :aria-label="
        kinds
          .map((k) =>
            t('authorship.dock.share', {
              kind: t(`authorship.kinds.${k}`),
              percent: percentOf(tally[k], total),
            }),
          )
          .join(', ')
      "
    >
      <span
        v-for="k in kinds"
        :key="k"
        class="seg"
        :class="{ faded: ui.authorship.focus && ui.authorship.focus !== k }"
        :style="{ flexGrow: tally[k], background: KIND_COLOR[k] }"
      />
    </div>

    <p v-if="!total" class="empty">{{ t('authorship.dock.empty') }}</p>
    <div v-else-if="unrecorded" class="none" data-testid="authorship-none">
      <p class="none-title">{{ t('authorship.panel.noneTitle') }}</p>
      <p class="empty">{{ t('authorship.panel.noneText') }}</p>
    </div>
    <ul v-else class="rows">
      <li v-for="k in kinds" :key="k">
        <button
          type="button"
          class="row"
          :class="{ on: ui.authorship.focus === k }"
          :aria-pressed="ui.authorship.focus === k"
          :title="t('authorship.dock.words', { n: num(tally[k]) }, tally[k])"
          :data-kind="k"
          @click="focus(k)"
        >
          <span class="dot" :style="{ background: KIND_COLOR[k] }" aria-hidden="true" />
          <span class="what">
            {{ t(`authorship.kinds.${k}`) }}
            <small>{{ t(`authorship.hints.${k}`) }}</small>
          </span>
          <span class="pc">{{ t('authorship.percent', { n: percentOf(tally[k], total) }) }}</span>
        </button>
      </li>
    </ul>

    <div class="acts">
      <button
        v-if="canReplay && total && !unrecorded"
        type="button"
        class="shiro-button"
        data-testid="authorship-replay"
        @click="emit('replay')"
      >
        <Play :size="14" :stroke-width="1.8" aria-hidden="true" />{{ t('authorship.replay.open') }}
      </button>
      <button
        type="button"
        class="shiro-button"
        data-testid="authorship-report"
        @click="openReport"
      >
        {{ t('authorship.panel.report') }}
      </button>
    </div>

    <fieldset v-if="live.on.value" class="who" data-testid="who-wrote">
      <legend class="shiro-group-label">{{ t('whoWrote.title') }}</legend>
      <label v-for="m in WHO_WROTE" :key="m">
        <input
          type="radio"
          name="who-wrote"
          :value="m"
          :checked="ui.authorship.whoWrote === m"
          :data-testid="`who-wrote-${m}`"
          @change="ui.setAuthorship({ whoWrote: m })"
        />
        {{ t(`whoWrote.${m}`) }}
      </label>
    </fieldset>
    <span class="sr-only" aria-live="polite">{{ announce }}</span>
  </aside>
</template>

<style scoped>
.au-panel {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  min-height: 0;
  padding: 0 var(--space-4) 24px;
}
.bar {
  flex: none;
  display: flex;
  gap: 2px;
  height: 8px;
  overflow: hidden;
  border-radius: var(--radius-pill);
  background: var(--sheet-sunken);
}
.seg {
  flex-basis: 0;
  min-width: 3px;
  transition:
    flex-grow 300ms ease,
    opacity 160ms;
}
.seg.faded {
  opacity: 0.25;
}
.rows {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.row {
  display: flex;
  align-items: flex-start;
  gap: var(--space-2);
  width: 100%;
  padding: 6px 8px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink);
  font: var(--type-ui-body);
  text-align: left;
}
.row:hover {
  background: var(--hover);
}
.row.on {
  background: var(--sheet-sunken);
}
.dot {
  flex: none;
  width: 8px;
  height: 8px;
  margin-top: 6px;
  border-radius: 50%;
}
.what {
  flex: 1;
  min-width: 0;
}
.what small {
  display: block;
  font: var(--type-ui-meta);
  font-size: 13px;
  line-height: 16px;
  color: var(--ink-faint);
}
.pc {
  flex: none;
  font: var(--type-mono-count);
  color: var(--ink-muted);
  font-variant-numeric: tabular-nums;
}
.none-title {
  margin: 0 0 var(--space-1);
  font: var(--type-ui-body-strong);
}
.empty {
  margin: 0;
  font: var(--type-ui-body);
  color: var(--ink-faint);
}
.acts {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}
.acts .shiro-button {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.who {
  margin: 0;
  padding: var(--space-3) 0 0;
  border: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
  font: var(--type-ui-body);
}
.who label {
  display: flex;
  align-items: flex-start;
  gap: var(--space-2);
}
button:focus-visible,
input:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
}
@media (prefers-reduced-motion: reduce) {
  .seg {
    transition: none;
  }
}
</style>
