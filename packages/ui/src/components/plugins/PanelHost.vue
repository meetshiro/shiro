<script setup lang="ts">
import {
  DialogClose,
  DialogContent,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
} from 'reka-ui'
import { X } from 'lucide-vue-next'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useMediaQuery } from '@vueuse/core'
import { usePluginsStore } from '../../stores/plugins'
import PluginPanel from './PluginPanel.vue'

// Plugin panels opened by a command: a sheet over the lens, or a dialog for a short flow
// (plugins spec section 7.3). On the phone, HTML panels open full screen.
const { t, locale } = useI18n()
const plugins = usePluginsStore()
const phone = useMediaQuery('(max-width: 699px)')

const places = computed(() =>
  (['sheet', 'dialog'] as const).flatMap((where) => {
    const key = plugins.opened[where]
    const x = key ? plugins.panelOf(key) : undefined
    if (!key || !x) return []
    return [
      {
        where,
        key,
        title: locale.value === 'fr' && x.panel.titleFr ? x.panel.titleFr : x.panel.title,
        full: phone.value && !!x.panel.html,
      },
    ]
  }),
)
</script>

<template>
  <DialogRoot
    v-for="p in places"
    :key="p.where"
    :open="true"
    @update:open="(o) => !o && plugins.closePanel(p.where)"
  >
    <DialogPortal>
      <DialogOverlay class="shiro-overlay" />
      <DialogContent
        class="shiro-dialog plugin-place"
        :class="[p.where, { full: p.full }]"
        :data-testid="`plugin-${p.where}`"
      >
        <header>
          <DialogTitle class="shiro-dialog-title">{{ p.title }}</DialogTitle>
          <DialogClose class="close" :aria-label="t('plugins.panel.close')">
            <X :size="16" :stroke-width="1.8" aria-hidden="true" />
          </DialogClose>
        </header>
        <PluginPanel :panel-key="p.key" fill class="body" />
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style scoped>
.plugin-place {
  display: flex;
  flex-direction: column;
  padding: 0;
  overflow: hidden;
}
.plugin-place.sheet {
  width: min(880px, calc(100 * var(--vw) - 32px));
  max-width: none;
  height: min(720px, calc(100 * var(--vh) - 64px));
}
.plugin-place.dialog {
  width: min(480px, calc(100 * var(--vw) - 32px));
  max-height: calc(100 * var(--vh) - 64px);
}
.plugin-place.full {
  inset: 0;
  width: calc(100 * var(--vw));
  height: calc(100 * var(--dvh));
  max-height: none;
  border-radius: 0;
  transform: none;
}
header {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 12px 16px 0;
}
header .shiro-dialog-title {
  flex: 1;
  margin: 0;
}
.close {
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  padding: 0;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink-muted);
}
.close:hover {
  background: var(--hover);
}
.body {
  flex: 1;
  min-height: 0;
}
</style>
