<script setup lang="ts">
import { useMediaQuery } from '@vueuse/core'
import { Focus, PanelRight, PenLine, Timer } from 'lucide-vue-next'
import { DropdownMenuItem, DropdownMenuSeparator } from 'reka-ui'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { phoneCount } from '../../composables/phoneCount'
import { PHONE } from '../../composables/phoneNav'
import { useWriteWay } from '../../composables/useWriteWay'
import { useCommentsStore } from '../../stores/comments'
import { useShiroStore } from '../../stores/shiro'
import { useUiStore } from '../../stores/ui'
import MenuSubRow from '../menu/MenuSubRow.vue'
import ModeItems from '../revise/ModeItems.vue'

// What a computer keeps in Write's header and under its text, as the first rows of a phone's ⋯
// menu: the side panel, focus, the sprint, the way of working and the count. The phone's header
// holds ‹, the place, Shiro and ⋯ only.
const props = defineProps<{ /** There is a page to open beside the text. */ panel?: boolean }>()
const { t, n } = useI18n()
const ui = useUiStore()
const shiro = useShiroStore()
const comments = useCommentsStore()
const phone = useMediaQuery(PHONE)
const { way } = useWriteWay()
const open = computed(() =>
  props.panel && shiro.focus.view === 'write'
    ? comments.forDoc(shiro.focus.scene).filter((c) => !c.resolved).length
    : 0,
)
function count(e: Event) {
  // The menu stays: the next tap shows the next unit.
  e.preventDefault()
  phoneCount.value?.next?.()
}
</script>

<template>
  <template v-if="phone">
    <DropdownMenuItem
      v-if="panel"
      class="shiro-menu-item with-icon"
      data-testid="phone-panel"
      @select="ui.scenePage = true"
      ><PanelRight :size="16" :stroke-width="1.8" aria-hidden="true" />{{
        t('shell.phoneNav.panel')
      }}<span v-if="open" class="mono-count">{{ n(open) }}</span></DropdownMenuItem
    >
    <DropdownMenuItem
      class="shiro-menu-item with-icon"
      data-testid="phone-focus"
      @select="ui.setFocus(true)"
      ><Focus :size="16" :stroke-width="1.8" aria-hidden="true" />{{
        t('shell.focus')
      }}</DropdownMenuItem
    >
    <DropdownMenuItem
      class="shiro-menu-item with-icon"
      data-testid="phone-sprint"
      @select="ui.run('sprint-setup')"
      ><Timer :size="16" :stroke-width="1.8" aria-hidden="true" />{{
        t('shell.startSprint')
      }}</DropdownMenuItem
    >
    <MenuSubRow
      :icon="PenLine"
      :label="`${t('shell.phoneNav.mode')} · ${t(`revise.posture.${way}`)}`"
      testid="phone-mode"
    >
      <ModeItems />
    </MenuSubRow>
    <DropdownMenuItem
      v-if="phoneCount?.text"
      class="shiro-menu-item count"
      data-testid="phone-count"
      @select="count"
      >{{ phoneCount.text }}</DropdownMenuItem
    >
    <slot name="end"><DropdownMenuSeparator class="shiro-menu-sep" /></slot>
  </template>
</template>

<style scoped>
.count {
  color: var(--ink-muted);
}
.mono-count {
  margin-left: auto;
  font: var(--type-mono);
  color: var(--ink-faint);
}
</style>
