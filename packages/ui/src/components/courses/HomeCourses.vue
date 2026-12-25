<script setup lang="ts">
import { ArrowRight } from 'lucide-vue-next'
import { useI18n } from 'vue-i18n'
import { useCoursesStore } from '../../stores/courses'
import CourseCard from './CourseCard.vue'

// Home's row of courses (docs/courses.md): the courses the writer holds, the one they watched
// last first. Nothing shows until the first course is theirs; All courses leads to the others.
const { t, n } = useI18n()
const courses = useCoursesStore()
</script>

<template>
  <section v-if="courses.held.length" class="home-courses" data-testid="home-courses">
    <div class="head">
      <h2 class="t-section-title">
        {{ t('courses.title') }}
        <span class="count">{{ n(courses.held.length, 'count') }}</span>
      </h2>
      <RouterLink :to="{ name: 'courses' }" class="all">
        {{ t('courses.all') }}
        <ArrowRight :size="14" aria-hidden="true" />
      </RouterLink>
    </div>
    <div class="row">
      <CourseCard
        v-for="l in [...courses.held].sort((a, b) =>
          (b.progress?.updatedAt ?? '').localeCompare(a.progress?.updatedAt ?? ''),
        )"
        :key="l.course.id"
        :listing="l"
      />
    </div>
  </section>
</template>

<style scoped>
.home-courses {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}
.head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
}
.count {
  margin-left: 6px;
  color: var(--ink-faint);
  font-weight: 500;
}
.all {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
  text-decoration: none;
}
.all:hover {
  color: var(--ink);
}
.row {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  gap: var(--space-5) 24px;
}
</style>
