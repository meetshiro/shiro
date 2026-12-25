<script setup lang="ts">
import { PROSE_DEFAULTS, proseDefaults, proseRules, type ProseSettings } from '@shiro/core'
import { EyeOff, MoreHorizontal, RotateCcw, SlidersHorizontal } from 'lucide-vue-next'
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuRoot,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  PopoverAnchor,
  PopoverContent,
  PopoverPortal,
  PopoverRoot,
} from 'reka-ui'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useNoticesStore } from '../../stores/notices'
import { useProseStore } from '../../stores/prose'
import { useWorkspaceStore } from '../../stores/workspace'
import IconButton from '../base/IconButton.vue'
import ProseSettingsDialog from './ProseSettings.vue'

// The Prose view's ⋯ in the drawer header: quick settings (the target grade and the checks, in a
// card under the button, applied as they change), the ignored passages, and a reset. The full
// settings, thresholds and word lists, stay in the dialog that "All settings…" opens.
const { t } = useI18n()
const prose = useProseStore()
const workspace = useWorkspaceStore()
const notices = useNoticesStore()

const quick = ref(false)
const all = ref(false)

const rules = computed(() => {
  void workspace.version
  return proseRules(workspace.vault?.project ?? {})
})
const defaults = computed(() => {
  void workspace.version
  return workspace.vault ? proseDefaults(workspace.vault.project) : PROSE_DEFAULTS
})

const copy = (s: ProseSettings): ProseSettings =>
  structuredClone({ ...s, extra: { ...s.extra }, off: [...s.off], ignore: [...s.ignore] })

function setGrade(e: Event) {
  const v = Math.round((e.target as HTMLInputElement).valueAsNumber)
  if (!Number.isFinite(v) || v < 0 || v === prose.settings.targetGrade) return
  void prose.save({ ...copy(prose.settings), targetGrade: v })
}
function setCheck(rule: (typeof rules.value)[number], on: boolean) {
  const s = copy(prose.settings)
  const off = s.off.filter((r) => r !== rule)
  void prose.save({ ...s, off: on ? off : [...off, rule] })
}
async function reset() {
  const before = copy(prose.settings)
  await prose.save(copy(defaults.value))
  notices.say({
    text: t('prose.resetDone'),
    key: 'prose-reset',
    action: { label: t('confirm.undo'), run: () => void prose.save(before) },
  })
}
// The menu hands focus back to its button as it closes; open the card after that.
const openQuick = () => requestAnimationFrame(() => (quick.value = true))
function openAll() {
  quick.value = false
  all.value = true
}
</script>

<template>
  <PopoverRoot v-model:open="quick">
    <!-- The anchor sits outside the menu: inside it, it would anchor the menu's own popper. -->
    <PopoverAnchor as="span" class="prose-more-anchor">
      <DropdownMenuRoot>
        <DropdownMenuTrigger as-child>
          <IconButton :label="t('prose.actions')" :size="28" data-testid="prose-more">
            <MoreHorizontal :size="16" :stroke-width="1.8" aria-hidden="true" />
          </IconButton>
        </DropdownMenuTrigger>
        <DropdownMenuPortal>
          <DropdownMenuContent class="shiro-menu" align="end" :side-offset="4">
            <DropdownMenuItem
              class="shiro-menu-item with-icon"
              data-testid="prose-quick-open"
              @select="openQuick"
            >
              <SlidersHorizontal :size="16" :stroke-width="1.8" aria-hidden="true" />{{
                t('prose.quick')
              }}
            </DropdownMenuItem>
            <DropdownMenuItem
              v-if="prose.ignored.length"
              class="shiro-menu-item with-icon"
              data-testid="prose-forget"
              @select="prose.forgetIgnored()"
            >
              <EyeOff :size="16" :stroke-width="1.8" aria-hidden="true" />{{
                t('prose.edit.forget', { n: prose.ignored.length }, prose.ignored.length)
              }}
            </DropdownMenuItem>
            <DropdownMenuSeparator class="shiro-menu-sep" />
            <DropdownMenuItem
              class="shiro-menu-item with-icon"
              data-testid="prose-reset"
              @select="reset"
            >
              <RotateCcw :size="16" :stroke-width="1.8" aria-hidden="true" />{{
                t('prose.resetAll')
              }}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenuPortal>
      </DropdownMenuRoot>
    </PopoverAnchor>
    <PopoverPortal>
      <PopoverContent
        class="prose-quick"
        side="bottom"
        align="end"
        :side-offset="6"
        :collision-padding="12"
        data-testid="prose-quick"
      >
        <label class="pq-row">
          <span>{{ t('prose.aimGrade') }}</span>
          <input
            class="shiro-input pq-num"
            type="number"
            min="0"
            max="20"
            step="1"
            :value="prose.settings.targetGrade"
            data-testid="prose-quick-grade"
            @change="setGrade"
          />
        </label>
        <p class="pq-group">{{ t('prose.edit.checks') }}</p>
        <div class="pq-checks">
          <div v-for="r in rules" :key="r" class="pq-row">
            <span :id="`pq-${r}`">{{ t(`prose.names.${r}`) }}</span>
            <button
              type="button"
              role="switch"
              class="switch"
              :aria-checked="!prose.settings.off.includes(r)"
              :aria-labelledby="`pq-${r}`"
              :data-testid="`prose-quick-${r}`"
              @click="setCheck(r, prose.settings.off.includes(r))"
            />
          </div>
        </div>
        <button type="button" class="pq-all" data-testid="prose-all-settings" @click="openAll">
          {{ t('prose.allSettings') }}
        </button>
      </PopoverContent>
    </PopoverPortal>
  </PopoverRoot>
  <ProseSettingsDialog v-model:open="all" />
</template>

<style>
.prose-more-anchor {
  display: inline-flex;
}
.prose-quick {
  z-index: 60;
  display: flex;
  flex-direction: column;
  width: min(280px, calc(100 * var(--vw) - 24px));
  max-height: min(460px, calc(var(--reka-popover-content-available-height, 460px) - 8px));
  padding: 8px 12px;
  border-radius: var(--radius-card);
  background: var(--paper-raised, var(--sheet));
  border: 1px solid var(--line);
  box-shadow: var(--shadow-float);
  color: var(--ink);
  font: var(--type-ui-body);
}
.prose-quick .pq-checks {
  min-height: 0;
  overflow-y: auto;
  margin: 0 -12px;
  padding: 0 12px;
}
.prose-quick .pq-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-height: 34px;
}
.prose-quick .pq-checks .pq-row + .pq-row {
  border-top: 1px solid var(--line);
}
.prose-quick .pq-num {
  width: 76px;
  height: 30px;
  padding: 0 6px 0 10px;
  font-variant-numeric: tabular-nums;
}
.prose-quick .pq-group {
  margin: 8px 0 2px;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.prose-quick .pq-all {
  margin: 6px -12px -8px;
  padding: 10px 12px;
  border: 0;
  border-top: 1px solid var(--line);
  background: none;
  color: var(--ai);
  font: var(--type-ui-body);
  text-align: left;
  cursor: pointer;
}
.prose-quick .pq-all:hover {
  background: var(--nav-hover, var(--sheet-sunken));
}
.prose-quick .pq-all:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: -2px;
}
</style>
