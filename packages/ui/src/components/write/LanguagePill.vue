<script setup lang="ts">
import { Check, ChevronDown, Languages } from 'lucide-vue-next'
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuRoot,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from 'reka-ui'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { useTranslateStore } from '../../stores/translate'
import { useWorkspaceStore } from '../../stores/workspace'

// In Write's header, once the book has a translation: which language Write shows. The original is
// the editor as always; a language opens the side by side view (docs/translations.md).
const { t } = useI18n()
const tr = useTranslateStore()
const workspace = useWorkspaceStore()
const route = useRoute()
const router = useRouter()

const langs = computed(() => tr.languages())
const current = computed(() => (typeof route.query.tl === 'string' ? route.query.tl : null))
const name = (code: string) => t(`publish.translate.names.${code}`)
const label = computed(() =>
  current.value ? name(current.value) : t('publish.translate.pill.original'),
)

function pick(code: string | null) {
  const q = { ...route.query }
  if (code) q.tl = code
  else {
    delete q.tl
    delete q.tv
  }
  // Side by side shows one scene: a whole book view opens on the scene it was showing.
  delete q.scope
  void router.push({ query: q })
}
function manage() {
  void router.push({
    name: 'lens',
    params: { projectId: workspace.currentId, lens: 'publish' },
    query: { section: 'translate' },
  })
}
</script>

<template>
  <DropdownMenuRoot v-if="langs.length">
    <DropdownMenuTrigger as-child>
      <button
        type="button"
        class="lang-pill"
        :class="{ on: !!current }"
        :aria-label="`${t('publish.translate.pill.label')}: ${label}`"
        data-testid="language-pill"
      >
        <Languages :size="14" :stroke-width="1.8" aria-hidden="true" />
        <span>{{ label }}</span>
        <ChevronDown :size="14" :stroke-width="1.8" aria-hidden="true" />
      </button>
    </DropdownMenuTrigger>
    <DropdownMenuPortal>
      <DropdownMenuContent class="shiro-menu" align="end" :side-offset="4">
        <DropdownMenuItem class="shiro-menu-item with-icon" @select="pick(null)">
          <Check :size="14" :class="{ off: current }" />
          {{ t('publish.translate.pill.original') }} ·
          {{ name(workspace.vault?.project.language ?? 'en') }}
        </DropdownMenuItem>
        <DropdownMenuItem
          v-for="l in langs"
          :key="l.code"
          class="shiro-menu-item with-icon"
          :data-testid="`language-pick-${l.code}`"
          @select="pick(l.code)"
        >
          <Check :size="14" :class="{ off: current !== l.code }" />
          {{ name(l.code) }}
        </DropdownMenuItem>
        <DropdownMenuSeparator class="shiro-menu-sep" />
        <DropdownMenuItem class="shiro-menu-item" @select="manage">
          {{ t('publish.translate.pill.manage') }}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenuPortal>
  </DropdownMenuRoot>
</template>

<style scoped>
.lang-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 28px;
  padding: 0 10px;
  border: 0;
  border-radius: var(--radius-pill);
  background: transparent;
  color: var(--ink-muted);
  font: var(--type-ui-body);
  white-space: nowrap;
}
.lang-pill:hover,
.lang-pill[data-state='open'] {
  background: var(--sheet-sunken);
  color: var(--ink);
}
.lang-pill.on {
  background: var(--ai-soft);
  color: var(--ink);
}
.off {
  visibility: hidden;
}
</style>
