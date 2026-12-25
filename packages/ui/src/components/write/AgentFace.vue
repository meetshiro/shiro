<script setup lang="ts">
import { computed } from 'vue'
import { initialsOf } from '../../stores/presence'
import AgentMark from '../settings/AgentMark.vue'
import ProviderLogo from '../settings/ProviderLogo.vue'
import { agentBrand } from './agentBrand'

// An outside agent's face: its maker's mark, white on the maker's colour (Claude's orange, OpenAI's
// ink, Gemini's blue), or its initial in Shiro's AI colour when Shiro does not know it. The colour
// is set on the face as `--agent`, so what holds it (the strip, a card) can take the same tone.
const props = withDefaults(defineProps<{ name: string; size?: number }>(), { size: 24 })
const brand = computed(() => agentBrand(props.name))
const glyph = computed(() => Math.round(props.size * 0.58))
</script>

<template>
  <span
    class="agent-face"
    :data-agent="brand.tone"
    :style="{ width: `${size}px`, height: `${size}px` }"
    aria-hidden="true"
  >
    <ProviderLogo v-if="brand.mark === 'openai'" id="openai" :size="glyph" />
    <AgentMark v-else-if="brand.mark" :tool="brand.mark" :size="glyph" />
    <span v-else class="initial">{{ initialsOf(name).slice(0, 1) }}</span>
  </span>
</template>

<style scoped>
.agent-face {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  background: var(--agent);
  color: var(--on-agent);
}
.initial {
  font: var(--type-ui-label);
  line-height: 1;
}
</style>

<style>
/* The makers' colours (agent-* in the tokens, with their Ink values), for the face and whatever
   takes its tone. */
[data-agent] {
  --agent: var(--ai);
  --on-agent: var(--on-ai);
}
[data-agent='claude'] {
  --agent: var(--agent-claude);
  --on-agent: var(--on-agent-claude);
}
[data-agent='openai'],
[data-agent='cursor'] {
  --agent: var(--ink);
  --on-agent: var(--on-ink);
}
[data-agent='gemini'] {
  --agent: var(--agent-gemini);
  --on-agent: var(--on-agent-gemini);
}
</style>
