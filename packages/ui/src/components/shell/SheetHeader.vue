<script setup lang="ts">
import { useI18n } from 'vue-i18n'

// The sheet's header row: the project's name and its menu on the left (the lead slot, on the
// desktop), quiet controls on the right. Only views that the rest of the screen does not name add a
// crumb after it: several scenes read as one text, a new tab. The Board, a scene, a note or
// a World entry adds none: its tab, its title and the outline already say what it is.
defineProps<{ crumbs: string[] }>()
const { t } = useI18n()
</script>

<template>
  <header class="sheet-header">
    <template v-if="$slots.lead">
      <slot name="lead" />
      <span v-if="crumbs.length" class="sep" aria-hidden="true">/</span>
    </template>
    <nav v-if="crumbs.length" class="crumbs" :aria-label="t('shell.breadcrumb')">
      <template v-for="(c, i) in crumbs" :key="i">
        <span v-if="i > 0" class="sep" aria-hidden="true">/</span>
        <span
          :class="i === crumbs.length - 1 ? 'here' : 'up'"
          :aria-current="i === crumbs.length - 1 ? 'location' : undefined"
          >{{ c }}</span
        >
      </template>
    </nav>
    <slot name="crumb" />
    <span class="spacer" />
    <slot />
  </header>
</template>

<style scoped>
/* A container, so the controls a lens puts here can be compact when the sheet is narrow, whatever
   makes it so: the window, or the Shiro panel beside it. */
.sheet-header {
  container: sheet-header / inline-size;
  display: flex;
  align-items: center;
  gap: 6px;
  height: var(--sheet-header-h, 52px);
  padding: 0 var(--header-end, 12px) 0 var(--sheet-header-inset);
  flex: none;
  transition:
    opacity 400ms var(--ease),
    padding-right var(--dur-drawer) var(--ease);
}
.crumbs {
  display: flex;
  gap: 6px;
  min-width: 0;
  overflow: hidden;
  font: var(--type-ui-body);
  white-space: nowrap;
}
.up {
  color: var(--ink-faint);
}
.sep {
  color: var(--line-strong);
}
.here {
  color: var(--ink);
  overflow: hidden;
  text-overflow: ellipsis;
}
.spacer {
  flex: 1;
}
</style>
