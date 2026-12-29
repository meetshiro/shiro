<script setup lang="ts">
import { BUILT_IN, maxAvailable, profileOf, sameRef, type ModelRef } from '@shiro/ai'
import { ChevronDown, Search, SlidersHorizontal } from 'lucide-vue-next'
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuRoot,
  DropdownMenuTrigger,
} from 'reka-ui'
import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { useSetupName } from '../../composables/useSetups'
import { useAiStore } from '../../stores/ai'
import { useAppStoreStore } from '../../stores/appStore'
import { useNoticesStore } from '../../stores/notices'
import { useShiroStore } from '../../stores/shiro'
import { useWorkspaceStore } from '../../stores/workspace'
import BrandArt from '../base/BrandArt.vue'
import { setupIconComponent } from '../settings/ai/setupIcons'
import ModeCards from './ModeCards.vue'
import ModelFamilyList from './ModelFamilyList.vue'

// The message box's one pill for the model and the mode, in the Shiro panel and on the closed
// chat's line. Its menu (picked 2026-11-22): the book's AI Setups as tabs along the top, the models
// it may run by family in two columns, and the mode as three cards in a column on the right.
withDefaults(defineProps<{ small?: boolean }>(), { small: false })
const open = defineModel<boolean>('open', { default: false })
const { t, n } = useI18n()
const ai = useAiStore()
const shop = useAppStoreStore()
const shiro = useShiroStore()
const router = useRouter()
const workspace = useWorkspaceStore()
watch(open, (o) => {
  if (o) ai.discover()
  else closeSearch()
})
const conv = computed(() => {
  void shiro.tick
  return { ...shiro.conv }
})
const modelName = computed(() => ai.nameOf(shiro.chatRef) || t('shiro.noModel'))
/**
 * From 80% of the month used on Shiro's own models, the pill says how many credits are left
 * instead of the model's name (pick 4A), amber from 95%. Credits, never words: what a credit writes
 * depends on the request, so no count of words would hold. Gone with the month.
 */
const runway = computed(() => {
  const b = ai.billing
  if (shiro.chatRef?.provider !== 'shiro' || !b?.allowance || !(ai.paidAi || ai.freeAi)) return null
  const share = b.used / b.allowance
  if (share < 0.8 || b.used >= b.allowance) return null
  const left = n(b.allowance - b.used)
  return {
    text: t('credit.pillLeft', { n: left }),
    title: t('credit.low.title', { left }),
    low: share >= 0.95,
  }
})
/** The open conversation's task while it runs: it keeps its model. */
const running = computed(() =>
  shiro.task?.task.state === 'running' && shiro.busy ? shiro.task : null,
)
function openSettings() {
  open.value = false
  void router.push({
    name: 'settings',
    params: { section: 'tasks' },
    query: workspace.currentId ? { from: workspace.currentId } : {},
  })
}
const notices = useNoticesStore()
const setupName = useSetupName()
/**
 * A model picked here becomes the book's AI Setup's for writing and answering (2026-11-16):
 * the conversation follows it, and a notice says which setup changed (no Undo: the
 * menu is right there to pick again, 2026-11-23). The
 * chat set apart on a model of its own keeps that apart instead.
 */
function pickModel(r: ModelRef, e: Event) {
  // The menu stays open on a pick (2026-11-23): the check moves, Esc or a click away closes.
  e.preventDefault()
  if (ai.models.actions?.[BUILT_IN.chat.key]) {
    ai.pinAction(BUILT_IN.chat.key, r)
    shiro.setModel(null)
    return
  }
  if (!ai.chatPick(r)) return shiro.setModel(r)
  shiro.setModel(null)
  notices.say({
    text: t('setups.chatPicked', { model: ai.nameOf(r) }),
    eyebrow: setupName(ai.activeSetup),
    icon: 'model',
    colour: 'indigo',
    key: 'setup-chat',
  })
}
/** Only what the book's setup may run: models on this computer for a Local book. */
const allowed = (r: ModelRef) => ai.canRun('chat', r)

/** A model that can run Max, offered when the chat model cannot: the Chat default first. */
const maxChoice = computed(() => {
  if (shiro.maxOk) return null
  const can = ai.choices.filter((c) => maxAvailable(profileOf(c.ref.provider, c.ref.modelId)))
  const def = ai.refFor('chat', null)
  return can.find((c) => def && sameRef(c.ref, def)) ?? can[0] ?? null
})
/** Max on a model that cannot run it moves the conversation to one that can, until it leaves Max. */
function pickMode(m: 'manual' | 'auto' | 'max') {
  if (m === 'max' && !shiro.maxOk && maxChoice.value && !running.value)
    shiro.maxWith(maxChoice.value.ref)
  else shiro.setMode(m)
}
/** A tab puts the book on that setup; the menu stays open on its models. */
function pickSetup(id: string, e: Event) {
  e.preventDefault()
  if (id !== ai.activeSetup?.id) void ai.useSetup(id)
}

// Search: a mark in the header until wanted. Typing a letter anywhere in the menu opens it with
// that letter, so the menu's own type-ahead never jumps between rows instead.
const searching = ref(false)
const query = ref('')
const searchBox = ref<HTMLInputElement | null>(null)
async function openSearch(start: string, e?: Event) {
  e?.preventDefault()
  searching.value = true
  query.value += start
  await nextTick()
  searchBox.value?.focus()
}
function closeSearch() {
  searching.value = false
  query.value = ''
}
function typeToSearch(e: KeyboardEvent) {
  if (e.target === searchBox.value) return
  if (e.key.length !== 1 || e.ctrlKey || e.metaKey || e.altKey || e.key === ' ') return
  e.preventDefault()
  e.stopPropagation()
  void openSearch(e.key)
}
/** In the field, keys are the writer's: Esc clears and folds it, the arrows go back to the rows. */
function onSearchKey(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    e.preventDefault()
    e.stopPropagation()
    closeSearch()
    return
  }
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter') return
  e.stopPropagation()
}

/** What Max needs: a plan, or a key of the writer's own in a store's app that sells none. */
function openNeeds() {
  open.value = false
  void router.push({
    name: 'settings',
    params: { section: shop.offersPlans ? 'plan' : 'providers' },
    query: workspace.currentId ? { from: workspace.currentId } : {},
  })
}
</script>

<template>
  <DropdownMenuRoot v-model:open="open">
    <DropdownMenuTrigger
      class="model-mode"
      :class="{ max: conv.mode === 'max', small }"
      :title="`${t('shiro.model')} · ${t('shiro.mode.title')}`"
      data-testid="model-mode"
    >
      <span
        v-if="runway"
        class="model-name runway"
        :class="{ low: runway.low }"
        :title="`${runway.title} · ${modelName}`"
        data-testid="words-left"
        >{{ runway.text }}</span
      ><span v-else class="model-name" data-testid="model">{{ modelName }}</span
      ><span class="sep" aria-hidden="true">·</span
      ><BrandArt v-if="conv.mode === 'max'" class="pill-heron" name="heron-still" /><span
        data-testid="mode"
        >{{ t(`shiro.mode.${conv.mode}`) }}</span
      ><ChevronDown :size="14" :stroke-width="1.8" aria-hidden="true" />
    </DropdownMenuTrigger>
    <DropdownMenuPortal>
      <DropdownMenuContent
        class="shiro-menu model-menu"
        align="end"
        side="top"
        :side-offset="6"
        :collision-padding="8"
        @keydown.capture="typeToSearch"
      >
        <!-- The book's AI Setups as tabs (picked 2026-11-22): a tab puts the book on that setup, and
             the models under them are the ones it may run. Search stays a mark until wanted;
             typing anywhere in the menu opens it. -->
        <div class="model-head">
          <div
            class="model-setup-tabs"
            role="group"
            :aria-label="t('setups.tabsLabel')"
            data-testid="model-setups"
          >
            <DropdownMenuItem
              v-for="s in ai.setups"
              :key="s.id"
              class="model-setup-tab"
              :data-state="s.id === ai.activeSetup?.id ? 'checked' : undefined"
              :disabled="!!running"
              :title="t(`setups.about.${s.kind}`)"
              :data-testid="`model-setup-${s.id}`"
              @select="pickSetup(s.id, $event)"
            >
              <component
                :is="setupIconComponent(s)"
                :size="13"
                :stroke-width="1.8"
                aria-hidden="true"
              />
              {{ setupName(s) }}
            </DropdownMenuItem>
          </div>
          <label v-if="searching" class="model-search">
            <Search :size="14" :stroke-width="1.8" aria-hidden="true" />
            <input
              ref="searchBox"
              v-model="query"
              type="text"
              autocomplete="off"
              spellcheck="false"
              :placeholder="t('shiro.models.search')"
              :aria-label="t('shiro.models.search')"
              data-testid="model-search"
              @keydown="onSearchKey"
            />
          </label>
          <DropdownMenuItem
            v-else
            class="model-tool"
            :aria-label="t('shiro.models.search')"
            :title="t('shiro.models.search')"
            data-testid="model-search-open"
            @select="openSearch('', $event)"
          >
            <Search :size="15" :stroke-width="1.8" aria-hidden="true" />
          </DropdownMenuItem>
          <DropdownMenuItem
            class="model-tool"
            data-testid="model-settings"
            :aria-label="t('shiro.models.settings')"
            :title="t('shiro.models.settings')"
            @select="openSettings"
          >
            <SlidersHorizontal :size="15" :stroke-width="1.8" aria-hidden="true" />
          </DropdownMenuItem>
        </div>
        <div class="model-col">
          <!-- A task that is running keeps its model. -->
          <p v-if="running" class="model-none">{{ t('shiro.models.locked') }}</p>
          <ModelFamilyList
            :selected="shiro.chatRef"
            :disabled="!!running"
            :only="allowed"
            :query="query"
            :lineup="ai.menuLineup(ai.activeSetup)"
            @pick="pickModel"
          />
        </div>
        <ModeCards
          class="mode-col"
          :mode="conv.mode"
          :via="maxChoice && !running ? maxChoice.name : null"
          :current="modelName"
          :blocked="!shiro.maxOk && !maxChoice"
          @pick="pickMode"
          @needs="openNeeds"
        />
      </DropdownMenuContent>
    </DropdownMenuPortal>
  </DropdownMenuRoot>
</template>

<style scoped>
/* Model and mode share one pill: the model's name gives way first when the box is narrow. */
.model-mode {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  min-width: 0;
  height: 32px;
  padding: 0 8px 0 12px;
  border: 0;
  border-radius: var(--radius-pill);
  background: var(--sheet-sunken);
  color: var(--ink-muted);
  font: var(--type-ui-meta);
  font-weight: 500;
  line-height: 28px;
  white-space: nowrap;
}
.model-mode:hover,
.model-mode[data-state='open'] {
  background: var(--hover);
  color: var(--ink);
}
.model-mode.small {
  height: 28px;
  padding: 0 6px 0 10px;
}
.model-mode .model-name {
  min-width: 0;
  max-width: 160px;
  overflow: hidden;
  text-overflow: ellipsis;
}
.model-mode .runway {
  flex: none;
  max-width: none;
  color: color-mix(in srgb, var(--warning) 70%, var(--ink-muted));
}
.model-mode .runway.low {
  color: var(--warning);
}
.model-mode.small .model-name {
  max-width: 120px;
}
.model-mode .pill-heron {
  width: 14px;
  height: 14px;
  margin-right: 3px;
  color: var(--vermilion);
}
.model-mode .sep {
  margin: 0 2px;
  color: var(--ink-faint);
}
</style>
