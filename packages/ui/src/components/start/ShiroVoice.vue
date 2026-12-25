<script setup lang="ts">
/**
 * Shiro speaking on the With AI sheet (docs/start-with-ai, "One conversation"; 2026-12-03,
 * picks 1A 4A, round 2 1A without the mark): one line in the chat's own font, bigger,
 * where the stage's help line was. A new line takes the place of the one before as it fades in (two
 * lines at once overlapped, 2026-12-03); `busy` shows it is still at it. The same line is in
 * the chat at once; it does not fly there (2026-12-04).
 */
defineProps<{ text: string; busy?: boolean }>()
</script>

<template>
  <div class="voice" role="status" aria-live="polite" data-testid="shiro-voice">
    <p :key="text" class="line" :class="{ busy }">
      {{ text }}<span v-if="busy" class="dots" aria-hidden="true"><i /><i /><i /></span>
    </p>
  </div>
</template>

<style scoped>
.voice {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  max-width: 720px;
}
/* The chat's own words (its font, chosen in the Aa card), drawn bigger on the sheet. */
.line {
  margin: 0;
  font: var(--type-chat);
  font-size: calc(var(--chat-size, 14px) + 5px);
  line-height: 1.4;
  font-weight: 500;
  color: var(--ink);
  text-wrap: pretty;
  animation: said 0.42s var(--ease-out, ease-out);
}
@keyframes said {
  from {
    opacity: 0;
    transform: translateY(4px);
  }
}
/* Still at it: three dots that breathe after the words. */
.dots {
  display: inline-flex;
  gap: 3px;
  margin-left: 6px;
  vertical-align: middle;
}
.dots i {
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: var(--ai);
  animation: breathe 1.2s var(--ease, ease) infinite;
}
.dots i:nth-child(2) {
  animation-delay: 0.15s;
}
.dots i:nth-child(3) {
  animation-delay: 0.3s;
}
@keyframes breathe {
  0%,
  100% {
    opacity: 0.25;
  }
  50% {
    opacity: 1;
  }
}
@media (prefers-reduced-motion: reduce) {
  .line,
  .dots i {
    animation: none;
  }
}
</style>
