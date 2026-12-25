<script setup lang="ts">
import { claimSources, claimStatus, sourceKey, type Entry } from '@shiro/core'
import { Plus, X } from 'lucide-vue-next'
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuRoot,
  DropdownMenuTrigger,
} from 'reka-ui'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useWorld } from '../../composables/useWorld'

// A Claim: its status (verified, needs a source, disputed) and the Sources it rests on. A claim
// without a source always needs one, whatever was marked before.
const props = defineProps<{ entry: Entry }>()
const { t } = useI18n()
const w = useWorld()

const status = computed(() => claimStatus(props.entry))
const sources = computed(() => {
  const all = w.entries.value.filter((e) => e.kind === 'source')
  return claimSources(props.entry).map((k) => ({
    key: k,
    entry: all.find((e) => sourceKey(e) === k),
  }))
})
const available = computed(() =>
  w.entries.value.filter(
    (e) =>
      e.kind === 'source' && sourceKey(e) && !claimSources(props.entry).includes(sourceKey(e)!),
  ),
)
const setSources = (keys: string[]) =>
  w.update(props.entry.id, { sources: keys.length ? keys : undefined })
</script>

<template>
  <section class="claim">
    <p class="status" :data-status="status">{{ t(`research.claimStatus.${status}`) }}</p>
    <div class="sources">
      <span class="label">{{ t('research.sources') }}</span>
      <span v-if="!sources.length" class="none">{{ t('research.noSources') }}</span>
      <span v-for="s in sources" :key="s.key" class="chip">
        <button v-if="s.entry" type="button" class="open" @click="w.openEntry(s.entry.id)">
          {{ s.entry.name }}
        </button>
        <span v-else>{{ t('research.cite.missing', { key: s.key }) }}</span>
        <button
          type="button"
          class="x"
          :aria-label="t('world.media.remove', { caption: s.entry?.name ?? s.key })"
          @click="setSources(claimSources(entry).filter((k) => k !== s.key))"
        >
          <X :size="14" :stroke-width="1.8" aria-hidden="true" />
        </button>
      </span>
      <DropdownMenuRoot v-if="available.length">
        <DropdownMenuTrigger class="chip add">
          <Plus :size="14" :stroke-width="1.8" aria-hidden="true" />{{ t('research.addSource') }}
        </DropdownMenuTrigger>
        <DropdownMenuPortal>
          <DropdownMenuContent class="shiro-menu" align="start" :side-offset="4">
            <DropdownMenuItem
              v-for="s in available"
              :key="s.id"
              class="shiro-menu-item"
              @select="setSources([...claimSources(entry), sourceKey(s)!])"
              >{{ s.name }}</DropdownMenuItem
            >
          </DropdownMenuContent>
        </DropdownMenuPortal>
      </DropdownMenuRoot>
    </div>
    <div v-if="sources.length" class="actions">
      <button
        type="button"
        class="chip"
        :aria-pressed="status === 'verified'"
        @click="w.update(entry.id, { verdict: status === 'verified' ? undefined : 'verified' })"
      >
        {{ t('research.markVerified') }}
      </button>
      <button
        type="button"
        class="chip"
        :aria-pressed="status === 'disputed'"
        @click="w.update(entry.id, { verdict: status === 'disputed' ? undefined : 'disputed' })"
      >
        {{ t('research.markDisputed') }}
      </button>
    </div>
  </section>
</template>

<style scoped>
.claim {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.status {
  align-self: flex-start;
  margin: 0;
  padding: 3px 10px;
  border-radius: var(--radius-pill);
  font: var(--type-ui-body);
  background: var(--sheet-sunken);
  color: var(--ink);
}
.status[data-status='needs-source'] {
  background: var(--ai-soft);
}
.status[data-status='verified'] {
  color: var(--success);
}
.status[data-status='disputed'] {
  color: var(--warning);
}
.sources,
.actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}
.label {
  width: 144px;
  margin-right: 10px;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.none {
  font: var(--type-ui-body);
  color: var(--ink-faint);
}
.chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 10px;
  border: 0;
  border-radius: var(--radius-pill);
  background: var(--sheet-sunken);
  font: var(--type-ui-body);
  color: var(--ink);
}
button.chip:hover,
.chip.add:hover {
  background: var(--hover);
}
.chip[aria-pressed='true'] {
  background: var(--ink);
  color: var(--on-ink);
}
.open,
.x {
  border: 0;
  padding: 0;
  background: transparent;
  color: inherit;
  font: inherit;
}
.x {
  display: inline-flex;
  color: var(--ink-faint);
}
.x:hover {
  color: var(--ink);
}
</style>
