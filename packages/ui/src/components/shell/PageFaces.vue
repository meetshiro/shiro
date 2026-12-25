<script setup lang="ts">
import { inject, onBeforeUnmount } from 'vue'
import PresenceStack from './PresenceStack.vue'
import { PAGE_FACES } from './headerRoom'

// Who is here, in a page's own first row rather than the sheet header's: a World entry's row (its
// star and menu) sits where the floating header's faces would, so the faces join that row, first,
// then the page's own tools (as Write's header reads: people, then tools).
const count = inject(PAGE_FACES, null)
if (count) count.value++
onBeforeUnmount(() => {
  if (count) count.value--
})
</script>

<template>
  <PresenceStack v-if="count" class="page-faces" />
</template>
