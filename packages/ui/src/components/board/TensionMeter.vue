<script setup lang="ts">
import { RATING_MAX } from '@shiro/core'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

// A scene's tension (1 to 10) as ten steps, lit up to its value (docs/board, "Tension"). Cards
// and Compact rows draw the same meter; a row's is smaller.
const props = defineProps<{
  value: number
  /** The tension field's name, for its label. */
  name: string
  small?: boolean
}>()
const { t } = useI18n()
const text = computed(() => t('fields.ratingValue', { n: props.value, max: RATING_MAX }))
</script>

<template>
  <span
    class="tension"
    :class="{ small }"
    role="meter"
    :aria-label="name"
    aria-valuemin="1"
    :aria-valuemax="RATING_MAX"
    :aria-valuenow="value"
    :aria-valuetext="text"
    :title="`${name}: ${text}`"
    ><i v-for="k in RATING_MAX" :key="k" :class="{ on: k <= value }"
  /></span>
</template>

<style scoped>
.tension {
  display: inline-flex;
  flex: none;
  gap: 2px;
}
.tension i {
  width: 4px;
  height: 10px;
  border-radius: 1px;
  background: var(--line-strong);
}
.tension i.on {
  background: var(--label-vermilion);
}
.tension.small {
  gap: 1px;
}
.tension.small i {
  width: 3px;
  height: 8px;
}
</style>
