<script setup lang="ts">
import chatgptMark from '../../assets/brand/client-chatgpt.svg?raw'
import claudeMark from '../../assets/brand/client-claude.svg?raw'
import ShiroMark from '../base/ShiroMark.vue'

// The chat app and Shiro side by side, joined by a thread: who is asking, and to what. It tells
// the connection's moments apart without words. `arrive`: the two tiles glide in and the dotted
// thread draws between them. `wait`: a bead goes along the thread and back, unhurried, while the
// writer signs in or decides. `join`: the thread fills with ink from the chat app to Shiro.
// `done`: a ripple leaves the heron's tile and a check settles on the thread.
// The mark is shown only for a chat app Shiro Cloud recognised by where it is sent back
// (`brand`); any other client gets the first letter of its name, never a borrowed logo.
const props = defineProps<{
  brand: 'chatgpt' | 'claude' | null
  name: string
  state: 'arrive' | 'wait' | 'join' | 'done'
}>()

const MARKS = { chatgpt: chatgptMark, claude: claudeMark } as const
const initial = () => [...props.name.trim()][0]?.toUpperCase() ?? '?'
</script>

<template>
  <div class="lockup" :class="state" aria-hidden="true" data-testid="connect-lockup">
    <span class="tile client" :class="brand ?? 'other'">
      <!-- eslint-disable-next-line vue/no-v-html -- bundled logo file, no outside input -->
      <span v-if="brand" class="mark" v-html="MARKS[brand]" />
      <span v-else class="initial">{{ initial() }}</span>
    </span>
    <span class="thread">
      <svg viewBox="0 0 88 8" preserveAspectRatio="none">
        <line class="dots" x1="4" y1="4" x2="84" y2="4" />
        <line class="ink" x1="4" y1="4" x2="84" y2="4" />
      </svg>
      <i class="bead" />
      <span class="check">
        <svg viewBox="0 0 16 16"><path d="M4.5 8.4 7 10.8l4.6-5.3" /></svg>
      </span>
    </span>
    <span class="tile shiro">
      <ShiroMark :size="34" />
      <i class="ripple" />
    </span>
  </div>
</template>

<style scoped>
.lockup {
  --tile: 60px;
  --calm: cubic-bezier(0.2, 0.7, 0.2, 1);
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  margin: 0 auto var(--space-5);
}
.tile {
  position: relative;
  display: grid;
  place-items: center;
  width: var(--tile);
  height: var(--tile);
  border-radius: 18px;
  background: var(--sheet);
  border: 1px solid var(--edge);
  box-shadow:
    0 1px 2px rgba(0, 0, 0, 0.05),
    0 6px 18px rgba(0, 0, 0, 0.06);
}
/* ChatGPT's mark is ink, as it is drawn; Claude's keeps its own colour, in its file. */
.mark {
  display: grid;
  width: 30px;
  height: 30px;
  color: var(--ink);
}
.mark :deep(svg) {
  width: 100%;
  height: 100%;
}
.initial {
  font: 500 28px/1 var(--font-serif);
  color: var(--ink);
}

/* The thread: dots that draw in, and ink that fills over them. */
.thread {
  position: relative;
  width: 88px;
  height: 24px;
  display: grid;
  align-items: center;
}
.thread > svg {
  width: 100%;
  height: 8px;
  overflow: visible;
}
.thread line {
  stroke-width: 2;
  stroke-linecap: round;
  fill: none;
}
.dots {
  stroke: var(--ink-faint);
  stroke-dasharray: 0.01 7;
  stroke-dashoffset: 0;
}
.ink {
  stroke: var(--ink);
  stroke-dasharray: 80;
  stroke-dashoffset: 80;
}
.bead {
  position: absolute;
  top: 50%;
  left: 4px;
  width: 7px;
  height: 7px;
  margin-top: -3.5px;
  border-radius: 50%;
  background: var(--ink);
  opacity: 0;
}
.check {
  position: absolute;
  left: 50%;
  top: 50%;
  display: grid;
  place-items: center;
  width: 24px;
  height: 24px;
  margin: -12px 0 0 -12px;
  border-radius: 50%;
  background: var(--ink);
  box-shadow: 0 0 0 4px color-mix(in srgb, var(--sheet) 84%, transparent);
  opacity: 0;
  transform: scale(0.4);
}
.check svg {
  width: 16px;
  height: 16px;
  fill: none;
  stroke: var(--on-ink);
  stroke-width: 1.8;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-dasharray: 12;
  stroke-dashoffset: 12;
}
.ripple {
  position: absolute;
  inset: -1px;
  border-radius: inherit;
  border: 1.5px solid var(--ink);
  opacity: 0;
  pointer-events: none;
}

/* Arrive: the tiles glide in toward each other, and the thread draws from the middle out. */
.client {
  animation: from-left 720ms var(--calm) both;
}
.shiro {
  animation: from-right 720ms var(--calm) 60ms both;
}
.dots {
  animation: draw 520ms var(--calm) 320ms both;
}
@keyframes from-left {
  from {
    opacity: 0;
    transform: translateX(-28px) scale(0.94);
    filter: blur(4px);
  }
}
@keyframes from-right {
  from {
    opacity: 0;
    transform: translateX(28px) scale(0.94);
    filter: blur(4px);
  }
}
@keyframes draw {
  from {
    opacity: 0;
    clip-path: inset(0 50% 0 50%);
  }
  to {
    opacity: 1;
    clip-path: inset(0 0 0 0);
  }
}

/* Wait: a bead goes along the thread and back. */
.wait .bead {
  animation: bead 2.6s ease-in-out 900ms infinite;
}
@keyframes bead {
  0% {
    opacity: 0;
    transform: translateX(0);
  }
  12% {
    opacity: 1;
  }
  50% {
    opacity: 1;
    transform: translateX(74px);
  }
  88% {
    opacity: 1;
  }
  100% {
    opacity: 0;
    transform: translateX(0);
  }
}

/* Join: ink fills the thread from the chat app to Shiro, and the bead rides ahead of it. */
.join .ink,
.done .ink {
  stroke-dashoffset: 0;
  transition: stroke-dashoffset 640ms var(--calm);
}
.join .bead {
  opacity: 1;
  transform: translateX(74px);
  transition:
    transform 640ms var(--calm),
    opacity 200ms linear;
}
.join .shiro,
.done .shiro {
  animation: none;
}

/* Done: a ripple leaves the heron's tile, and the check settles on the thread. */
.done .ripple {
  animation: ripple 900ms var(--calm) both;
}
.done .check {
  opacity: 1;
  transform: scale(1);
  transition:
    opacity 200ms linear 120ms,
    transform 520ms cubic-bezier(0.3, 1.5, 0.5, 1) 120ms;
}
.done .check svg {
  stroke-dashoffset: 0;
  transition: stroke-dashoffset 360ms var(--calm) 360ms;
}
@keyframes ripple {
  from {
    opacity: 0.5;
    transform: scale(1);
  }
  to {
    opacity: 0;
    transform: scale(1.45);
  }
}

@media (prefers-reduced-motion: reduce) {
  .client,
  .shiro,
  .dots,
  .wait .bead,
  .done .ripple {
    animation: none;
  }
  .join .ink,
  .done .ink,
  .join .bead,
  .done .check,
  .done .check svg {
    transition: none;
  }
  .join .bead {
    opacity: 0;
  }
}

@media (max-width: 380px) {
  .lockup {
    --tile: 52px;
  }
  .thread {
    width: 64px;
  }
  .wait .bead {
    animation-name: bead-short;
  }
  .join .bead {
    transform: translateX(50px);
  }
}
@keyframes bead-short {
  0%,
  100% {
    opacity: 0;
    transform: translateX(0);
  }
  12%,
  88% {
    opacity: 1;
  }
  50% {
    opacity: 1;
    transform: translateX(50px);
  }
}
</style>
