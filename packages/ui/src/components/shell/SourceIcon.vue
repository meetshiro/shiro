<script setup lang="ts">
import { Cloud, KeyRound, Laptop } from 'lucide-vue-next'
import type { Source } from './modelSources'

// A source's mark, in its colour: Shiro indigo, the writer's keys ochre, this computer moss.
withDefaults(defineProps<{ source: Source; size?: number }>(), { size: 14 })
</script>

<template>
  <Cloud
    v-if="source === 'cloud'"
    class="source-icon"
    data-source="cloud"
    :size="size"
    :stroke-width="1.8"
    aria-hidden="true"
  />
  <KeyRound
    v-else-if="source === 'keys'"
    class="source-icon"
    data-source="keys"
    :size="size"
    :stroke-width="1.8"
    aria-hidden="true"
  />
  <Laptop
    v-else
    class="source-icon"
    data-source="local"
    :size="size"
    :stroke-width="1.8"
    aria-hidden="true"
  />
</template>

<style>
.source-icon {
  flex: none;
}
.source-icon[data-source='cloud'] {
  color: var(--label-indigo);
}
.source-icon[data-source='keys'] {
  color: var(--label-ochre);
}
.source-icon[data-source='local'] {
  color: var(--label-moss);
}
</style>
