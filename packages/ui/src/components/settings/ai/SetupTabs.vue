<script setup lang="ts">
import { isUntouched, SETUP_KINDS } from '@shiro/ai'
import { Ellipsis, Plus } from 'lucide-vue-next'
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuRoot,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from 'reka-ui'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { useSetupName } from '../../../composables/useSetups'
import { useAiStore } from '../../../stores/ai'
import { useWorkspaceStore } from '../../../stores/workspace'
import ConfirmDialog from '../../base/ConfirmDialog.vue'
import IndexTabs, { type IndexTab } from '../../base/IndexTabs.vue'
import NameDialog from '../../base/NameDialog.vue'
import ShiroSelect from '../../base/ShiroSelect.vue'
import SetupIconDialog from './SetupIconDialog.vue'
import { setupIconComponent } from './setupIcons'

/**
 * The AI Setups as tabs on Settings › Models (pick 2B, 2026-11-16), with "+" for a new one and a
 * menu for the lit one: Rename, Duplicate, Reset and Delete. The page under the tabs is the lit
 * setup's (the default slot). The setup shown is in the link (`?setup=`), so Settings › Book's
 * "Edit the models" lands on the book's own. Choosing one here only shows it: a book changes setup
 * in Settings › Book, or in the new book page.
 */
const { t, n } = useI18n()
const ai = useAiStore()
const route = useRoute()
const router = useRouter()
const workspace = useWorkspaceStore()
const name = useSetupName()

const shown = computed(() => {
  const q = route.query.setup
  return (typeof q === 'string' && ai.setupOf(q)) || ai.activeSetup
})
const show = (id: string) => void router.replace({ query: { ...route.query, setup: id } })
const tabs = computed<IndexTab[]>(() =>
  ai.setups.map((s) => ({
    id: s.id,
    label: name(s),
    dot: isBook(s.id),
    dotLabel: t('setups.thisBook'),
    testid: `setup-tab-${s.id}`,
  })),
)
const books = (id: string) => {
  const k = ai.booksOn(id)
  return k ? t('setups.usedBy', { n: n(k) }, k) : t('setups.usedByNone')
}
/** The open book's setup is marked, so the writer knows which one the book runs on. */
const isBook = (id: string) => !!workspace.currentId && ai.activeSetup?.id === id
const missingShiro = computed(() => SETUP_KINDS.some((k) => !ai.setups.some((s) => s.id === k)))

const naming = ref<null | 'new' | 'rename' | 'duplicate'>(null)
const namingOpen = computed({
  get: () => naming.value !== null,
  set: (v: boolean) => {
    if (!v) naming.value = null
  },
})
const initial = computed(() =>
  naming.value === 'rename'
    ? name(shown.value)
    : naming.value === 'duplicate'
      ? t('setups.copyName', { name: name(shown.value) })
      : '',
)
function named(v: string) {
  const s = shown.value
  if (!s) return
  if (naming.value === 'rename') ai.renameSetup(s.id, v)
  else show(ai.addSetup(s.id, v))
}

const changingIcon = ref(false)
/** The setup whose icon just changed: only it springs, so opening Settings stays still. */
const popped = ref<string | null>(null)

const removing = ref(false)
const moveTo = ref('balanced')
function askRemove() {
  const s = shown.value
  if (!s) return
  moveTo.value =
    ai.setups.find((x) => x.id !== s.id && x.kind === 'balanced')?.id ??
    ai.setups.find((x) => x.id !== s.id)?.id ??
    ''
  removing.value = true
}
async function remove() {
  const s = shown.value
  if (!s) return
  await ai.removeSetup(s.id, moveTo.value)
  show(moveTo.value)
}
</script>

<template>
  <IndexTabs
    class="setup-tabs"
    :tabs="tabs"
    :active="shown?.id ?? ''"
    :label="t('setups.tabsLabel')"
    data-testid="setup-tabs"
    @select="show"
  >
    <template #icon="{ tab }">
      <component
        :is="setupIconComponent(ai.setupOf(tab.id))"
        :key="ai.setupOf(tab.id)?.icon ?? ''"
        class="tab-icon"
        :class="{ popped: popped === tab.id }"
        :size="15"
        :stroke-width="1.8"
        aria-hidden="true"
      />
    </template>
    <template #end>
      <button
        type="button"
        class="setup-icon"
        :aria-label="t('setups.new')"
        :title="t('setups.new')"
        data-testid="setup-new"
        @click="naming = 'new'"
      >
        <Plus :size="16" :stroke-width="1.8" aria-hidden="true" />
      </button>
      <DropdownMenuRoot v-if="shown">
        <DropdownMenuTrigger
          class="setup-icon"
          :aria-label="t('setups.more', { name: name(shown) })"
          :title="t('setups.more', { name: name(shown) })"
          data-testid="setup-more"
        >
          <Ellipsis :size="16" :stroke-width="1.8" aria-hidden="true" />
        </DropdownMenuTrigger>
        <DropdownMenuPortal>
          <DropdownMenuContent class="shiro-menu setup-menu" align="end" :side-offset="6">
            <DropdownMenuItem
              class="shiro-menu-item"
              data-testid="setup-rename"
              @select="naming = 'rename'"
            >
              {{ t('setups.rename') }}
            </DropdownMenuItem>
            <DropdownMenuItem
              class="shiro-menu-item"
              data-testid="setup-change-icon"
              @select="changingIcon = true"
            >
              {{ t('setups.changeIcon') }}
            </DropdownMenuItem>
            <DropdownMenuItem
              class="shiro-menu-item"
              data-testid="setup-duplicate"
              @select="naming = 'duplicate'"
            >
              {{ t('setups.duplicate') }}
            </DropdownMenuItem>
            <DropdownMenuItem
              v-if="!isUntouched(shown)"
              class="shiro-menu-item"
              data-testid="setup-reset"
              @select="ai.resetSetup(shown.id)"
            >
              {{ t('setups.reset') }}
            </DropdownMenuItem>
            <DropdownMenuItem
              v-if="missingShiro"
              class="shiro-menu-item"
              data-testid="setup-restore"
              @select="ai.restoreShiroSetups()"
            >
              {{ t('setups.restore') }}
            </DropdownMenuItem>
            <template v-if="ai.setups.length > 1">
              <DropdownMenuSeparator class="shiro-menu-sep" />
              <DropdownMenuItem
                class="shiro-menu-item danger"
                data-testid="setup-remove"
                @select="askRemove"
              >
                {{ t('setups.remove') }}
              </DropdownMenuItem>
            </template>
          </DropdownMenuContent>
        </DropdownMenuPortal>
      </DropdownMenuRoot>
    </template>
    <p v-if="shown" class="setup-about" data-testid="setup-about">
      <span>{{ t(`setups.about.${shown.kind}`) }}</span>
      <span class="faint"
        ><em v-if="isBook(shown.id)">{{ t('setups.thisBook') }} · </em>{{ books(shown.id) }}</span
      >
    </p>
    <slot />
  </IndexTabs>

  <NameDialog
    v-model:open="namingOpen"
    :title="naming === 'rename' ? t('setups.rename') : t('setups.new')"
    :label="t('setups.newName')"
    :initial="initial"
    @submit="named"
  />
  <SetupIconDialog v-model:open="changingIcon" :setup="shown" @saved="(id) => (popped = id)" />
  <ConfirmDialog
    v-model:open="removing"
    :title="t('setups.removeAsk', { name: name(shown) })"
    :action="t('setups.remove')"
    danger
    @confirm="remove"
  >
    <ShiroSelect
      :value="moveTo"
      :aria-label="t('setups.removeAsk', { name: name(shown) })"
      data-testid="setup-move-to"
      @change="(v: string) => (moveTo = v)"
    >
      <option v-for="s in ai.setups.filter((x) => x.id !== shown?.id)" :key="s.id" :value="s.id">
        {{ name(s) }}
      </option>
    </ShiroSelect>
  </ConfirmDialog>
</template>

<style scoped>
/* The lit setup's sheet is sunken, so its chains read as white cards on it. */
.index-tabs.setup-tabs {
  --index-page: var(--sheet-sunken);
}
.tab-icon {
  flex: none;
}
.tab-icon.popped {
  animation: tab-icon-in var(--dur-pop) var(--ease-spring);
}
@keyframes tab-icon-in {
  from {
    scale: 0.7;
    rotate: -10deg;
  }
}
.setup-icon {
  display: inline-grid;
  place-items: center;
  width: 30px;
  height: 30px;
  border: 0;
  border-radius: var(--radius-sm);
  background: none;
  color: var(--ink-muted);
  cursor: pointer;
}
.setup-icon:hover,
.setup-icon[data-state='open'] {
  background: var(--hover);
  color: var(--ink);
}
.setup-icon:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
}
.setup-about {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 4px 16px;
  margin: 0 0 12px;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.setup-about .faint {
  color: var(--ink-faint);
}
.setup-about em {
  font-style: normal;
  color: var(--ai);
}
</style>

<style>
/* The menu is portalled, so its rules are not scoped. */
.setup-menu .shiro-menu-item.danger {
  color: var(--danger);
}
</style>
