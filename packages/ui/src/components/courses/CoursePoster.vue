<script setup lang="ts">
import type { CoursePack } from '@shiro/core'
import { Lock, Play } from 'lucide-vue-next'
import { computed } from 'vue'
import { useCoursesStore } from '../../stores/courses'
import { courseVars } from './courseStyle'

// A course's picture, 16:9 (docs/courses.md): its poster on its own night, a line for how much is
// watched, a lock while it is not the writer's, and a play mark where clicking plays.
const props = defineProps<{
  course: CoursePack
  /** Watched, 0 to 1; no line when absent. */
  done?: number | null
  locked?: boolean
  play?: boolean
}>()
const courses = useCoursesStore()
const src = computed(() => courses.url(courses.edition(props.course).poster))
</script>

<template>
  <span class="course-poster" :style="courseVars(course)">
    <img v-if="src" :src="src" alt="" draggable="false" />
    <span v-if="play" class="play"><Play :size="18" aria-hidden="true" /></span>
    <span v-if="locked" class="lock"><Lock :size="12" aria-hidden="true" /></span>
    <span v-if="done != null" class="line"
      ><i :style="{ width: `${Math.round(done * 100)}%` }"
    /></span>
  </span>
</template>

<style scoped>
.course-poster {
  position: relative;
  display: block;
  aspect-ratio: 16 / 9;
  max-width: 100%;
  border-radius: var(--radius-md);
  overflow: hidden;
  background:
    radial-gradient(
      120% 90% at 70% 0%,
      color-mix(in srgb, var(--course-glow) 55%, transparent),
      transparent 62%
    ),
    linear-gradient(180deg, var(--course-night), var(--course-deep));
}
img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center 30%;
}
.play {
  position: absolute;
  inset: 0;
  margin: auto;
  width: 44px;
  height: 44px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  color: var(--course-deep);
  background: color-mix(in srgb, white 90%, transparent);
  box-shadow: 0 6px 18px -6px rgb(0 0 0 / 0.5);
}
.lock {
  position: absolute;
  top: 8px;
  right: 8px;
  width: 24px;
  height: 24px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  color: white;
  background: rgb(0 0 0 / 0.45);
}
.line {
  position: absolute;
  inset: auto 0 0;
  height: 3px;
  background: rgb(255 255 255 / 0.22);
}
.line i {
  display: block;
  height: 100%;
  background: white;
}
</style>
