<script setup lang="ts">
import { onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAiStore, type AnalysisPolicy } from '../../stores/ai'
import { useAnalysisStore } from '../../stores/analysis'
import PublishAnalysis from './PublishAnalysis.vue'

// Publish › Story analysis: how Shiro reads this book in the background, what may read it, then the
// analyzers and Clear. These sync with the project. Which models run for the book, or none, is its
// AI Setup in Settings › Book (docs/ai/setups.md).
const { t } = useI18n()
const ai = useAiStore()
const analysis = useAnalysisStore()
onMounted(() => void ai.discover())

const policies: AnalysisPolicy[] = ['off', 'local', 'any']
</script>

<template>
  <section class="pub" :aria-label="t('publish.sections.ai')">
    <p class="lede">{{ t('publish.ai.lede') }}</p>
    <div class="shiro-islands">
      <section class="shiro-island" data-testid="analysis-when">
        <h3 class="t-section-title">{{ t('analysis.when.title') }}</h3>
        <p class="shiro-island-hint">{{ t('analysis.when.hint') }}</p>
        <div v-for="setting in ['analysis', 'meaning'] as const" :key="setting" class="row">
          <div class="what">
            <b>{{ t(`settings.ai.tasks.${setting}`) }}</b>
            <small>{{ t(`settings.ai.tasks.${setting}Hint`) }}</small>
          </div>
          <div
            class="shiro-segmented"
            role="radiogroup"
            :aria-label="t(`settings.ai.tasks.${setting}`)"
          >
            <button
              v-for="p in policies"
              :key="p"
              type="button"
              role="radio"
              :aria-checked="(ai.project[setting] ?? 'local') === p"
              :class="{ on: (ai.project[setting] ?? 'local') === p }"
              :disabled="!!ai.project.off"
              @click="ai.setProject({ [setting]: p })"
            >
              {{ t(`settings.ai.tasks.analysisValues.${p}`) }}
            </button>
          </div>
        </div>
        <p v-if="analysis.elsewhere" class="note" data-testid="analysis-elsewhere">
          {{ t('analysis.elsewhere') }}
        </p>
      </section>

      <PublishAnalysis />
    </div>
  </section>
</template>

<style scoped src="./publish.css"></style>
<style scoped>
.shiro-segmented {
  flex: none;
}
.note {
  margin: 8px 0 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
</style>
