<script setup lang="ts">
import { ArrowUpRight } from 'lucide-vue-next'
import { ref, type Component } from 'vue'
import { useRovingList } from '../../composables/useRovingList'
import HomeCrumb from '../shell/HomeCrumb.vue'

// The list of pages in You and Publish. A group has a title and a line under it. You gives its items
// an icon too, because it is long and mixes many subjects; Publish lists plain names. An item can
// carry a count of what is new there, and an `external` item is a quieter row that leads elsewhere
// (an arrow says so), such as Publish's links to the reader list in You. A `note` is a faint second
// line, such as the setting a search found on that page. The `top` slot sits above the groups (You's
// search field).
defineProps<{
  label: string
  groups: {
    title?: string
    hint?: string
    /** Headed by the book's name: Home's house comes first (HomeCrumb), as in Write and the Board. */
    home?: boolean
    items: {
      id: string
      label: string
      icon?: Component
      count?: number
      countLabel?: string
      external?: boolean
      note?: string
    }[]
  }[]
  active: string
}>()
const emit = defineEmits<{ select: [id: string] }>()
const list = ref<HTMLElement>()
useRovingList(list)
</script>

<template>
  <nav ref="list" class="sections" :aria-label="label">
    <slot name="top" />
    <template v-for="(g, gi) in groups" :key="gi">
      <span v-if="g.title" class="nav-group" :class="{ first: gi === 0 }">
        <span v-if="g.home" class="nav-group-head"
          ><HomeCrumb /><span class="t-section-title" :title="g.title">{{ g.title }}</span></span
        >
        <span v-else class="t-section-title" :title="g.title">{{ g.title }}</span>
        <span v-if="g.hint" class="nav-group-hint">{{ g.hint }}</span>
      </span>
      <a
        v-for="item in g.items"
        :key="item.id"
        href="#"
        class="nav-row"
        :class="{ on: item.id === active, external: item.external }"
        :data-section="item.id"
        :aria-current="item.id === active ? 'page' : undefined"
        @click.prevent="emit('select', item.id)"
      >
        <component
          :is="item.icon"
          v-if="item.icon"
          class="icon"
          :size="16"
          :stroke-width="1.8"
          aria-hidden="true"
        />
        <span class="label"
          >{{ item.label
          }}<small v-if="item.note" class="note" data-testid="nav-note">{{
            item.note
          }}</small></span
        >
        <span v-if="item.count" class="count" :aria-label="item.countLabel">{{ item.count }}</span>
        <ArrowUpRight
          v-if="item.external"
          class="arrow"
          :size="14"
          :stroke-width="1.8"
          aria-hidden="true"
        />
      </a>
    </template>
  </nav>
</template>

<style scoped>
.sections {
  flex: 0 0 var(--nav-width);
  display: flex;
  flex-direction: column;
}
.icon {
  flex: none;
  color: var(--ink-faint);
}
.label {
  flex: 1;
  min-width: 0;
}
.note {
  display: block;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
.count {
  flex: none;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
  font-variant-numeric: tabular-nums;
}
.external {
  font: var(--type-ui-meta);
}
.arrow {
  flex: none;
  color: var(--ink-faint);
}
a:hover .arrow {
  color: var(--ink);
}
a:hover .icon,
a.on .icon {
  color: var(--ink);
}
</style>
