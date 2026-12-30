<script setup lang="ts">
import { courseMinutes, watched, type CourseListing } from '@shiro/core'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useCoursesStore } from '../../stores/courses'
import CoursePoster from './CoursePoster.vue'

// One course as Home and the Courses page show it: its poster with how much is watched, its
// title, and what it is to the writer (watched so far, free, its price, or what it comes with).
const props = defineProps<{ listing: CourseListing }>()
const { t } = useI18n()
const courses = useCoursesStore()

const edition = computed(() => courses.edition(props.listing.course))
const seen = computed(() => watched(edition.value, props.listing.progress))
const meta = computed(() => {
  const e = edition.value
  if (props.listing.held && seen.value)
    return seen.value === e.lessons.length
      ? t('courses.card.finished')
      : t('courses.watched', { n: seen.value, of: e.lessons.length })
  return t('courses.total', { minutes: courseMinutes(e), n: e.lessons.length }, e.lessons.length)
})
const chip = computed(() => {
  const l = props.listing
  if (l.held === 'free') return t('courses.held.free')
  if (l.held) return null
  // A phone app from a store sells no deck, so what a course comes with is no way to it there.
  if (courses.store) return null
  if (l.course.unlockedBy.some((s) => s.startsWith('deck-'))) return t('courses.card.withDeck')
  return courses.priceOf(l) || null
})
</script>

<template>
  <RouterLink
    :to="{ name: 'course', params: { courseId: listing.course.id } }"
    class="course-card"
    :data-course="listing.course.id"
  >
    <CoursePoster
      :course="listing.course"
      :locked="!listing.held"
      :done="listing.held ? seen / Math.max(1, edition.lessons.length) : null"
    />
    <b class="name">{{ edition.title }}</b>
    <span class="meta">
      <span v-if="chip" class="chip">{{ chip }}</span>
      {{ meta }}
    </span>
  </RouterLink>
</template>

<style scoped>
.course-card {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
  color: var(--ink);
  text-decoration: none;
  border-radius: var(--radius-md);
}
.course-card:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 4px;
}
.course-card:hover .name {
  text-decoration: underline;
  text-underline-offset: 3px;
}
.name {
  margin-top: 4px;
  font: var(--type-ui-body-strong);
}
.meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 6px;
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
.chip {
  padding: 0 7px;
  border-radius: var(--radius-pill);
  background: var(--sheet-sunken);
  color: var(--ink-muted);
  font-weight: 600;
}
</style>
