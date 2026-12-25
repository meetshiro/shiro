<script setup lang="ts">
import AiButton from '../base/AiButton.vue'
import { blurbKit, type BlurbKit } from '@shiro/ai'
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAiStore } from '../../stores/ai'
import { usePublishStore } from '../../stores/publish'
import { useShiroStore } from '../../stores/shiro'
import ModelNote from '../shell/ModelNote.vue'

// Publish › Details › Blurb kit (AI System section 3): a blurb, hook lines, a pitch and keywords
// drafted from the outline up to the midpoint. Nothing changes until the writer picks a part.
const { t } = useI18n()
const ai = useAiStore()
const pub = usePublishStore()
const shiro = useShiroStore()

const kit = ref<BlurbKit | null>(null)
const state = ref<'idle' | 'busy' | 'failed' | 'no-model'>('idle')
const copied = ref('')

async function draft() {
  const b = shiro.book()
  if (!b || state.value === 'busy') return
  const m = await ai.handle('blurbs')
  if (!m) {
    state.value = 'no-model'
    return
  }
  state.value = 'busy'
  const out = await blurbKit(m, b).catch(() => null)
  if (out) kit.value = out
  state.value = out ? 'idle' : 'failed'
}

async function copy(text: string) {
  await navigator.clipboard?.writeText(text).catch(() => undefined)
  copied.value = text
}
</script>

<template>
  <div v-if="!ai.toolsOff" class="kit" data-testid="blurb-kit">
    <div class="row">
      <div class="what">
        <b>{{ t('publish.blurb.title') }}</b>
        <small>{{ t('publish.blurb.hint') }}</small>
      </div>
      <AiButton small :busy="state === 'busy'" @click="draft">
        {{
          state === 'busy'
            ? t('publish.blurb.drafting')
            : kit
              ? t('publish.blurb.again')
              : t('publish.blurb.draft')
        }}
      </AiButton>
    </div>
    <p v-if="state === 'failed'" class="note err" role="alert">{{ t('publish.blurb.failed') }}</p>
    <ModelNote v-else-if="state === 'no-model'" />

    <div v-if="kit" class="cards">
      <div class="card">
        <div class="card-head">
          <b class="shiro-group-label">{{ t('publish.blurb.blurb') }}</b>
          <button
            v-if="pub.info.description !== kit.blurb"
            type="button"
            class="shiro-button"
            @click="pub.saveInfo({ description: kit.blurb })"
          >
            {{ t('publish.blurb.useDescription') }}
          </button>
          <span v-else class="used">{{ t('publish.blurb.used') }}</span>
        </div>
        <p class="blurb" data-testid="blurb-text">{{ kit.blurb }}</p>
      </div>

      <div v-if="kit.hooks.length" class="card">
        <div class="card-head">
          <b class="shiro-group-label">{{ t('publish.blurb.hooks') }}</b>
        </div>
        <div v-for="h in kit.hooks" :key="h" class="line">
          <span>{{ h }}</span>
          <button type="button" class="link" @click="copy(h)">
            {{ copied === h ? t('publish.blurb.copied') : t('publish.blurb.copy') }}
          </button>
        </div>
      </div>

      <div v-if="kit.pitch" class="card">
        <div class="card-head">
          <b class="shiro-group-label">{{ t('publish.blurb.pitch') }}</b>
        </div>
        <div class="line">
          <span>{{ kit.pitch }}</span>
          <button type="button" class="link" @click="copy(kit.pitch)">
            {{ copied === kit.pitch ? t('publish.blurb.copied') : t('publish.blurb.copy') }}
          </button>
        </div>
      </div>

      <div v-if="kit.keywords.length" class="card">
        <div class="card-head">
          <b class="shiro-group-label">{{ t('publish.blurb.keywords') }}</b>
          <button
            type="button"
            class="shiro-button"
            @click="pub.saveInfo({ keywords: kit.keywords })"
          >
            {{ t('publish.blurb.useKeywords') }}
          </button>
        </div>
        <div class="chips">
          <span v-for="k in kit.keywords" :key="k" class="chip">{{ k }}</span>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped src="./publish.css"></style>
<style scoped>
.kit {
  margin-top: 8px;
}
.note {
  margin: 8px 0 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.err {
  color: var(--danger);
}
.cards {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin-top: 12px;
}
.card {
  padding: 2px 0 2px 12px;
  border-left: 2px solid var(--ai);
}
.card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 6px;
}
.card-head .shiro-group-label {
  margin: 0;
}
.used {
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.blurb {
  margin: 0;
  white-space: pre-wrap;
  font: var(--type-ui-body);
  color: var(--ink);
}
.line {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  padding: 4px 0;
  font: var(--type-ui-body);
  color: var(--ink);
}
.chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.chip {
  padding: 2px 10px;
  border-radius: var(--radius-pill);
  background: var(--lift);
  font: var(--type-ui-body);
  color: var(--ink);
}
</style>
