<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { MAKE_PHASES, useStartStore, type MakePhase } from '../../stores/start'

// Make the book (docs/start-with-ai, "Make the book"): the cover stays in the rail and Shiro says
// each step in the middle of the sheet (2026-12-03: the cover going back and forth was
// too much). The steps are listed here for screen readers, the one being made marked; each is
// read out as it comes by Shiro's line over them (ShiroVoice), the sheet's one live region.
const { t } = useI18n()
const start = useStartStore()
const at = computed(() => MAKE_PHASES.indexOf(start.made ?? 'book'))

function label(p: MakePhase): string {
  const nf = !start.fiction
  if (p === 'cast') return t(nf ? 'start.phases.castNonFiction' : 'start.phases.cast')
  if (p === 'notes') return t(nf ? 'start.phases.notesNonFiction' : 'start.phases.notes')
  // The style picked could not be made: what the book takes instead.
  if (p === 'style' && start.makeLog.styleMissed)
    return start.makeLog.style
      ? t('start.phases.styleMissed', { name: start.makeLog.style })
      : t('start.phases.styleMissedNone')
  return t(`start.phases.${p}`)
}
</script>

<template>
  <ol class="sr-only" data-testid="start-making" :aria-label="t('start.making')">
    <li
      v-for="(p, i) in MAKE_PHASES"
      :key="p"
      :data-state="at > i ? 'done' : start.made === p ? 'now' : 'next'"
      :aria-current="start.made === p ? 'step' : undefined"
      :data-testid="`start-making-${p}`"
    >
      {{ label(p) }}
    </li>
  </ol>
</template>
