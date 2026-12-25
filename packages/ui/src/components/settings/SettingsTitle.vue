<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { SETTINGS_ICONS } from './settingsIcons'

// A You page's title, led by the same icon as its row in the list, so the page reads as the row
// opened. A page can say more after its name (Models: "for Balanced").
const props = defineProps<{ section: string; label?: string }>()
const { t } = useI18n()
const icon = computed(() => SETTINGS_ICONS[props.section])
</script>

<template>
  <h2 class="t-scene-title settings-title">
    <component
      :is="icon"
      v-if="icon"
      class="mark"
      :size="30"
      :stroke-width="1.5"
      aria-hidden="true"
    />
    <span>{{ label ?? t(`settings.sections.${section}`) }}</span>
    <!-- More of the title: Models says which AI Setup it edits. -->
    <slot />
  </h2>
</template>

<style scoped>
.settings-title {
  display: flex;
  align-items: center;
  gap: 14px;
  margin: 0;
}
.mark {
  flex: none;
  color: currentColor;
}
</style>
