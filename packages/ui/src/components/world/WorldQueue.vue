<script setup lang="ts">
import AiButton from '../base/AiButton.vue'
import type { WorldProposal } from '@shiro/core'
import { useI18n } from 'vue-i18n'
import { useWorld } from '../../composables/useWorld'
import { useAiStore } from '../../stores/ai'
import { useWorldScanStore } from '../../stores/worldScan'
import ProposalCard from './ProposalCard.vue'
import ModelNote from '../shell/ModelNote.vue'

// World › Review queue (spec section 9, Scan): what Scan for World proposed, waiting for the
// writer, then what was applied, newest first.
const { t, te } = useI18n()
const scan = useWorldScanStore()
const ai = useAiStore()
const w = useWorld()
const label = (k: string) => (te(`world.fields.${k}`) ? t(`world.fields.${k}`) : k)
const summary = (p: WorldProposal) =>
  Object.entries(p.fields)
    .map(([k, v]) => t('world.scan.field', { label: label(k), value: v }))
    .join(', ') || t(`world.kind.${p.kind}`)
</script>

<template>
  <section class="queue" :aria-label="t('world.scan.queue')">
    <h1>{{ t('world.scan.queue') }}</h1>
    <p class="lede">
      {{ ai.defaultMode !== 'manual' ? t('world.scan.ledeAuto') : t('world.scan.lede') }}
    </p>
    <div v-if="!ai.toolsOff" class="tools">
      <AiButton small :busy="scan.state === 'busy'" @click="scan.scan()">
        {{ scan.state === 'busy' ? t('world.scan.scanning') : t('world.scan.scan') }}
      </AiButton>
      <span v-if="scan.state === 'failed'" class="err" role="alert">{{
        t('world.scan.failed')
      }}</span>
      <ModelNote v-else-if="scan.state === 'no-model'" />
      <span v-else-if="scan.state === 'nothing'" class="muted" role="status">{{
        t('world.scan.nothing')
      }}</span>
    </div>

    <p v-if="!scan.waiting.length" class="muted">{{ t('world.scan.empty') }}</p>
    <ProposalCard v-for="p in scan.waiting" :key="p.id" :proposal="p" />

    <template v-if="scan.applied.length">
      <h2 class="t-section-title">{{ t('world.scan.applied') }}</h2>
      <ul class="log">
        <li v-for="p in scan.applied" :key="p.id">
          <a v-if="p.entry" href="#" @click.prevent="w.openEntry(p.entry)">{{ p.name }}</a>
          <span v-else>{{ p.name }}</span>
          <span class="muted"> · {{ summary(p) }} · {{ p.sceneTitle }}</span>
        </li>
      </ul>
    </template>
  </section>
</template>

<style scoped>
.queue {
  width: 100%;
  max-width: 760px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
h1 {
  margin: 0;
  font: var(--type-display);
  color: var(--ink);
}
h2 {
  margin: 12px 0 0;
}
.lede,
.muted {
  margin: 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.tools {
  display: flex;
  align-items: center;
  gap: 10px;
  font: var(--type-ui-body);
}
.tools .muted {
  font: var(--type-ui-meta);
}
.err {
  color: var(--danger);
}
.log {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 6px;
  font: var(--type-ui-body);
}
.log a {
  color: var(--ink);
}
.log .muted {
  font: var(--type-ui-meta);
}
</style>
