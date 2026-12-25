<script setup lang="ts">
import { useId } from 'vue'
import { RESTING_HERON as HERON, RESTING_HERON_BOX as HERON_BOX } from './restingHeron'

// The update card's picture: a pond at dawn, a low sun, the heron wading with its reflection,
// reeds at the edge. Drawn from the theme's own tokens, so it reads on paper and on ink. The
// water drifts and the heron breathes, a few pixels over seconds; still with reduced motion.
const uid = useId()
const ink = `pond-ink-${uid}`
const brush = `pond-brush-${uid}`
const wash = `pond-wash-${uid}`
const sky = `pond-sky-${uid}`
const ripples: [number, number, number, number][] = [
  [160, 146, 70, 0.45],
  [200, 156, 50, 0.3],
  [150, 166, 40, 0.25],
  [240, 170, 60, 0.2],
]
</script>

<template>
  <svg
    class="pond"
    viewBox="0 56 330 112"
    preserveAspectRatio="xMidYMid slice"
    aria-hidden="true"
    focusable="false"
  >
    <defs>
      <filter :id="ink" x="-10%" y="-10%" width="120%" height="120%">
        <feTurbulence
          type="fractalNoise"
          baseFrequency="0.05"
          numOctaves="3"
          seed="11"
          result="n"
        />
        <feDisplacementMap
          in="SourceGraphic"
          in2="n"
          scale="3"
          xChannelSelector="R"
          yChannelSelector="G"
        />
      </filter>
      <filter :id="brush" filterUnits="userSpaceOnUse" x="-50" y="-50" width="440" height="320">
        <feTurbulence type="fractalNoise" baseFrequency="0.09" numOctaves="2" seed="4" result="n" />
        <feDisplacementMap
          in="SourceGraphic"
          in2="n"
          scale="2.2"
          xChannelSelector="R"
          yChannelSelector="G"
        />
      </filter>
      <filter :id="wash" x="-10%" y="-30%" width="120%" height="160%">
        <feTurbulence
          type="fractalNoise"
          baseFrequency="0.025"
          numOctaves="3"
          seed="7"
          result="n"
        />
        <feDisplacementMap
          in="SourceGraphic"
          in2="n"
          scale="6"
          xChannelSelector="R"
          yChannelSelector="G"
        />
        <feGaussianBlur stdDeviation="0.6" />
      </filter>
      <linearGradient :id="sky" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" class="sky-top" />
        <stop offset="1" class="sky-low" />
      </linearGradient>
    </defs>
    <rect width="330" height="208" :fill="`url(#${sky})`" />
    <circle class="sun" cx="266" cy="96" r="24" />
    <path
      class="wash"
      d="M150 128 Q200 108 250 118 T330 112 V140 H150Z"
      :filter="`url(#${wash})`"
    />
    <rect class="wash" y="134" width="330" height="74" />
    <ellipse class="sun glint" cx="266" cy="146" rx="22" ry="2.5" />
    <g class="bob">
      <svg x="176" y="82" width="62" height="60" :viewBox="HERON_BOX">
        <!-- eslint-disable-next-line vue/no-v-html -- the brand's own drawing -->
        <g fill="currentColor" :filter="`url(#${ink})`" v-html="HERON" />
      </svg>
    </g>
    <g class="reflection" transform="translate(0 280) scale(1 -1)">
      <svg x="176" y="82" width="62" height="60" :viewBox="HERON_BOX">
        <!-- eslint-disable-next-line vue/no-v-html -- the brand's own drawing -->
        <g fill="currentColor" v-html="HERON" />
      </svg>
    </g>
    <g
      class="drift"
      stroke="currentColor"
      stroke-width="1.5"
      stroke-linecap="round"
      :filter="`url(#${brush})`"
    >
      <path v-for="([x, y, w, o], i) in ripples" :key="i" :d="`M${x} ${y} h${w}`" :opacity="o" />
    </g>
    <g
      fill="none"
      stroke="currentColor"
      stroke-width="1.6"
      stroke-linecap="round"
      opacity="0.55"
      :filter="`url(#${brush})`"
    >
      <path d="M316 150 q-6 -23 -2.4 -46" />
      <path d="M322 150 q4 -15 1.6 -30" />
    </g>
  </svg>
</template>

<style scoped>
.pond {
  display: block;
  color: var(--ink);
  pointer-events: none;
}
.sky-top {
  stop-color: var(--sheet);
}
.sky-low {
  stop-color: color-mix(in srgb, var(--sheet) 86%, #e9b48c);
}
.sun {
  fill: color-mix(in srgb, var(--ink) 10%, #efcfb2);
}
.glint {
  opacity: 0.7;
}
.wash {
  fill: color-mix(in srgb, var(--ink) 6%, transparent);
}
.reflection {
  opacity: 0.14;
}
.drift {
  animation: pond-drift 7s ease-in-out infinite alternate;
}
.bob {
  animation: pond-bob 6s ease-in-out infinite alternate;
}
@keyframes pond-drift {
  from {
    transform: translateX(-3px);
  }
  to {
    transform: translateX(3px);
  }
}
@keyframes pond-bob {
  from {
    transform: translateY(0);
  }
  to {
    transform: translateY(-1.5px);
  }
}
@media (prefers-reduced-motion: reduce) {
  .drift,
  .bob {
    animation: none;
  }
}
</style>
