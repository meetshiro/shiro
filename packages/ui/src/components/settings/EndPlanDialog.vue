<script setup lang="ts">
import { Check, Minus } from 'lucide-vue-next'
import { computed, nextTick, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'

// Ending a plan, in the app (payment experience, question 6): it stops at the end of the time
// paid for, never at once. The dialog says that date, what stays and what stops, with Keep first
// and the end second. Core has no AI credits to lose, so its list says so.
const props = defineProps<{ plan: string; date: string; core: boolean; busy: boolean }>()
const emit = defineEmits<{ keep: []; end: [] }>()
const { t } = useI18n()

const stays = computed(() =>
  (['books', 'sync', 'credits'] as const).map((k) => t(`pay.end.staysList.${k}`)),
)
// Core has no AI credits of its own to lose.
const stops = computed(() =>
  (props.core ? (['history', 'people'] as const) : (['credits', 'history', 'people'] as const)).map(
    (k) => t(`pay.end.stopsList.${k}`),
  ),
)
const keep = ref<HTMLButtonElement | null>(null)
onMounted(() => void nextTick(() => keep.value?.focus()))
</script>

<template>
  <div
    class="veil"
    role="dialog"
    aria-modal="true"
    aria-labelledby="end-plan-title"
    data-testid="end-plan"
    @keydown.escape="emit('keep')"
    @click.self="emit('keep')"
  >
    <div class="sheet">
      <h2 id="end-plan-title" class="title">{{ t('pay.end.title', { plan }) }}</h2>
      <p class="body">{{ t('pay.end.body', { date }) }}</p>
      <div class="cols">
        <div>
          <span class="kicker">{{ t('pay.end.stays') }}</span>
          <ul>
            <li v-for="s in stays" :key="s">
              <Check :size="15" :stroke-width="2" class="yes" aria-hidden="true" />{{ s }}
            </li>
          </ul>
        </div>
        <div>
          <span class="kicker">{{ t('pay.end.stops') }}</span>
          <ul>
            <li v-for="s in stops" :key="s">
              <Minus :size="15" :stroke-width="2" class="no" aria-hidden="true" />{{ s }}
            </li>
          </ul>
        </div>
      </div>
      <div class="acts">
        <button
          ref="keep"
          type="button"
          class="shiro-button primary"
          data-testid="end-plan-keep"
          @click="emit('keep')"
        >
          {{ t('pay.end.keep', { plan }) }}
        </button>
        <button
          type="button"
          class="shiro-button"
          :disabled="busy"
          data-testid="end-plan-confirm"
          @click="emit('end')"
        >
          {{ t('pay.end.confirm', { date }) }}
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.veil {
  position: fixed;
  inset: 0;
  z-index: 92;
  display: grid;
  place-items: center;
  padding: 16px;
  background: var(--scrim);
}
.sheet {
  display: grid;
  gap: 12px;
  width: min(480px, 100%);
  padding: 22px 22px 18px;
  border-radius: var(--radius-card);
  background: var(--lift);
  box-shadow:
    0 0 0 1px var(--edge),
    var(--shadow-float);
  color: var(--ink);
}
.title {
  margin: 0;
  font: 500 24px/30px var(--font-serif);
}
.body {
  margin: 0;
  font: var(--type-ui-body);
  line-height: 21px;
  color: var(--ink-muted);
}
.cols {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 16px;
  padding: 14px 0;
  border-block: 1px solid var(--edge);
}
.kicker {
  font: var(--type-ui-caption);
  color: var(--ink-faint);
}
ul {
  display: grid;
  gap: 8px;
  margin: 8px 0 0;
  padding: 0;
  list-style: none;
  font: var(--type-ui-body);
  line-height: 19px;
}
li {
  display: grid;
  grid-template-columns: 18px 1fr;
  align-items: start;
}
li :deep(svg) {
  margin-top: 2px;
}
.yes {
  color: var(--moss, var(--ink));
}
.no {
  color: var(--ink-faint);
}
.acts {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  justify-content: flex-end;
}
@media (max-width: 480px) {
  .cols {
    grid-template-columns: 1fr;
  }
}
</style>
