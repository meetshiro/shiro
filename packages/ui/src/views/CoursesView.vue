<script setup lang="ts">
import { ArrowLeft } from 'lucide-vue-next'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import CourseCard from '../components/courses/CourseCard.vue'
import { useCoursesStore } from '../stores/courses'

// Every course (docs/courses.md): the writer's own first, then the others Shiro makes, each with
// its trailer and the ways to make it theirs. Signed out, nothing is asked of Cloud.
const { t } = useI18n()
const courses = useCoursesStore()
const others = computed(() => courses.list.filter((l) => !l.held))
</script>

<template>
  <div class="courses-view" data-testid="courses-view">
    <header class="top">
      <RouterLink :to="{ name: 'home' }" class="back tap-tall">
        <ArrowLeft :size="16" aria-hidden="true" />
        {{ t('decks.home') }}
      </RouterLink>
    </header>
    <main class="page">
      <h1>{{ t('courses.title') }}</h1>
      <p class="lede">{{ t(courses.store ? 'courses.ledeStore' : 'courses.lede') }}</p>
      <p v-if="!courses.signedIn" class="quiet">{{ t('courses.signIn') }}</p>
      <p v-else-if="!courses.list.length" class="quiet">
        {{
          courses.state === 'loading'
            ? t('courses.loading')
            : t(courses.appStore ? 'appStore.noCourses' : 'courses.none')
        }}
      </p>
      <section v-if="courses.held.length" class="group">
        <h2 class="t-section-title">{{ t('courses.yours') }}</h2>
        <div class="grid">
          <CourseCard v-for="l in courses.held" :key="l.course.id" :listing="l" />
        </div>
      </section>
      <section v-if="others.length" class="group">
        <h2 class="t-section-title">{{ t('courses.more') }}</h2>
        <div class="grid">
          <CourseCard v-for="l in others" :key="l.course.id" :listing="l" />
        </div>
      </section>
    </main>
  </div>
</template>

<style scoped>
.courses-view {
  min-height: 100%;
  background: var(--desk);
  color: var(--ink);
  /* The phone apps draw under the status bar and the home indicator: keep clear of both (0 on
     desktop and the web). */
  box-sizing: border-box;
  padding: env(safe-area-inset-top, 0px) env(safe-area-inset-right, 0px)
    env(safe-area-inset-bottom, 0px) env(safe-area-inset-left, 0px);
}
.top {
  padding: 14px 24px;
}
.back {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 10px;
  border-radius: var(--radius-md);
  color: var(--ink-muted);
  font: var(--type-ui-body);
  text-decoration: none;
}
.back:hover {
  background: var(--hover);
  color: var(--ink);
}
.page {
  max-width: 1040px;
  margin: 0 auto;
  padding: 16px 32px 64px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
h1 {
  margin: 0;
  font: 500 34px/1.15 var(--font-serif);
}
.lede,
.quiet {
  margin: 0;
  max-width: 62ch;
  color: var(--ink-muted);
}
.quiet {
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
.group {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  margin-top: 24px;
}
.grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
  gap: var(--space-5) 24px;
}
@media (max-width: 699px) {
  .page {
    padding: 8px 16px 48px;
  }
}
</style>
