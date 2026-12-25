<script setup lang="ts">
import { localDay } from '@shiro/core'
import { ChevronLeft, ChevronRight } from 'lucide-vue-next'
import { PopoverAnchor, PopoverContent, PopoverPortal, PopoverRoot } from 'reka-ui'
import { computed, nextTick, ref, useTemplateRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { returnFocusTo } from '../../composables/focusReturn'

// Publish › Goals: the deadline as a date in words. A click opens Shiro's own calendar (the same on
// every system), with quick picks above it and No deadline under it. Weeks start on Monday, as the
// writing days do.
defineOptions({ inheritAttrs: false })
const props = defineProps<{ value: string | undefined; label: string }>()
const emit = defineEmits<{ save: [value: string | undefined]; close: [] }>()
const { t, d, locale } = useI18n()

const open = ref(false)
const button = useTemplateRef<HTMLButtonElement>('button')
const grid = useTemplateRef<HTMLElement>('grid')
const at = (iso: string) => new Date(`${iso}T12:00:00`)
const today = computed(() => localDay())

/** The month on screen, as its first day. */
const month = ref(new Date())
function setOpen(v: boolean) {
  if (v) {
    const from = props.value ? at(props.value) : new Date()
    month.value = new Date(from.getFullYear(), from.getMonth(), 1, 12)
  }
  open.value = v
  if (!v) emit('close')
}
/** Opens the calendar: a "+" chip that just showed this row calls it. */
async function edit() {
  await nextTick()
  setOpen(true)
}
defineExpose({ edit })
function shiftMonth(by: number) {
  const m = month.value
  month.value = new Date(m.getFullYear(), m.getMonth() + by, 1, 12)
}
const title = computed(() => d(month.value, 'month'))
const heads = computed(() => {
  const f = new Intl.DateTimeFormat(locale.value, { weekday: 'narrow' })
  const long = new Intl.DateTimeFormat(locale.value, { weekday: 'long' })
  // 5 January 2026 is a Monday.
  return Array.from({ length: 7 }, (_, i) => {
    const day = new Date(2026, 0, 5 + i, 12)
    return { short: f.format(day), long: long.format(day) }
  })
})
/** Six weeks from the Monday on or before the 1st; days of other months are faint. */
const cells = computed(() => {
  const first = month.value
  const lead = (first.getDay() + 6) % 7
  return Array.from({ length: 42 }, (_, i) => {
    const day = new Date(first.getFullYear(), first.getMonth(), 1 - lead + i, 12)
    const iso = localDay(day)
    return {
      iso,
      n: day.getDate(),
      out: day.getMonth() !== first.getMonth(),
      past: iso < today.value,
    }
  })
})
/** No going back before this month: a deadline is ahead. */
const hasPast = computed(() => {
  const now = new Date()
  return month.value <= new Date(now.getFullYear(), now.getMonth(), 1, 12)
})

function choose(iso: string | undefined) {
  if (iso !== props.value) emit('save', iso)
  setOpen(false)
}
function inMonths(k: number) {
  const now = new Date()
  return localDay(new Date(now.getFullYear(), now.getMonth() + k, now.getDate(), 12))
}
const quick = computed(() => [
  { id: 'in3', iso: inMonths(3) },
  { id: 'in6', iso: inMonths(6) },
  { id: 'endOfYear', iso: `${new Date().getFullYear()}-12-31` },
])

/** Arrow keys move between days, as in any calendar. */
async function onGridKey(e: KeyboardEvent) {
  const by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key]
  if (!by) return
  e.preventDefault()
  const cur = (e.target as HTMLElement).dataset.day
  if (!cur) return
  const next = at(cur)
  next.setDate(next.getDate() + by)
  const iso = localDay(next)
  if (next.getMonth() !== month.value.getMonth())
    month.value = new Date(next.getFullYear(), next.getMonth(), 1, 12)
  await nextTick()
  grid.value?.querySelector<HTMLButtonElement>(`[data-day="${iso}"]`)?.focus()
}
function focusDay() {
  const g = grid.value
  const el =
    g?.querySelector<HTMLButtonElement>('[aria-selected="true"]') ??
    g?.querySelector<HTMLButtonElement>(`[data-day="${today.value}"]`) ??
    g?.querySelector<HTMLButtonElement>('button:not(:disabled)')
  el?.focus()
}
</script>

<template>
  <PopoverRoot :open="open" @update:open="setOpen">
    <PopoverAnchor as-child>
      <button
        ref="button"
        type="button"
        class="goal-value"
        v-bind="$attrs"
        aria-haspopup="dialog"
        :aria-expanded="open"
        :data-state="open ? 'open' : 'closed'"
        @click="setOpen(!open)"
      >
        <span v-if="value">{{ d(at(value), 'day') }}</span>
        <span v-else class="unset">{{ label }}</span>
      </button>
    </PopoverAnchor>
    <PopoverPortal>
      <PopoverContent
        class="shiro-menu goal-pop goal-cal"
        align="start"
        :side-offset="6"
        :aria-label="label"
        data-testid="goal-date-card"
        @open-auto-focus.prevent="focusDay"
        @close-auto-focus="(e: Event) => returnFocusTo(e, button)"
        @interact-outside="(e) => button?.contains(e.target as Node) && e.preventDefault()"
      >
        <button
          v-for="q in quick"
          :key="q.id"
          type="button"
          class="shiro-menu-item"
          :data-testid="`goal-date-${q.id}`"
          @click="choose(q.iso)"
        >
          {{ t(`publish.goals.quick.${q.id}`) }}
          <span class="shiro-menu-hint">{{ d(at(q.iso), 'short') }}</span>
        </button>
        <div class="shiro-menu-sep" />
        <div class="month">
          <button
            type="button"
            class="nav"
            :aria-label="t('publish.goals.prevMonth')"
            :disabled="hasPast"
            @click="shiftMonth(-1)"
          >
            <ChevronLeft :size="14" :stroke-width="1.8" aria-hidden="true" />
          </button>
          <b aria-live="polite">{{ title }}</b>
          <button
            type="button"
            class="nav"
            :aria-label="t('publish.goals.nextMonth')"
            @click="shiftMonth(1)"
          >
            <ChevronRight :size="14" :stroke-width="1.8" aria-hidden="true" />
          </button>
        </div>
        <div ref="grid" class="days" role="grid" :aria-label="title" @keydown="onGridKey">
          <span v-for="h in heads" :key="h.long" class="head" role="columnheader" :title="h.long">{{
            h.short
          }}</span>
          <button
            v-for="c in cells"
            :key="c.iso"
            type="button"
            role="gridcell"
            class="day"
            :class="{ out: c.out, today: c.iso === today }"
            :data-day="c.iso"
            :aria-selected="c.iso === value"
            :aria-label="d(at(c.iso), 'day')"
            :disabled="c.past"
            :tabindex="c.iso === (value ?? today) ? 0 : -1"
            @click="choose(c.iso)"
          >
            {{ c.n }}
          </button>
        </div>
        <template v-if="value">
          <div class="shiro-menu-sep" />
          <button
            type="button"
            class="shiro-menu-item muted"
            data-testid="goal-date-none"
            @click="choose(undefined)"
          >
            {{ t('publish.goals.noDeadline') }}
          </button>
        </template>
      </PopoverContent>
    </PopoverPortal>
  </PopoverRoot>
</template>

<style scoped src="./goal-field.css"></style>
<style scoped>
.goal-cal {
  min-width: 260px;
}
.month {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 2px 4px;
  font: var(--type-ui-body-strong);
}
.month b {
  font-weight: inherit;
  text-transform: capitalize;
}
.nav {
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--ink-muted);
  cursor: pointer;
}
.nav:hover:not(:disabled) {
  background: var(--hover);
  color: var(--ink);
}
.nav:disabled {
  color: var(--ink-faint);
  cursor: default;
}
.days {
  display: grid;
  grid-template-columns: repeat(7, 32px);
  gap: 2px;
  padding: 0 4px 4px;
}
.head {
  display: grid;
  place-items: center;
  height: 24px;
  font: var(--type-ui-meta);
  color: var(--ink-faint);
  text-transform: uppercase;
}
.day {
  height: 30px;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  font: var(--type-ui-body);
  font-variant-numeric: tabular-nums;
  color: var(--ink);
  cursor: pointer;
}
.day.out {
  color: var(--ink-faint);
}
.day:hover:not(:disabled),
.day:focus-visible {
  background: var(--hover);
  outline: none;
}
.day.today {
  box-shadow: inset 0 0 0 1px var(--line-strong);
}
.day[aria-selected='true'] {
  background: var(--ink);
  color: var(--on-ink);
  box-shadow: none;
}
.day:disabled {
  color: var(--ink-faint);
  opacity: 0.5;
  cursor: default;
}
</style>
