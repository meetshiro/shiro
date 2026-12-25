<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAiStore } from '../../stores/ai'
import { useReportStore } from '../../stores/report'

// In the Pass panel: the manuscript report, one click from a pass. It reads the book as an editor
// would before the writer picks what to revise, and shows the last report with its date, or the
// run under way.
const { t, d } = useI18n()
const ai = useAiStore()
const report = useReportStore()

const last = computed(() => report.runs[0] ?? null)
const findings = computed(() => last.value?.findings.length ?? 0)
</script>

<template>
  <section v-if="!ai.toolsOff" class="report-card" data-testid="report-card">
    <div class="text">
      <p class="title">{{ t('report.card.title') }}</p>
      <p v-if="!last" class="muted">{{ t('report.card.lead') }}</p>
      <p v-else-if="last.state === 'done'" class="muted">
        {{ t('report.card.last', { day: d(new Date(last.at), 'short'), n: findings }, findings) }}
      </p>
      <p v-else class="muted">{{ t(`report.state.${last.state}`) }}</p>
    </div>
    <div class="acts">
      <button
        v-if="last"
        type="button"
        class="link"
        data-testid="report-open"
        @click="report.viewing = last.id"
      >
        {{ t('report.card.open') }}
      </button>
      <button
        type="button"
        class="shiro-button"
        data-testid="report-read"
        :disabled="!!report.running"
        @click="report.starting = {}"
      >
        {{ last ? t('report.card.again') : t('report.card.read') }}
      </button>
    </div>
  </section>
</template>

<style scoped>
.report-card {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  margin: var(--space-3) var(--space-3) 0;
  padding: var(--space-3);
  border-radius: var(--radius-card);
  background: var(--ai-soft);
}
.text {
  min-width: 0;
}
.title {
  margin: 0;
  font: var(--type-ui-body-strong);
  color: var(--ai);
}
.muted {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.acts {
  display: flex;
  align-items: center;
  gap: var(--space-3);
}
.link:hover {
  color: var(--ink);
}
button:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 1px;
}
</style>
