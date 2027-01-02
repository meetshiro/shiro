<script setup lang="ts">
import { useMediaQuery } from '@vueuse/core'
import { MoreHorizontal } from 'lucide-vue-next'
import {
  DropdownMenuContent,
  DropdownMenuPortal,
  DropdownMenuRoot,
  DropdownMenuTrigger,
} from 'reka-ui'
import { useI18n } from 'vue-i18n'
import { PHONE } from '../../composables/phoneNav'
import PhoneWriteItems from './PhoneWriteItems.vue'

// The phone's ⋯ on a page of Write with no scene of its own in view (the book's title, a part, a
// chapter): what PhoneWriteItems holds, and nothing else.
defineProps<{ panel?: boolean }>()
const { t } = useI18n()
const phone = useMediaQuery(PHONE)
</script>

<template>
  <Teleport v-if="phone" to="#write-title-tools" defer>
    <DropdownMenuRoot>
      <DropdownMenuTrigger class="trigger tap" :aria-label="t('scenePage.actions')">
        <MoreHorizontal :size="16" :stroke-width="1.8" aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuPortal>
        <DropdownMenuContent class="shiro-menu" align="end" :side-offset="6">
          <PhoneWriteItems :panel="panel"
            ><template #end><span /></template
          ></PhoneWriteItems>
        </DropdownMenuContent>
      </DropdownMenuPortal>
    </DropdownMenuRoot>
  </Teleport>
</template>

<style scoped>
.trigger {
  flex: none;
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink-muted);
}
</style>
