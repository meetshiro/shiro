<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useBackend } from '../../backend/types'

// Settings › Appearance on iPhone and iPad: the app's icon on the Home Screen, the heron as it is or
// in one of the seasons of the Home pond. The system says it changed with a line of its own.
const { t } = useI18n()
const native = useBackend().native
const current = ref<string | null>(null)
const choices = native ? [null, ...native.icons.names] : []
onMounted(async () => {
  current.value = (await native?.icons.current().catch(() => null)) ?? null
})
async function pick(name: string | null) {
  if (!native || name === current.value) return
  try {
    await native.icons.set(name)
    current.value = name
  } catch {
    // Refused (the system asks one change at a time): the icon stays as it was.
  }
}
const label = (name: string | null) => t(`settings.appearance.icons.${name ?? 'heron'}`)
</script>

<template>
  <div v-if="native" class="row">
    <div>
      <b id="app-icon-label">{{ t('settings.appearance.icon') }}</b>
      <small>{{ t('settings.appearance.iconHint') }}</small>
    </div>
    <div class="shiro-segmented" role="radiogroup" aria-labelledby="app-icon-label">
      <button
        v-for="c in choices"
        :key="c ?? 'heron'"
        type="button"
        role="radio"
        :aria-checked="current === c"
        :class="{ on: current === c }"
        :data-testid="`app-icon-${c ?? 'heron'}`"
        @click="pick(c)"
      >
        {{ label(c) }}
      </button>
    </div>
  </div>
</template>
