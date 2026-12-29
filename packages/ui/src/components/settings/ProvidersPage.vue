<script setup lang="ts">
import { cloudModel, replyCredits } from '@shiro/ai'
import { ArrowRight } from 'lucide-vue-next'
import { computed, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { useBackend } from '../../backend/types'
import { useAiStore } from '../../stores/ai'
import { useAppStoreStore } from '../../stores/appStore'
import IndexTabs, { type IndexTab } from '../base/IndexTabs.vue'
import { type Source } from '../shell/modelSources'
import SourceIcon from '../shell/SourceIcon.vue'
import AiKeys from './AiKeys.vue'
import AiModels from './AiModels.vue'
import MakerMark from '../world/create/MakerMark.vue'
import { byMaker } from './makers'
import ModelRow, { splitName } from './ModelRow.vue'

/**
 * Settings › Providers (picks 1A 4E, 2026-11-16): where the models come from, the same for every
 * book and every AI Setup. One tab per source: Shiro (its plan, credits and models), Your keys (the
 * former Hosted models page) and This computer (the former Local models page, only where models
 * can run). The switch that turns AI on or off everywhere is on Overview, and with AI off this page
 * opens Overview instead. Each tab keeps its old address, `keys` and `models`, so links into them still land.
 */
const props = defineProps<{ section: 'providers' | 'keys' | 'models' }>()
const { t, n } = useI18n()
const ai = useAiStore()
const backend = useBackend()
const shop = useAppStoreStore()
const route = useRoute()
const router = useRouter()
// No source is looked for while AI is off (pick A, 2026-11-25); You opens Overview then.
watch(
  () => ai.off,
  (off) => {
    if (off) return
    void ai.discover()
    void ai.loadBilling()
  },
  { immediate: true },
)

const SECTION: Record<Source, 'providers' | 'keys' | 'models'> = {
  cloud: 'providers',
  keys: 'keys',
  local: 'models',
}
const active = computed<Source>(() =>
  props.section === 'keys' ? 'keys' : props.section === 'models' ? 'local' : 'cloud',
)
const localModels = computed(() => ai.choices.filter((c) => c.ref.route === 'local'))
/** This computer only where models can run on it: the desktop app, or a server already found. */
const showLocal = computed(
  () => !!backend.local || localModels.value.length > 0 || active.value === 'local',
)
const tabs = computed<IndexTab[]>(() =>
  (['cloud', 'keys', 'local'] as Source[])
    .filter((s) => s !== 'local' || showLocal.value)
    .map((s) => ({
      id: s,
      label: t(`settings.ai.tasks.sources.${s}`),
      testid: `provider-tab-${s}`,
    })),
)
function go(section: string) {
  void router.replace({
    name: route.name ?? 'settings',
    params: { ...route.params, section },
    query: route.query,
  })
}

// What is left to spend on Shiro: the month's credits, and on a plan the extra ones too.
const creditsLeft = computed(() => {
  const b = ai.billing
  return b ? Math.max(0, b.allowance - b.used) + (ai.paidAi ? ai.extraCredits : 0) : null
})
const shiroModels = computed(() => ai.choices.filter((c) => c.ref.route === 'cloud'))
/** Shiro's models in the same rows as every other tab (pick 7A), under their makers. */
const shiroGroups = computed(() =>
  byMaker(shiroModels.value, (c) => [cloudModel(c.ref.modelId)?.provider, c.ref.modelId, c.name]),
)
/** About what a chat reply costs: the first of a conversation, and those after (`replyCredits`). */
function shiroFacts(modelId: string) {
  const m = cloudModel(modelId)
  const { first, next } = replyCredits(modelId)
  return [
    m?.pick ? t(`settings.ai.keys.models.pick.${m.pick}`) : '',
    !next
      ? ''
      : first > next
        ? t('settings.ai.tasks.sources.perChat', { first: n(first), n: n(next) }, next)
        : t('settings.ai.tasks.sources.perReply', { n: n(next) }, next),
  ]
    .filter(Boolean)
    .join(' · ')
}
const shownName = (name: string) => splitName(name)
</script>

<template>
  <p v-if="!ai.off" class="intro">{{ t('settings.ai.tasks.sources.intro') }}</p>
  <IndexTabs
    v-if="!ai.off"
    class="providers"
    :tabs="tabs"
    :active="active"
    :label="t('settings.sections.providers')"
    data-testid="provider-tabs"
    @select="go(SECTION[$event as Source])"
  >
    <template #icon="{ tab: x }">
      <SourceIcon :source="x.id as Source" :size="15" />
    </template>
    <div v-if="active === 'cloud'" class="shiro" data-testid="provider-shiro">
      <div class="state">
        <span v-if="ai.hostedAi && creditsLeft !== null" data-testid="source-credits">
          ✦
          {{
            t(`settings.ai.tasks.sources.${ai.paidAi ? 'creditsLeft' : 'freeLeft'}`, {
              n: n(creditsLeft),
            })
          }}
        </span>
        <span v-else-if="!ai.hostedAi">{{
          t(`settings.ai.tasks.sources.${shop.offersPlans ? 'noPlan' : 'noPlanStore'}`)
        }}</span>
        <!-- The free allowance has nothing to manage: its way on is a plan. -->
        <button
          v-if="ai.paidAi || shop.offersPlans"
          type="button"
          class="link"
          data-testid="provider-plan"
          @click="go(ai.paidAi ? 'usage' : 'plan')"
        >
          {{ t(ai.paidAi ? 'settings.ai.tasks.sources.manage' : 'settings.ai.tasks.sources.plan')
          }}<ArrowRight :size="14" :stroke-width="1.8" aria-hidden="true" />
        </button>
      </div>
      <p class="text">{{ t('settings.ai.tasks.sources.shiroText') }}</p>
      <template v-if="shiroModels.length">
        <div class="label" role="heading" aria-level="3">
          {{ t('settings.ai.tasks.sources.shiroModels') }}
        </div>
        <section class="shiro-island models" data-testid="shiro-models">
          <template v-for="g in shiroGroups" :key="g.key">
            <div class="maker" :data-maker="g.key">
              <MakerMark :maker="g.maker ?? g.name" :size="14" />{{ g.name }}
            </div>
            <ModelRow
              v-for="m in g.items"
              :key="m.ref.modelId"
              :data-model="m.ref.modelId"
              :name="shownName(m.name).name"
              :version="shownName(m.name).version"
            >
              <template v-if="shiroFacts(m.ref.modelId)" #meta>{{
                shiroFacts(m.ref.modelId)
              }}</template>
            </ModelRow>
          </template>
        </section>
      </template>
    </div>
    <AiKeys v-else-if="active === 'keys'" />
    <AiModels v-else />
  </IndexTabs>
</template>

<style scoped>
.intro {
  margin: 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
/* The lit source's sheet is sunken, so the provider islands read as white cards on it. */
.index-tabs.providers {
  --index-page: var(--sheet-sunken);
}
.shiro {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.state {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 16px;
  font: var(--type-ui-body-strong);
}
.text {
  margin: 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.link {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 0;
  border: 0;
  background: none;
  font: var(--type-ui-meta);
  color: var(--ai);
  cursor: pointer;
}
.link:hover {
  text-decoration: underline;
  text-underline-offset: 3px;
}
.label {
  margin-top: 8px;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.models {
  display: flex;
  flex-direction: column;
}
/* A maker's heading: its mark in the rows' lead column, its name where theirs start. */
.maker {
  display: grid;
  grid-template-columns: 16px minmax(0, 1fr);
  column-gap: 12px;
  align-items: center;
  padding: 10px 0 0;
  font: var(--type-ui-label);
  color: var(--ink);
}
.maker:first-child {
  padding-top: 0;
}
.maker > :first-child {
  justify-self: center;
}
</style>
