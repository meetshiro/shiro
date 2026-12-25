<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useNextScenesStore } from '../../stores/nextScenes'

// Next scenes (AI spec section 3.4): the strip with progress, Pause and Stop while the drafts are
// written in the background. The list of scenes to draft is in the Write bar.
const { t } = useI18n()
const next = useNextScenesStore()
const job = computed(() => next.job)
</script>

<template>
  <div v-if="job" class="next-strip" role="status" aria-live="polite">
    <span>{{
      job.state === 'done' && job.failed.length
        ? t(
            'inline.next.state.doneFailed',
            { done: job.done, total: job.scenes.length, n: job.failed.length },
            job.failed.length,
          )
        : t(`inline.next.state.${job.state}`, {
            done: job.done,
            total: job.scenes.length,
            n: Math.min(job.done + 1, job.scenes.length),
          })
    }}</span>
    <button v-if="job.state === 'running'" type="button" @click="next.pause()">
      {{ t('inline.next.pause') }}
    </button>
    <button v-if="job.state === 'paused'" type="button" @click="next.resume()">
      {{ t('inline.next.resume') }}
    </button>
    <button
      v-if="job.state === 'running' || job.state === 'paused'"
      type="button"
      @click="next.stop()"
    >
      {{ t('inline.next.stop') }}
    </button>
    <button v-else type="button" @click="next.close()">{{ t('inline.close') }}</button>
  </div>
</template>

<style scoped>
.hint {
  margin: 0 0 12px;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.scenes {
  display: grid;
  gap: 4px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.scenes label {
  display: flex;
  align-items: baseline;
  gap: 8px;
  font: var(--type-ui-body);
}
.scenes span {
  color: var(--ink-muted);
  font: var(--type-ui-body);
}
.next-strip {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 12px;
  background: var(--ai-soft);
  color: var(--ai);
  font: var(--type-ui-body);
}
.next-strip button {
  height: 24px;
  padding: 0 10px;
  border: 0;
  border-radius: var(--radius-pill);
  background: transparent;
  color: inherit;
  font: inherit;
  font-weight: 500;
}
.next-strip button:hover {
  background: var(--hover);
}
</style>
