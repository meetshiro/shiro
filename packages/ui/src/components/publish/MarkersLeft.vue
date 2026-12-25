<script setup lang="ts">
import type { SceneMarkers } from '@shiro/core'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { useWorkspaceStore } from '../../stores/workspace'

// The markers left in what the book compiles, where they are: each opens its scene in Write with
// the marker selected. Shown before export and under the KDP checklist's row.
const props = withDefaults(
  defineProps<{ list: SceneMarkers[]; open?: boolean; limit?: number }>(),
  {
    open: false,
    limit: 50,
  },
)
const { t } = useI18n()
const router = useRouter()
const workspace = useWorkspaceStore()
const showing = ref(props.open)

const total = computed(() => props.list.reduce((n, s) => n + s.markers.length, 0))
/** The first `limit` markers, still by scene. */
const shown = computed(() => {
  let left = props.limit
  const out: SceneMarkers[] = []
  for (const s of props.list) {
    if (left <= 0) break
    const markers = s.markers.slice(0, left)
    left -= markers.length
    out.push({ ...s, markers })
  }
  return out
})
const more = computed(() => total.value - Math.min(total.value, props.limit))

function go(scene: string, m: SceneMarkers['markers'][number]) {
  void router.push({
    name: 'lens',
    params: { projectId: workspace.currentId!, lens: 'write' },
    query: m.kind === 'suggestion' ? { scene, q: m.text } : { scene, q: m.text, mk: String(m.nth) },
  })
}
const short = (s: string) => (s.length > 70 ? `${s.slice(0, 70)}…` : s) || '…'
</script>

<template>
  <div v-if="total" class="markers-left" data-testid="markers-left">
    <p class="head">
      <b>{{ t('markers.left', { n: total }, total) }}</b>
      <button type="button" class="link" :aria-expanded="showing" @click="showing = !showing">
        {{ showing ? t('markers.hide') : t('markers.show') }}
      </button>
    </p>
    <template v-if="showing">
      <p class="hint">{{ t('markers.leftHint') }}</p>
      <ul>
        <li v-for="s in shown" :key="s.id">
          <span class="scene">{{ s.title || t('write.untitled') }}</span>
          <a
            v-for="m in s.markers"
            :key="m.at"
            href="#"
            class="marker"
            data-testid="marker-left"
            @click.prevent="go(s.id, m)"
          >
            <span class="kind" :data-color="m.color">{{ t(`markers.kinds.${m.kind}`) }}</span>
            {{ short(m.text) }}
          </a>
        </li>
      </ul>
      <p v-if="more" class="hint">{{ t('markers.more', { n: more }) }}</p>
    </template>
  </div>
</template>

<style scoped>
.markers-left {
  margin: 6px 0 12px;
  padding: 10px 12px;
  border-left: 3px solid var(--warning);
  border-radius: var(--radius-sm);
  background: var(--paper-sunken);
  font: var(--type-ui-body);
  color: var(--ink);
}
.head {
  display: flex;
  align-items: baseline;
  gap: 10px;
  margin: 0;
}
.hint {
  margin: 6px 0;
  color: var(--ink-muted);
}
ul {
  margin: 0;
  padding: 0;
  list-style: none;
}
li {
  margin: 6px 0;
}
.scene {
  display: block;
  font: var(--type-overline);
  color: var(--ink-muted);
}
.marker {
  display: block;
  padding: 2px 0;
  color: var(--ink);
  text-decoration: none;
}
.marker:hover,
.marker:focus-visible {
  text-decoration: underline;
}
.kind {
  margin-right: 6px;
  color: var(--ink-muted);
}
</style>
