<script setup lang="ts">
import { useId } from 'vue'
import { RESTING_HERON as HERON, RESTING_HERON_BOX as HERON_BOX } from './restingHeron'

// The Confirm your email card's band across its top, a sister of the update card's pond: morning mist on
// the water, the heron at rest, and a letter sealed in vermilion drifting toward it, rings
// spreading from where it floats. Drawn from the theme's own tokens, so it reads on paper and
// on ink. The letter rocks and the rings drift a few pixels over seconds; still with reduced
// motion.
const uid = useId()
const ink = `letter-ink-${uid}`
const brush = `letter-brush-${uid}`
const wash = `letter-wash-${uid}`
const sky = `letter-sky-${uid}`
const ripples: [number, number, number, number][] = [
  [118, 150, 48, 0.4],
  [92, 160, 36, 0.25],
  [196, 166, 54, 0.22],
  [140, 176, 30, 0.18],
]
</script>

<template>
  <svg
    class="letter-pond"
    viewBox="0 70 330 124"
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
          seed="3"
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
    <!-- Far hills in the mist, then the water. -->
    <path
      class="hill"
      d="M150 132 Q190 104 228 116 Q252 98 290 112 T330 106 V140 H150Z"
      :filter="`url(#${wash})`"
    />
    <rect class="wash" y="136" width="330" height="72" />
    <!-- The heron at rest on the far side, and its reflection. -->
    <svg x="246" y="86" width="56" height="54" :viewBox="HERON_BOX">
      <!-- eslint-disable-next-line vue/no-v-html -- the brand's own drawing -->
      <g fill="currentColor" :filter="`url(#${ink})`" v-html="HERON" />
    </svg>
    <g class="reflection" transform="translate(0 280) scale(1 -1)">
      <svg x="246" y="86" width="56" height="54" :viewBox="HERON_BOX">
        <!-- eslint-disable-next-line vue/no-v-html -- the brand's own drawing -->
        <g fill="currentColor" v-html="HERON" />
      </svg>
    </g>
    <!-- Rings spread from the letter. -->
    <g
      class="drift"
      stroke="currentColor"
      stroke-width="1.5"
      stroke-linecap="round"
      :filter="`url(#${brush})`"
    >
      <path v-for="([x, y, w, o], i) in ripples" :key="i" :d="`M${x} ${y} h${w}`" :opacity="o" />
    </g>
    <g fill="none" stroke="currentColor" stroke-width="1.2" :filter="`url(#${brush})`">
      <ellipse cx="226" cy="156" rx="34" ry="5" opacity="0.22" />
      <ellipse cx="226" cy="157" rx="50" ry="8" opacity="0.12" />
    </g>
    <!-- The letter, afloat, its flap closed by a vermilion seal. -->
    <g class="rock">
      <g transform="translate(206 138) rotate(-7)">
        <rect class="paper" width="42" height="27" rx="2" />
        <g
          fill="none"
          stroke="currentColor"
          stroke-width="1.4"
          stroke-linejoin="round"
          :filter="`url(#${brush})`"
        >
          <rect width="42" height="27" rx="2" opacity="0.7" />
          <path d="M1 1.5 L21 15 L41 1.5" opacity="0.6" />
        </g>
        <circle class="seal" cx="21" cy="15" r="4.2" :filter="`url(#${ink})`" />
      </g>
    </g>
    <!-- Reeds at the near edge. -->
    <g
      fill="none"
      stroke="currentColor"
      stroke-width="1.6"
      stroke-linecap="round"
      opacity="0.5"
      :filter="`url(#${brush})`"
    >
      <path d="M318 196 q-6 -26 -2.4 -52" />
      <path d="M324 196 q4 -17 1.6 -34" />
    </g>
  </svg>
</template>

<style scoped>
.letter-pond {
  display: block;
  color: var(--ink);
  pointer-events: none;
}
.sky-top {
  stop-color: var(--sheet);
}
.sky-low {
  stop-color: color-mix(in srgb, var(--sheet) 92%, var(--ink));
}
.hill {
  fill: color-mix(in srgb, var(--ink) 7%, transparent);
}
.wash {
  fill: color-mix(in srgb, var(--ink) 6%, transparent);
}
.paper {
  fill: color-mix(in srgb, var(--sheet) 94%, var(--ink));
}
.seal {
  fill: var(--vermilion);
}
.reflection {
  opacity: 0.12;
}
.drift {
  animation: letter-drift 7s ease-in-out infinite alternate;
}
.rock {
  transform-box: fill-box;
  transform-origin: 50% 100%;
  animation: letter-rock 5s ease-in-out infinite alternate;
}
@keyframes letter-drift {
  from {
    transform: translateX(-3px);
  }
  to {
    transform: translateX(3px);
  }
}
@keyframes letter-rock {
  from {
    transform: rotate(-1.5deg) translateY(0);
  }
  to {
    transform: rotate(1.5deg) translateY(-1px);
  }
}
@media (prefers-reduced-motion: reduce) {
  .drift,
  .rock {
    animation: none;
  }
}
</style>
